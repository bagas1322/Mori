const express = require("express");
const cors = require("cors");
const multer = require("multer");
const fs = require("fs");
const path = require("path");
const os = require("os");
const pino = require("pino");
const ffmpeg = require("fluent-ffmpeg");
const ffmpegStatic = require("ffmpeg-static");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} = require("@whiskeysockets/baileys");

if (ffmpegStatic) {
  ffmpeg.setFfmpegPath(ffmpegStatic);
}

const app = express();
app.use(cors());
app.use(express.json());

const upload = multer({ dest: path.join(os.tmpdir(), "mori-wa-uploads") });
const PORT = process.env.PORT || 4000;
const AUTH_DIR = path.join(__dirname, "auth_session");

let sock = null;
let isConnected = false;

async function initSocket() {
  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();

  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: "silent" }),
    printQRInTerminal: false,
    browser: ["Mori Studio", "Chrome", "126.0"],
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === "open") {
      isConnected = true;
      console.log("WhatsApp connected as:", sock.user?.id);
    } else if (connection === "close") {
      isConnected = false;
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode !== DisconnectReason.loggedOut) {
        setTimeout(() => initSocket().catch(console.error), 3000);
      }
    }
  });

  return sock;
}

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    connected: isConnected,
    user: sock?.user || null,
  });
});

app.post("/pair", async (req, res) => {
  try {
    const rawPhone = String(req.body?.phoneNumber || "");
    const cleanNumber = rawPhone.replace(/[^0-9]/g, "");
    if (cleanNumber.length < 8) {
      return res.status(400).json({ error: "Nomor WhatsApp tidak valid." });
    }

    if (!sock) {
      await initSocket();
    }

    if (isConnected) {
      return res.json({
        connected: true,
        user: sock.user,
        pairingCode: null,
      });
    }

    await new Promise((r) => setTimeout(r, 1500));
    const code = await sock.requestPairingCode(cleanNumber);
    const formatted = code?.match(/.{1,4}/g)?.join("-") || code;

    res.json({ pairingCode: formatted });
  } catch (err) {
    res.status(500).json({
      error: err?.message || "Gagal meminta kode pairing WhatsApp.",
    });
  }
});

function buildWebpSticker(inputPath, outPath, memeText) {
  return new Promise((resolve, reject) => {
    const filters = [
      "scale=512:512:force_original_aspect_ratio=increase",
      "crop=512:512",
    ];
    if (memeText) {
      const safeText = memeText.replace(/[':]/g, "").slice(0, 40);
      filters.push(
        `drawtext=text='${safeText}':fontcolor=white:fontsize=38:borderw=4:bordercolor=black:x=(w-text_w)/2:y=h-text_h-24`
      );
    }

    ffmpeg(inputPath)
      .videoFilters(filters)
      .outputOptions(["-vcodec libwebp", "-lossless 0", "-q:v 80", "-loop 0", "-an"])
      .save(outPath)
      .on("end", () => resolve(outPath))
      .on("error", reject);
  });
}

function buildOpusOgg(inputPath, outPath, startSec, endSec) {
  const duration = Math.min(10, Math.max(1, Number(endSec) - Number(startSec)));
  return new Promise((resolve, reject) => {
    ffmpeg(inputPath)
      .setStartTime(Math.max(0, Number(startSec) || 0))
      .setDuration(duration)
      .audioChannels(1)
      .audioFrequency(48000)
      .audioCodec("libopus")
      .format("ogg")
      .save(outPath)
      .on("end", () => resolve(outPath))
      .on("error", reject);
  });
}

app.post(
  "/send-audio-sticker",
  upload.fields([
    { name: "media", maxCount: 1 },
    { name: "audio", maxCount: 1 },
  ]),
  async (req, res) => {
    if (!sock || !isConnected || !sock.user?.id) {
      return res.status(400).json({
        error: "WhatsApp belum terhubung. Lakukan pairing terlebih dahulu.",
      });
    }

    const mediaFile = req.files?.media?.[0];
    const audioFile = req.files?.audio?.[0];
    if (!mediaFile) {
      return res.status(400).json({ error: "File media wajib disertakan." });
    }

    const tmpWebp = path.join(os.tmpdir(), `mori-${Date.now()}.webp`);
    const tmpOgg = path.join(os.tmpdir(), `mori-${Date.now()}.ogg`);

    try {
      const { audioStart = 0, audioEnd = 5, memeText = "" } = req.body || {};
      await buildWebpSticker(mediaFile.path, tmpWebp, memeText);
      const webpBuffer = fs.readFileSync(tmpWebp);

      const myJid = sock.user.id.replace(/:\d+@/, "@");
      await sock.sendMessage(myJid, { sticker: webpBuffer });

      if (audioFile) {
        await buildOpusOgg(audioFile.path, tmpOgg, audioStart, audioEnd);
        const oggBuffer = fs.readFileSync(tmpOgg);
        await sock.sendMessage(myJid, {
          audio: oggBuffer,
          mimetype: "audio/ogg; codecs=opus",
          ptt: true,
        });
      }

      res.json({ ok: true, deliveredTo: myJid });
    } catch (err) {
      res.status(500).json({
        error: err?.message || "Gagal mengirim stiker ke WhatsApp.",
      });
    } finally {
      [mediaFile?.path, audioFile?.path, tmpWebp, tmpOgg].forEach((p) => {
        if (p && fs.existsSync(p)) fs.unlinkSync(p);
      });
    }
  }
);

app.listen(PORT, () => {
  console.log(`Mori WA Backend running on port ${PORT}`);
  if (fs.existsSync(AUTH_DIR)) {
    initSocket().catch(() => {});
  }
});
