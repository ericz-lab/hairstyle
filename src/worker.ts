import type { Store } from "./db.ts";
import type { Generator, ImageAnswer } from "./model.ts";

/**
 * One generation at a time, oldest first, from the looks table: a restart loses nothing that
 * was waiting. `kick` is called after every new look and at boot.
 */
export class Worker {
  private busy = false;
  constructor(private readonly store: Store, private readonly generate: Generator, private readonly timeoutMs: number, private readonly log = (m: string) => console.log(`[hairstyle] ${m}`)) {}

  /** Resolves when the queue is empty; a second call while running returns at once. */
  async kick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      for (let l = this.store.nextQueued(); l; l = this.store.nextQueued()) await this.run(l.id);
    } finally {
      this.busy = false;
    }
  }

  private async run(id: number) {
    const look = this.store.getLook(id)!;
    this.store.markRunning(id);
    const started = Date.now();
    const took = () => `${Math.round((Date.now() - started) / 1000)}s`;
    let answer: ImageAnswer;
    try {
      const photo = this.store.getAsset(this.store.getPhoto(look.photoId)!.assetId)!;
      const image = await Bun.file(this.store.assetPath(photo)).bytes();
      answer = await this.generate({ prompt: look.prompt, image, tag: look.view === "four" ? "four-views" : "try-on", timeoutMs: this.timeoutMs }, AbortSignal.timeout(this.timeoutMs + 60_000));
    } catch (e) {
      answer = { ok: false, error: (e as Error).message };
    }
    const meta = { model: answer.model, runtime: answer.runtime, callId: answer.callId };
    if (!answer.ok) {
      this.log(`look ${id} failed after ${took()}: ${answer.error}`);
      return this.store.finishLook(id, "failed", { ...meta, error: answer.error });
    }
    try {
      const result = await this.store.putAsset(answer.image);
      this.store.finishLook(id, "done", { ...meta, resultId: result.id });
      this.log(`look ${id} done in ${took()}`);
    } catch (e) {
      this.store.finishLook(id, "failed", { ...meta, error: `the result could not be saved: ${(e as Error).message}` });
    }
  }
}
