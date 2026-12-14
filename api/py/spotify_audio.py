from http.server import BaseHTTPRequestHandler
import json
import re
import unicodedata
from urllib.parse import parse_qs, urlparse
import yt_dlp


def send_json(handler: BaseHTTPRequestHandler, status: int, payload: dict) -> None:
    body = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


def normalize_text(text: str) -> str:
    nfd = unicodedata.normalize("NFD", text)
    ascii_text = "".join(ch for ch in nfd if unicodedata.category(ch) != "Mn")
    cleaned = re.sub(r"[\(\[\{][^)\]}]*[\)\]\}]", " ", ascii_text.lower())
    cleaned = re.sub(r"[^a-z0-9\s]", " ", cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def is_exact_match(
    cand_title: str,
    cand_artist: str,
    cand_duration: int,
    sp_title: str,
    sp_artists: str,
    target_duration: int,
) -> bool:
    if cand_duration > 0 and cand_duration < 55:
        return False

    norm_ct = normalize_text(cand_title)
    norm_ca = normalize_text(cand_artist)
    combined = f"{norm_ca} {norm_ct}".strip()
    combined_compact = combined.replace(" ", "")
    ct_compact = norm_ct.replace(" ", "")

    artist_tokens = [
        tok for tok in normalize_text(sp_artists).split() if len(tok) >= 2
    ]
    if artist_tokens:
        artist_ok = any(
            tok in combined or tok in combined_compact for tok in artist_tokens
        )
        if not artist_ok:
            return False

    norm_st = normalize_text(sp_title)
    st_compact = norm_st.replace(" ", "")
    title_words = [w for w in norm_st.split() if len(w) >= 2]
    if st_compact and st_compact in ct_compact:
        title_ok = True
    elif title_words:
        hits = sum(1 for w in title_words if w in norm_ct or w in ct_compact)
        title_ok = (hits / len(title_words)) >= 0.65
    else:
        title_ok = True

    if not title_ok:
        return False

    if target_duration > 0 and cand_duration > 0:
        if abs(cand_duration - target_duration) > 35:
            return False

    return True


class handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        params = parse_qs(parsed.query)
        video_id = (params.get("videoId") or [""])[0].strip()
        query = (params.get("query") or [""])[0].strip()
        sp_artist = (params.get("artist") or [""])[0].strip()
        sp_title = (params.get("title") or [""])[0].strip()
        duration_raw = (params.get("duration") or ["0"])[0]
        try:
            target_duration = int(float(duration_raw))
        except ValueError:
            target_duration = 0

        ydl_opts = {
            "quiet": True,
            "no_warnings": True,
            "format": "bestaudio[ext=m4a]/bestaudio",
            "noplaylist": True,
            "extract_flat": False,
            "extractor_args": {
                "youtube": {
                    "player_client": ["tv_embedded", "ios", "android_vr"],
                }
            },
        }

        if video_id and re.match(r"^[A-Za-z0-9_-]{6,20}$", video_id):
            try:
                watch_url = f"https://www.youtube.com/watch?v={video_id}"
                with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                    info = ydl.extract_info(watch_url, download=False)
                audio_url = info.get("url") if isinstance(info, dict) else None
                if not audio_url:
                    send_json(self, 404, {"ok": False, "error": "No audio URL."})
                    return
                send_json(
                    self,
                    200,
                    {
                        "ok": True,
                        "audioUrl": audio_url,
                        "ext": info.get("ext", "m4a"),
                        "duration": info.get("duration", 0),
                    },
                )
                return
            except Exception as exc:
                send_json(
                    self,
                    502,
                    {"ok": False, "error": str(exc) or "yt-dlp videoId failed."},
                )
                return

        if not query and sp_artist and sp_title:
            query = f"{sp_artist} - {sp_title} official audio"

        if not query:
            send_json(self, 400, {"ok": False, "error": "Missing videoId or query."})
            return

        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                result = ydl.extract_info(f"ytsearch5:{query}", download=False)

            entries = (
                [
                    e
                    for e in result.get("entries", [])
                    if isinstance(e, dict) and e.get("url")
                ]
                if isinstance(result, dict)
                else []
            )

            picked = None
            for e in entries:
                e_title = str(e.get("title") or "")
                e_artist = str(
                    e.get("uploader") or e.get("channel") or e.get("artist") or ""
                )
                e_dur = int(e.get("duration") or 0)
                if e_dur < 55:
                    continue
                if sp_title and sp_artist:
                    if is_exact_match(
                        e_title, e_artist, e_dur, sp_title, sp_artist, target_duration
                    ):
                        picked = e
                        break
                elif target_duration <= 0 or abs(e_dur - target_duration) <= 35:
                    picked = e
                    break

            audio_url = picked.get("url") if isinstance(picked, dict) else None
            if not audio_url:
                send_json(
                    self,
                    404,
                    {"ok": False, "error": "No exact matching audio stream found."},
                )
                return

            send_json(
                self,
                200,
                {
                    "ok": True,
                    "audioUrl": audio_url,
                    "ext": picked.get("ext", "m4a"),
                    "duration": picked.get("duration", 0),
                },
            )
        except Exception as exc:
            send_json(
                self,
                502,
                {"ok": False, "error": str(exc) or "yt-dlp extraction failed."},
            )
