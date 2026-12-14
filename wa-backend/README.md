# Mori WA Backend Microservice

Persistent Node.js + Baileys + FFmpeg microservice for pairing your WhatsApp account and delivering 1:1 WebP stickers + Opus audio voice notes directly to your chat.

## Local Usage

```bash
cd wa-backend
npm install
npm start
```

Expose locally with `cloudflared tunnel --url http://localhost:4000` or `ngrok http 4000`, then paste the HTTPS URL into Mori's **WhatsApp Sticker Studio -> Koneksi WA -> URL Server WA Backend**.

## Deploy to Railway / Render / Koyeb

1. Deploy the `wa-backend` directory using the included `Dockerfile`.
2. Copy your generated public HTTPS URL (e.g. `https://mori-wa.up.railway.app`).
3. Paste it into the **URL Server WA Backend** input inside Mori (or set `NEXT_PUBLIC_WA_BACKEND_URL` in Vercel).
