# Hairstyle Try-On (换发型)

Try hairstyles and hair colors on your own photo. Pick from 98 cuts (59 women's, 39 men's) and 30 colors, add details, and choose the photo's own angle or a four-view picture. Compare each result with the original and download it. An [ai-space](https://ai-space.me) app.

Photos and results are stored in the Space. Generating sends the photo to the image model the Space uses (`POST /api/model/image`, which needs a codex runtime). The app has no API key of its own.

```bash
bun install
bun run check   # install, type check, tests
bun run dev     # http://127.0.0.1:9210, data in ./data; generating is off without a Space
```

Install it from the app store in your Space, or run `space app install hairstyle`.

MIT licensed. `web/kit.css` is a copy of ai-space's UI kit (MIT; the notice is in the file).
