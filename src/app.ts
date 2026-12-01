import { buildPrompt, type Choice, cleanChoice, color, COLORS, LENGTHS, MAX_NOTE, style, STYLES } from "./catalog.ts";
import type { Asset, Look, Photo, Store } from "./db.ts";
import { AppError, badRequest, notFound, unavailable } from "./errors.ts";
import { ready as defaultReady } from "./model.ts";
import type { Worker } from "./worker.ts";

/**
 * The HTTP API the page uses. Page routes trust loopback: the space's edge holds the login.
 * Everything that costs a model call is a look, created once per idempotency key.
 */

export type AppDeps = { store: Store; worker: Worker; maxUploadBytes: number; ready?: () => { ok: boolean; reason?: string } };

type Req = Request & { params: Record<string, string> };
type Handler = (req: Req) => Response | Promise<Response>;
export type Routes = Record<string, Partial<Record<"GET" | "POST" | "PUT" | "DELETE", Handler>>>;

const KEY = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_THUMB_BYTES = 400 * 1024;

export function createRoutes({ store, worker, maxUploadBytes, ready = defaultReady }: AppDeps): Routes {
  const assetView = (a: Asset | null) => a && { id: a.id, width: a.width, height: a.height, url: `/api/assets/${a.id}`, thumbUrl: a.thumbId ? `/api/assets/${a.thumbId}` : null };
  const lookView = ({ prompt: _, ...l }: Look) => ({
    ...l,
    result: assetView(l.resultId ? store.getAsset(l.resultId) : null),
    ahead: l.status === "queued" ? store.aheadOf(l.id) : 0,
  });
  const photoView = (p: Photo) => ({ ...p, image: assetView(store.getAsset(p.assetId)), looks: store.looksOf(p.id).length });

  const photoOf = (id: number) => {
    const p = store.getPhoto(id);
    if (!p) throw notFound("photo_not_found", "no such photo");
    return p;
  };

  /** Create the look, or return the one this key already made, and start the worker. */
  const submit = (photoId: number, choice: Choice, key: unknown) => {
    if (typeof key !== "string" || !KEY.test(key)) throw badRequest("missing_key", "the submission key is missing");
    photoOf(photoId);
    const r = ready();
    if (!r.ok) throw unavailable(r.reason ?? "not_ready", "generating is not available");
    const { look, created } = store.createLook({ ...choice, photoId, prompt: buildPrompt(choice), key });
    void worker.kick();
    return json({ ok: true, created, look: lookView(store.getLook(look.id)!) }, created ? 201 : 200);
  };

  return {
    "/healthz": { GET: () => new Response("ok") },

    "/api/catalog": {
      GET: () => {
        const r = ready();
        return json({ ok: true, styles: STYLES, colors: COLORS, lengths: LENGTHS, maxNote: MAX_NOTE, ready: r.ok, reason: r.reason ?? null });
      },
    },

    "/api/photos": {
      GET: wrap(() => json({ ok: true, photos: store.listPhotos().map(photoView) })),
      // The body is the picture itself.
      POST: wrap(async (req) => {
        const bytes = await req.bytes();
        if (!bytes.length) throw badRequest("no_picture", "no picture received");
        if (bytes.length > maxUploadBytes) throw badRequest("picture_too_large", "the picture is too large", { mb: Math.round(maxUploadBytes / 1024 / 1024) });
        const a = await store.putAsset(bytes);
        return json({ ok: true, photo: photoView(store.addPhoto(a.id)) }, 201);
      }),
    },

    "/api/photos/:id": {
      GET: wrap((req) => {
        const p = photoOf(idOf(req));
        return json({ ok: true, photo: photoView(p), looks: store.looksOf(p.id).map(lookView) });
      }),
      DELETE: wrap(async (req) => {
        await store.deletePhoto(idOf(req));
        return json({ ok: true });
      }),
    },

    "/api/photos/:id/looks": {
      POST: wrap(async (req) => {
        const body = await readJson(req);
        return submit(idOf(req), cleanChoice(body), body.key);
      }),
    },

    "/api/looks/:id": {
      DELETE: wrap(async (req) => {
        await store.deleteLook(idOf(req));
        return json({ ok: true });
      }),
    },

    // Retry by hand of a failed or cut-off look: a new look with the same choice, under a new key.
    "/api/looks/:id/retry": {
      POST: wrap(async (req) => {
        const l = store.getLook(idOf(req));
        if (!l) throw notFound("look_not_found", "no such look");
        if (l.status !== "failed" && l.status !== "unknown") throw badRequest("not_retryable", "only a failed or interrupted look can be retried");
        const body = await readJson(req);
        return submit(l.photoId, cleanChoice(l), body.key);
      }),
    },

    "/api/assets/:id": {
      GET: wrap((req) => {
        const a = store.getAsset(idOf(req));
        if (!a) throw notFound("picture_not_found", "no such picture");
        const headers: Record<string, string> = { "content-type": a.type, "cache-control": "private, max-age=31536000, immutable" };
        const name = new URL(req.url).searchParams.get("name");
        if (name !== null) headers["content-disposition"] = `attachment; filename="${name.replace(/[^A-Za-z0-9._-]/g, "") || `look-${a.id}`}.${a.file.split(".").pop()}"`;
        return new Response(Bun.file(store.assetPath(a)), { headers });
      }),
    },

    // The page draws the small copy after it has the picture: the service has no image library.
    "/api/assets/:id/thumb": {
      PUT: wrap(async (req) => {
        const a = store.getAsset(idOf(req));
        if (!a) throw notFound("picture_not_found", "no such picture");
        const bytes = await req.bytes();
        if (!bytes.length || bytes.length > MAX_THUMB_BYTES) throw badRequest("thumb_size", "the thumbnail is the wrong size");
        const thumb = await store.putAsset(bytes);
        if (thumb.id === a.id) throw badRequest("thumb_size", "the thumbnail is the picture itself");
        store.setThumb(a.id, thumb.id);
        return json({ ok: true, thumbUrl: `/api/assets/${thumb.id}` });
      }),
    },

    "/api/widget": {
      GET: () => {
        try {
          const items = store.recentLooks(8).map((l) => ({
            text: [style(l.styleId)?.name.zh ?? l.styleId, l.colorId ? color(l.colorId)?.name.zh : null].filter(Boolean).join(" · "),
            url: `/#/p/${l.photoId}/${l.id}`,
            time: l.finishedAt ?? l.createdAt,
          }));
          return json({ ok: true, items });
        } catch (e) {
          return json({ ok: false, error: (e as Error).message });
        }
      },
    },
  };
}

function idOf(req: Req): number {
  const n = Number(req.params.id);
  if (!Number.isSafeInteger(n) || n <= 0) throw badRequest("bad_id", "not an id");
  return n;
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw badRequest("bad_json", "the body must be a JSON object");
  return body as Record<string, unknown>;
}

function wrap(h: Handler): Handler {
  return async (req) => {
    try {
      return await h(req);
    } catch (e) {
      if (e instanceof AppError) return json({ ok: false, error: e.message, code: e.code, params: e.params }, e.status);
      console.error("[hairstyle]", e);
      return json({ ok: false, error: (e as Error).message, code: "internal" }, 500);
    }
  };
}

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
