# loaf-ad

Beat-synced launch ad for **Loaf CLI** by FasFas AI.

- `loaf-ad.mp4` — 1920×1080, 60 fps, 46.7 s
- `ad/` — the frame renderer (HTML/CSS/JS, deterministic per frame) used to build it

Join the Discord: https://discord.gg/freeai

## Re-render

```sh
cd ad && npm install
node render.mjs --out frames --range 0-2799 --workers 5
```

Then encode the frames with ffmpeg over the song (not included in this repo).
