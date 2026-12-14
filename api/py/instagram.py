from http.server import BaseHTTPRequestHandler
import json
import os
import re
from urllib.parse import parse_qs, quote, urlparse
import instaloader
import requests
import yt_dlp


SHORTCODE_RE = re.compile(r"instagram\.com/(p|reel|reels|tv)/([A-Za-z0-9_-]+)")
DESKTOP_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
IPHONE_UA = (
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) "
    "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"
)


def send_json(handler: BaseHTTPRequestHandler, status: int, payload: dict) -> None:
    body = json.dumps(payload).encode("utf-8")
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("Content-Length", str(len(body)))
    handler.end_headers()
    handler.wfile.write(body)


def media_key(url: str) -> str:
    return url.split("?")[0].split("/")[-1]


def append_unique(items: list, seen: set, media_type: str, url: str, thumb: str) -> None:
    if not url or "s150x150" in url or "150x150" in url:
        return
    k = media_key(url)
    if k in seen:
        return
    seen.add(k)
    items.append(
        {
            "type": media_type,
            "url": url,
            "thumbnail": thumb or url,
        }
    )


def extract_balanced_json_array(text: str, start_idx: int) -> str | None:
    idx = text.find("[", start_idx)
    if idx == -1:
        return None
    depth = 0
    in_str = False
    escape = False
    for i in range(idx, len(text)):
        ch = text[i]
        if escape:
            escape = False
            continue
        if ch == "\\" and in_str:
            escape = True
            continue
        if ch == '"':
            in_str = not in_str
            continue
        if in_str:
            continue
        if ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                return text[idx : i + 1]
    return None


def try_ytdlp_reel(shortcode: str) -> dict | None:
    reel_url = f"https://www.instagram.com/reel/{shortcode}/"
    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "format": "best[ext=mp4]/best",
        "noplaylist": True,
    }
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(reel_url, download=False)
        if isinstance(info, dict) and info.get("url"):
            return {
                "ok": True,
                "title": (info.get("title") or f"Instagram Reel ({shortcode})")[:120],
                "author": f"@{info.get('uploader_id')}" if info.get("uploader_id") else "@instagram",
                "items": [
                    {
                        "type": "video",
                        "url": info["url"],
                        "thumbnail": info.get("thumbnail") or info["url"],
                    }
                ],
            }
    except Exception:
        pass
    return None


def fetch_embed_captioned_sidecar(shortcode: str) -> list:
    endpoint = f"https://www.instagram.com/p/{shortcode}/embed/captioned/"
    headers = {
        "User-Agent": DESKTOP_UA,
        "Accept": "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
    }
    try:
        res = requests.get(endpoint, headers=headers, timeout=8)
        if not res.ok:
            return []
        html = res.text.replace("\\/", "/").replace("\\u0026", "&")
        out: list = []
        seen: set = set()

        marker = html.find('"edge_sidecar_to_children"')
        if marker != -1:
            edges_key = html.find('"edges"', marker)
            arr_str = (
                extract_balanced_json_array(html, edges_key) if edges_key != -1 else None
            )
            if arr_str:
                try:
                    edges = json.loads(arr_str)
                    for edge in edges:
                        node = edge.get("node") or {}
                        is_vid = bool(node.get("is_video") and node.get("video_url"))
                        media_url = (
                            node.get("video_url")
                            if is_vid
                            else node.get("display_url")
                        )
                        if media_url:
                            append_unique(
                                out,
                                seen,
                                "video" if is_vid else "image",
                                media_url,
                                node.get("display_url") or media_url,
                            )
                except Exception:
                    pass

            if not out:
                slice_html = html[marker : marker + 45000]
                for m in re.finditer(
                    r'"(?:video_url|display_url)"\s*:\s*"(https://[^"]+)"', slice_html
                ):
                    u = m.group(1)
                    is_vid = '"video_url"' in m.group(0) or ".mp4" in u
                    append_unique(out, seen, "video" if is_vid else "image", u, u)

        return out
    except Exception:
        return []


def fetch_graphql_sidecar(shortcode: str, session_id: str = "") -> list:
    variables = quote(json.dumps({"shortcode": shortcode}))
    endpoint = (
        f"https://www.instagram.com/graphql/query/"
        f"?doc_id=8845758582119845&variables={variables}"
    )
    headers = {
        "User-Agent": IPHONE_UA,
        "X-IG-App-ID": "936619743392459",
        "Referer": "https://www.instagram.com/",
        "Accept": "application/json",
    }
    cookies = {"sessionid": session_id} if session_id else None
    try:
        res = requests.get(endpoint, headers=headers, cookies=cookies, timeout=8)
        if not res.ok:
            return []
        data = res.json().get("data", {})
        media = data.get("xdt_shortcode_media") or data.get("shortcode_media") or {}
        edges = media.get("edge_sidecar_to_children", {}).get("edges", [])
        out = []
        seen = set()
        for edge in edges:
            node = edge.get("node") or {}
            is_vid = bool(node.get("is_video") and node.get("video_url"))
            media_url = node.get("video_url") if is_vid else node.get("display_url")
            if media_url:
                append_unique(
                    out,
                    seen,
                    "video" if is_vid else "image",
                    media_url,
                    node.get("display_url") or media_url,
                )
        return out
    except Exception:
        return []


class handler(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        params = parse_qs(parsed.query)
        raw_url = (params.get("url") or [""])[0].strip()

        match = SHORTCODE_RE.search(raw_url)
        if not match:
            send_json(
                self,
                400,
                {"ok": False, "error": "Invalid Instagram post/reel URL."},
            )
            return

        kind = match.group(1).lower()
        shortcode = match.group(2)
        session_id = os.environ.get("IG_SESSIONID", "").strip()

        # 1. For Reels (/reel/ or /reels/): try yt-dlp first
        if kind in ("reel", "reels"):
            ytdlp_res = try_ytdlp_reel(shortcode)
            if ytdlp_res:
                send_json(self, 200, ytdlp_res)
                return

        # 2. Embed Captioned Deep JSON Extractor (fast multi-slide carousel extraction)
        embed_items = fetch_embed_captioned_sidecar(shortcode)
        if len(embed_items) > 1:
            send_json(
                self,
                200,
                {
                    "ok": True,
                    "title": f"Instagram Carousel ({shortcode})",
                    "author": "@instagram",
                    "items": embed_items,
                },
            )
            return

        # 3. Instaloader structured GraphQL extraction
        try:
            loader = instaloader.Instaloader(
                download_pictures=False,
                download_videos=False,
                save_metadata=False,
                quiet=True,
            )

            if session_id:
                loader.context._session.cookies.set(
                    "sessionid", session_id, domain=".instagram.com"
                )

            post = instaloader.Post.from_shortcode(loader.context, shortcode)
            raw_node = getattr(post, "_node", {}) or {}
            items: list = []
            seen: set = set()

            if post.typename == "GraphSidecar":
                for node in list(post.get_sidecar_nodes()):
                    is_video = bool(node.is_video and node.video_url)
                    media_url = node.video_url if is_video else node.display_url
                    if media_url:
                        append_unique(
                            items,
                            seen,
                            "video" if is_video else "image",
                            media_url,
                            node.display_url or media_url,
                        )

            if len(items) <= 1:
                edges = raw_node.get("edge_sidecar_to_children", {}).get("edges", [])
                for edge in edges:
                    node = edge.get("node") or {}
                    is_video = bool(node.get("is_video") and node.get("video_url"))
                    media_url = (
                        node.get("video_url") if is_video else node.get("display_url")
                    )
                    if media_url:
                        append_unique(
                            items,
                            seen,
                            "video" if is_video else "image",
                            media_url,
                            node.get("display_url") or media_url,
                        )

            if len(items) <= 1:
                carousel_media = raw_node.get("carousel_media", [])
                for cm in carousel_media:
                    v_vers = cm.get("video_versions") or []
                    i_cands = (cm.get("image_versions2") or {}).get("candidates") or []
                    if v_vers and v_vers[0].get("url"):
                        append_unique(
                            items,
                            seen,
                            "video",
                            v_vers[0]["url"],
                            i_cands[0].get("url") if i_cands else v_vers[0]["url"],
                        )
                    elif i_cands and i_cands[0].get("url"):
                        append_unique(
                            items,
                            seen,
                            "image",
                            i_cands[0]["url"],
                            i_cands[0]["url"],
                        )

            if len(items) <= 1:
                gql_items = fetch_graphql_sidecar(shortcode, session_id)
                if len(gql_items) > len(items):
                    items = gql_items

            if not items:
                is_video = bool(post.is_video and post.video_url)
                media_url = post.video_url if is_video else post.url
                if media_url:
                    append_unique(
                        items,
                        seen,
                        "video" if is_video else "image",
                        media_url,
                        post.url or media_url,
                    )

            if not items and embed_items:
                items = embed_items

            if not items:
                send_json(
                    self,
                    404,
                    {"ok": False, "error": "No media found for this Instagram post."},
                )
                return

            caption = (post.caption or "Instagram Media").strip()
            send_json(
                self,
                200,
                {
                    "ok": True,
                    "title": caption[:120] if caption else f"Instagram ({shortcode})",
                    "author": f"@{post.owner_username}" if post.owner_username else "@instagram",
                    "items": items,
                },
            )
        except Exception as exc:
            if embed_items:
                send_json(
                    self,
                    200,
                    {
                        "ok": True,
                        "title": f"Instagram Post ({shortcode})",
                        "author": "@instagram",
                        "items": embed_items,
                    },
                )
                return
            send_json(
                self,
                502,
                {"ok": False, "error": str(exc) or "Instagram extraction failed."},
            )
