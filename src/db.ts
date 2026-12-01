import { Database } from "bun:sqlite";
import { mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { Choice, View } from "./catalog.ts";
import { badRequest, conflict, notFound } from "./errors.ts";
import { dimensions, EXT, type ImageType, sniff, stripMetadata } from "./images.ts";

/**
 * Metadata in SQLite, image bytes as files named by their hash. A photo is the person's own
 * picture; a look is one try-on made from it. Every look starts from the photo, never from
 * another look, so faces do not drift over several edits.
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS assets (
  id INTEGER PRIMARY KEY,
  sha256 TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  bytes INTEGER NOT NULL,
  file TEXT NOT NULL,
  thumb_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS photos (
  id INTEGER PRIMARY KEY,
  asset_id INTEGER NOT NULL UNIQUE REFERENCES assets(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS looks (
  id INTEGER PRIMARY KEY,
  photo_id INTEGER NOT NULL REFERENCES photos(id),
  style_id TEXT NOT NULL,
  color_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  view TEXT NOT NULL,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL,
  result_id INTEGER REFERENCES assets(id),
  model TEXT,
  runtime TEXT,
  call_id INTEGER,
  error TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS looks_photo ON looks(photo_id);
CREATE INDEX IF NOT EXISTS looks_status ON looks(status);
`;

export type Asset = { id: number; type: ImageType; width: number; height: number; bytes: number; file: string; thumbId: number | null };
export type Photo = { id: number; assetId: number; createdAt: string; updatedAt: string };
/** `unknown`: a restart cut the look off, and whether the model made the picture cannot be told. */
export type LookStatus = "queued" | "running" | "done" | "failed" | "unknown";
export type Look = Choice & {
  id: number; photoId: number; prompt: string; status: LookStatus; resultId: number | null;
  model: string | null; runtime: string | null; callId: number | null; error: string | null;
  createdAt: string; startedAt: string | null; finishedAt: string | null;
};

type Row = Record<string, unknown>;

export class Store {
  readonly db: Database;
  constructor(path: string, readonly blobDir: string, private readonly now = () => new Date().toISOString()) {
    this.db = new Database(path, { create: true });
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
    this.db.exec(SCHEMA);
  }

  close() { this.db.close(); }

  // ------------------------------------------------------------- assets

  /** Keep image bytes: type checked from the bytes, EXIF dropped, stored once per content. */
  async putAsset(raw: Uint8Array): Promise<Asset> {
    const type = sniff(raw);
    if (!type) throw badRequest("image_type", "only JPEG, PNG or WebP pictures");
    const bytes = stripMetadata(raw, type);
    const size = dimensions(bytes, type);
    if (!size || size.width < 16 || size.height < 16) throw badRequest("image_size", "the picture's size cannot be read; the file may be damaged");
    const sha = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
    const file = join(sha.slice(0, 2), `${sha}.${EXT[type]}`);
    await mkdir(dirname(join(this.blobDir, file)), { recursive: true });
    await Bun.write(join(this.blobDir, file), bytes);
    this.db.query("INSERT INTO assets (sha256, type, width, height, bytes, file, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (sha256) DO NOTHING")
      .run(sha, type, size.width, size.height, bytes.length, file, this.now());
    return asset(this.db.query("SELECT * FROM assets WHERE sha256 = ?").get(sha) as Row);
  }

  getAsset(id: number): Asset | null {
    const row = this.db.query("SELECT * FROM assets WHERE id = ?").get(id) as Row | null;
    return row ? asset(row) : null;
  }

  assetPath(a: Asset): string { return join(this.blobDir, a.file); }

  setThumb(assetId: number, thumbId: number) {
    this.db.query("UPDATE assets SET thumb_id = ? WHERE id = ?").run(thumbId, assetId);
  }

  /** Remove the given assets (and their thumbnails) that nothing refers to any more. */
  private async sweep(ids: number[]) {
    for (const id of new Set(ids)) {
      const used = this.db.query("SELECT (SELECT COUNT(*) FROM photos WHERE asset_id = ?1) + (SELECT COUNT(*) FROM looks WHERE result_id = ?1) + (SELECT COUNT(*) FROM assets WHERE thumb_id = ?1) AS n").get(id) as { n: number };
      const a = used.n ? null : this.getAsset(id);
      if (!a) continue;
      this.db.query("DELETE FROM assets WHERE id = ?").run(a.id);
      await rm(this.assetPath(a), { force: true });
      if (a.thumbId) await this.sweep([a.thumbId]);
    }
  }

  // ------------------------------------------------------------- photos

  /** The same picture uploaded again is the photo it already was. */
  addPhoto(assetId: number): Photo {
    const at = this.now();
    this.db.query("INSERT INTO photos (asset_id, created_at, updated_at) VALUES (?, ?, ?) ON CONFLICT (asset_id) DO UPDATE SET updated_at = excluded.updated_at").run(assetId, at, at);
    return photo(this.db.query("SELECT * FROM photos WHERE asset_id = ?").get(assetId) as Row);
  }

  getPhoto(id: number): Photo | null {
    const row = this.db.query("SELECT * FROM photos WHERE id = ?").get(id) as Row | null;
    return row ? photo(row) : null;
  }

  listPhotos(limit = 200): Photo[] {
    return (this.db.query("SELECT * FROM photos ORDER BY updated_at DESC, id DESC LIMIT ?").all(limit) as Row[]).map(photo);
  }

  /** A photo with its looks. Refused while one is waiting or being made: it would write into a deleted photo. */
  async deletePhoto(id: number) {
    const p = this.getPhoto(id);
    if (!p) throw notFound("photo_not_found", "no such photo");
    const looks = this.looksOf(id);
    if (looks.some((l) => l.status === "queued" || l.status === "running")) throw conflict("photo_busy", "a look is still being made");
    this.db.transaction(() => {
      this.db.query("DELETE FROM looks WHERE photo_id = ?").run(id);
      this.db.query("DELETE FROM photos WHERE id = ?").run(id);
    })();
    await this.sweep([p.assetId, ...looks.flatMap((l) => (l.resultId ? [l.resultId] : []))]);
  }

  // ------------------------------------------------------------- looks

  /** A new look to make; the same idempotency key returns the look it created the first time. */
  createLook(input: Choice & { photoId: number; prompt: string; key: string }): { look: Look; created: boolean } {
    const seen = this.db.query("SELECT * FROM looks WHERE idempotency_key = ?").get(input.key) as Row | null;
    if (seen) return { look: look(seen), created: false };
    const row = this.db.query("INSERT INTO looks (photo_id, style_id, color_id, note, view, prompt, status, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?) RETURNING *")
      .get(input.photoId, input.styleId, input.colorId, input.note, input.view, input.prompt, input.key, this.now()) as Row;
    this.touch(input.photoId);
    return { look: look(row), created: true };
  }

  getLook(id: number): Look | null {
    const row = this.db.query("SELECT * FROM looks WHERE id = ?").get(id) as Row | null;
    return row ? look(row) : null;
  }

  /** Newest first. */
  looksOf(photoId: number): Look[] {
    return (this.db.query("SELECT * FROM looks WHERE photo_id = ? ORDER BY id DESC").all(photoId) as Row[]).map(look);
  }

  recentLooks(limit: number): Look[] {
    return (this.db.query("SELECT * FROM looks WHERE status = 'done' ORDER BY finished_at DESC, id DESC LIMIT ?").all(limit) as Row[]).map(look);
  }

  /** A queued look is cancelled by deleting it; one being made is refused, since its call is already spent. */
  async deleteLook(id: number) {
    const l = this.getLook(id);
    if (!l) throw notFound("look_not_found", "no such look");
    if (l.status === "running") throw conflict("look_busy", "this look is being made");
    this.db.query("DELETE FROM looks WHERE id = ?").run(id);
    if (l.resultId) await this.sweep([l.resultId]);
  }

  nextQueued(): Look | null {
    const row = this.db.query("SELECT * FROM looks WHERE status = 'queued' ORDER BY id LIMIT 1").get() as Row | null;
    return row ? look(row) : null;
  }

  /** Looks before this one in the queue, the running one included. */
  aheadOf(id: number): number {
    return (this.db.query("SELECT COUNT(*) AS n FROM looks WHERE (status = 'queued' AND id < ?) OR status = 'running'").get(id) as { n: number }).n;
  }

  markRunning(id: number) {
    this.db.query("UPDATE looks SET status = 'running', started_at = ? WHERE id = ? AND status = 'queued'").run(this.now(), id);
  }

  finishLook(id: number, status: "done" | "failed", out: { resultId?: number; model?: string; runtime?: string; callId?: number; error?: string }) {
    this.db.query("UPDATE looks SET status = ?, result_id = ?, model = ?, runtime = ?, call_id = ?, error = ?, finished_at = ? WHERE id = ?")
      .run(status, out.resultId ?? null, out.model ?? null, out.runtime ?? null, out.callId ?? null, out.error ?? null, this.now(), id);
    const l = this.getLook(id);
    if (l) this.touch(l.photoId);
  }

  /**
   * Looks a restart cut off. The model call may have been spent, so they are marked for the
   * person to retry by hand and never run again on their own.
   */
  recoverInterrupted(): number {
    return this.db.query("UPDATE looks SET status = 'unknown', finished_at = ? WHERE status = 'running'").run(this.now()).changes;
  }

  private touch(photoId: number) {
    this.db.query("UPDATE photos SET updated_at = ? WHERE id = ?").run(this.now(), photoId);
  }
}

function asset(r: Row): Asset {
  return { id: r.id as number, type: r.type as ImageType, width: r.width as number, height: r.height as number, bytes: r.bytes as number, file: r.file as string, thumbId: r.thumb_id as number | null };
}

function photo(r: Row): Photo {
  return { id: r.id as number, assetId: r.asset_id as number, createdAt: r.created_at as string, updatedAt: r.updated_at as string };
}

function look(r: Row): Look {
  return {
    id: r.id as number, photoId: r.photo_id as number, styleId: r.style_id as string, colorId: r.color_id as string | null, note: r.note as string, view: r.view as View,
    prompt: r.prompt as string, status: r.status as LookStatus, resultId: r.result_id as number | null, model: r.model as string | null, runtime: r.runtime as string | null,
    callId: r.call_id as number | null, error: r.error as string | null, createdAt: r.created_at as string, startedAt: r.started_at as string | null, finishedAt: r.finished_at as string | null,
  };
}
