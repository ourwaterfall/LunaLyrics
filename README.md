# LunaLyrics · AI Auto Lyrics Studio

Upload a song or video and LunaLyrics will:

1. **Recognise the song** with Gemini.
2. **Pull the official lyrics** from LRCLIB (with line timing when available).
3. **Sync every single word** to the audio with Gemini (or transcribe by ear when no official lyrics exist).
4. Let you **preview** a lyric video live with effects (Karaoke, Glow, Rise, Bounce, Reveal, Neon), backgrounds (Aurora, Night sky, your video, your image, black), fonts, colours, 9:16 / 1:1 / 16:9 layouts and an audio visualizer.
5. **Edit** anything: tap words to seek, nudge start/end, set to playhead, edit lines, Tap Sync mode, shift all, undo/redo, AI re-sync.
6. **Export** an MP4/WebM lyric video (720p/1080p, 30/60 fps), word-synced LRC, line LRC, SRT, JSON or TXT.

## Run

- In Google AI Studio: add `GEMINI_API_KEY` in **Secrets**. The app runs `npm run dev` (Express + Vite on port 3000).
- Locally: `npm install`, create `.env` with `GEMINI_API_KEY=...`, then `npm run dev`.
- Production: `npm run build && npm start`.

The Gemini key stays on the server. Audio is converted in the browser to a small 16 kHz mono WAV before it's sent, so even long videos upload fast.
