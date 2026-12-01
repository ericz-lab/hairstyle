import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRoutes } from "./app.ts";
import { buildPrompt, COLORS, STYLES } from "./catalog.ts";
import { Store } from "./db.ts";
import type { Generator, ImageCall } from "./model.ts";
import { png } from "./testing.ts";
import { Worker } from "./worker.ts";

const cleanups: (() => void)[] = [];
afterEach(() => { while (cleanups.length) cleanups.pop()!(); });

/** The real routes on a real port, over a temporary store, with a fake model. */
function boot(opts: { generate?: Generator; ready?: boolean } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "hairstyle-"));
  const store = new Store(join(dir, "main.db"), join(dir, "blobs"));
  const calls: ImageCall[] = [];
  const generate = opts.generate ?? (async () => ({ ok: true as const, image: png(40, 60, [calls.length, 9, 9]), text: "", model: "m", runtime: "codex", callId: 7 }));
  const worker = new Worker(store, (c, s) => { calls.push(c); return generate(c, s); }, 1000, () => {});
  const server = Bun.serve({
    hostname: "127.0.0.1", port: 0,
    routes: createRoutes({ store, worker, maxUploadBytes: 100_000, ready: () => (opts.ready === false ? { ok: false, reason: "not_connected" } : { ok: true }) }) as never,
    fetch: () => new Response("", { status: 404 }),
  });
  cleanups.push(() => { void server.stop(true); store.close(); rmSync(dir, { recursive: true, force: true }); });
  const req = async (method: string, path: string, body?: unknown) => {
    const raw = body instanceof Uint8Array;
    const res = await fetch(`http://127.0.0.1:${server.port}${path}`, { method, body: body === undefined ? undefined : raw ? new Blob([body as Uint8Array<ArrayBuffer>]) : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  const files = () => (existsSync(join(dir, "blobs")) ? readdirSync(join(dir, "blobs"), { recursive: true }).filter((f) => /\.(png|jpg|webp)$/.test(String(f))) : []);
  const settled = async (photoId: number) => {
    for (let i = 0; i < 100; i++) {
      const r = await req("GET", `/api/photos/${photoId}`);
      if (r.body.looks.every((l: any) => l.status !== "queued" && l.status !== "running")) return r.body;
      await Bun.sleep(10);
    }
    throw new Error("the queue did not settle");
  };
  return { store, calls, req, files, settled };
}

const choice = (key: string, more = {}) => ({ styleId: "f-wolf-cut", colorId: "rose-gold", note: " soft  ends ", view: "origin", key, ...more });

test("the library keeps the site's 98 cuts and 30 colours, with unique ids and both languages", () => {
  expect(STYLES.filter((s) => s.gender === "female")).toHaveLength(59);
  expect(STYLES.filter((s) => s.gender === "male")).toHaveLength(39);
  expect(COLORS).toHaveLength(30);
  for (const list of [STYLES, COLORS]) {
    expect(new Set(list.map((x) => x.id)).size).toBe(list.length);
    for (const x of list) expect(x.name.zh && x.name.en).toBeTruthy();
  }
});

test("the prompt carries the cut, the colour, the view and the note", () => {
  const p = buildPrompt({ styleId: "m-buzz-cut", colorId: null, note: "fade the sides", view: "origin" });
  expect(p).toContain("men's hairstyle: Buzz Cut (very short hair)");
  expect(p).toContain("Keep the hair colour of img1");
  expect(p).toContain("same framing");
  expect(p).toEndWith("fade the sides");
  const four = buildPrompt({ styleId: "f-bob-cut", colorId: "copper", note: "", view: "four" });
  expect(four).toContain("Dye the hair copper");
  expect(four).toContain("2 by 2 grid");
  expect(four).not.toContain("same framing");
});

test("a photo and a look from upload to result, always made from the photo", async () => {
  const s = boot();
  const photo = png(300, 400);
  const up = await s.req("POST", "/api/photos", photo);
  expect(up.status).toBe(201);
  const id = up.body.photo.id;
  expect((await s.req("POST", "/api/photos", photo)).body.photo.id).toBe(id);

  await s.req("POST", `/api/photos/${id}/looks`, choice("key-aaaa-1"));
  await s.req("POST", `/api/photos/${id}/looks`, choice("key-aaaa-2", { view: "four", colorId: null }));
  const { looks } = await s.settled(id);
  expect(looks.map((l: any) => l.status)).toEqual(["done", "done"]);
  expect(looks[1]).toMatchObject({ styleId: "f-wolf-cut", colorId: "rose-gold", note: "soft ends", callId: 7 });
  expect(looks[0].result.url).toStartWith("/api/assets/");
  expect(s.calls.map((c) => c.tag)).toEqual(["try-on", "four-views"]);
  for (const c of s.calls) expect(Buffer.from(c.image).equals(Buffer.from(photo))).toBe(true);
  expect((await s.req("GET", "/api/widget")).body.items).toHaveLength(2);
});

test("one key makes one look, and spends one call", async () => {
  const s = boot();
  const id = (await s.req("POST", "/api/photos", png(30, 30))).body.photo.id;
  expect((await s.req("POST", `/api/photos/${id}/looks`, choice("same-key-1"))).status).toBe(201);
  expect((await s.req("POST", `/api/photos/${id}/looks`, choice("same-key-1"))).status).toBe(200);
  await s.settled(id);
  expect(s.calls).toHaveLength(1);
});

test("bad input is refused with a code", async () => {
  const s = boot();
  expect((await s.req("POST", "/api/photos", new TextEncoder().encode("not a picture at all, just text"))).body.code).toBe("image_type");
  const id = (await s.req("POST", "/api/photos", png(30, 30))).body.photo.id;
  const post = async (more: object) => (await s.req("POST", `/api/photos/${id}/looks`, choice("bad-input-1", more))).body.code;
  expect(await post({ styleId: "nope" })).toBe("no_style");
  expect(await post({ colorId: "nope" })).toBe("no_color");
  expect(await post({ view: "side" })).toBe("bad_view");
  expect(await post({ note: "x".repeat(301) })).toBe("note_length");
  expect(await post({ key: "x" })).toBe("missing_key");
  expect((await s.req("GET", "/api/photos/99")).body.code).toBe("photo_not_found");
  expect(s.calls).toHaveLength(0);
});

test("without ai-space a look is refused before anything is queued", async () => {
  const s = boot({ ready: false });
  const id = (await s.req("POST", "/api/photos", png(30, 30))).body.photo.id;
  const r = await s.req("POST", `/api/photos/${id}/looks`, choice("not-ready-1"));
  expect([r.status, r.body.code]).toEqual([503, "not_connected"]);
  expect(s.store.looksOf(id)).toHaveLength(0);
});

test("a failed look keeps the reason and can be retried by hand", async () => {
  let fail = true;
  const s = boot({ generate: async () => (fail ? { ok: false, error: "no picture" } : { ok: true, image: png(40, 40), text: "" }) });
  const id = (await s.req("POST", "/api/photos", png(30, 30))).body.photo.id;
  await s.req("POST", `/api/photos/${id}/looks`, choice("retry-key-1"));
  const failed = (await s.settled(id)).looks[0];
  expect(failed).toMatchObject({ status: "failed", error: "no picture" });
  fail = false;
  expect((await s.req("POST", `/api/looks/${failed.id}/retry`, { key: "retry-key-2" })).status).toBe(201);
  const { looks } = await s.settled(id);
  expect(looks.map((l: any) => l.status)).toEqual(["done", "failed"]);
  expect((await s.req("POST", `/api/looks/${looks[0].id}/retry`, { key: "retry-key-3" })).body.code).toBe("not_retryable");
});

test("a look cut off by a restart is marked and not run again", async () => {
  const s = boot();
  const a = await s.store.putAsset(png(30, 30));
  const p = s.store.addPhoto(a.id);
  const { look } = s.store.createLook({ photoId: p.id, styleId: "f-bob-cut", colorId: null, note: "", view: "origin", prompt: "p", key: "restart-1" });
  s.store.markRunning(look.id);
  expect((await s.req("DELETE", `/api/looks/${look.id}`)).body.code).toBe("look_busy");
  expect((await s.req("DELETE", `/api/photos/${p.id}`)).body.code).toBe("photo_busy");
  expect(s.store.recoverInterrupted()).toBe(1);
  expect(s.store.getLook(look.id)!.status).toBe("unknown");
  expect(s.store.nextQueued()).toBeNull();
});

test("deleting a look, then its photo, removes their files and thumbnails", async () => {
  const s = boot();
  const photo = (await s.req("POST", "/api/photos", png(300, 400))).body.photo;
  expect((await s.req("PUT", `/api/assets/${photo.image.id}/thumb`, png(30, 40))).status).toBe(200);
  await s.req("POST", `/api/photos/${photo.id}/looks`, choice("delete-key-1"));
  const look = (await s.settled(photo.id)).looks[0];
  expect(s.files()).toHaveLength(3);
  await s.req("DELETE", `/api/looks/${look.id}`);
  expect(s.files()).toHaveLength(2);
  await s.req("DELETE", `/api/photos/${photo.id}`);
  expect(s.files()).toHaveLength(0);
});
