# Hairstyle Try-On - agent guide

This repository is an ai-space app. The contract is ai-space `docs/app-spec.md` (spec 1), and `space.yaml` is the only file ai-space reads.

## Where it comes from

A from-scratch rewrite, as a Space app, of an earlier hairstyle website by the same author. The library of cuts and colors and the options come from that site. None of its code is here, because it was built on a commercial template that may not be redistributed; do not copy any in. The queue, storage and image handling follow PhotoPlay (MIT). Ship no pictures of people without a license that allows it.

## Rules

1. Pictures come only from ai-space: `src/model.ts` calls `POST ${SPACE_API_URL}/api/model/image` with `SPACE_APP_TOKEN`. Never add an image API key or start a CLI here.
2. Every look is made from the original photo, never from another look, so the face does not drift.
3. A look is created once per idempotency key (`key`, made by the page). `src/worker.ts` makes one at a time. A look left `running` by a restart becomes `unknown` and is retried only by hand, because its model call may have been spent.
4. Uploads are re-encoded by the page (at most 2048 px, no EXIF) and checked and stripped again by the server. The page makes the thumbnails; the service has no image library.
5. The page follows ai-space `docs/app-spec.md#app-pages` and Space Tiles (`docs/ui-kit.md`): every string in `web/i18n.ts` in both languages, API errors as codes, full-bleed regions, one ink button.
6. The service binds `127.0.0.1:${PORT}` only. Real configuration values stay out of the repository.

## Directory map

```
space.yaml        the manifest of the git deployment (spec 1)
space.release.yaml  the package (spec 2); its components match space.yaml
src/index.ts      boot: store, restart recovery, worker, Bun.serve
src/app.ts        HTTP routes and the panel widget
src/catalog.ts    cuts, colors, input checks and the prompt
src/db.ts         schema; assets (files named by hash), photos, looks
src/worker.ts     one-at-a-time queue
src/model.ts      ai-space model service client
src/images.ts     type sniffing, dimensions, EXIF stripping
web/app.ts        the page: panel (choices) and stage (photo, compare, results)
web/i18n.ts       strings, language switch, theme button
web/kit.css       copy of the Space's /_space/ui.css; refresh it when the kit changes
```

The ids in `src/catalog.ts` are made from the English names and are stored with each look. Renaming a cut or a color changes its id, so older looks lose their name.

## Commands

`bun run check` (install, type check, tests) before every push. `bun run dev` serves on 9210 with data in `./data`.

## Deployment and release

- Git deployment: a bare repository in the workspace (`<workspace>/repos/hairstyle.git`, remote `deploy`) with `deploy/post-receive` as its hook. `git push deploy main` checks the app and restarts it. Default port 9210.
- Source: GitHub `ericz-lab/hairstyle` (public, MIT, remote `origin`).
- Store: raise `version` in `space.release.yaml` and `package.json`, commit, tag `v<version>` and push the tag. `.github/workflows/release.yml` builds, signs (secret `SPACE_SIGN_KEY`) and attaches the packages to the GitHub release; then `ericz-lab/ai-space-apps` lists the version. A released version is never replaced.
- The bundle finds the page's files from the working directory, so `src/index.ts` changes into `dist/` when it runs bundled. Do not use `new URL(..., import.meta.url).pathname`: it breaks on Windows.
- Keep `bun.lock` at `"lockfileVersion": 1` while a host runs Bun 1.3.

## Known pitfalls

- A look that fails in under 10 s with only `Reading prompt from stdin...` (a line codex prints at start) may hide the real error. On 2026-12-01 a direct `codex exec --json` on the same host showed that the ChatGPT account had reached its usage limit. Run that before looking for a bug here.
