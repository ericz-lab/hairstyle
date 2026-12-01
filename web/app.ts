/**
 * The page, one screen: what to try on the left (panel), the photo and its results on the right
 * (stage). Hash routes `#/p/<photo>/<look>`, no framework. Every string comes from i18n.ts.
 */

import { $, api, ask, busy, h, newKey, toast } from "./dom.ts";
import { errorText, reasonText, setupPrefs, t, type Text, tx } from "./i18n.ts";

type Gender = "female" | "male";
type Length = "very-short" | "short" | "medium" | "long";
type Style = { id: string; gender: Gender; length: Length; name: Text; popular: boolean };
type Color = { id: string; group: "natural" | "fashion"; name: Text; swatch: string };
type Catalog = { styles: Style[]; colors: Color[]; lengths: Length[]; maxNote: number; ready: boolean; reason: string | null };
type Picture = { id: number; width: number; height: number; url: string; thumbUrl: string | null };
type Photo = { id: number; image: Picture; looks: number };
type Look = {
  id: number; photoId: number; styleId: string; colorId: string | null; note: string; view: "origin" | "four";
  status: "queued" | "running" | "done" | "failed" | "unknown"; result: Picture | null; error: string | null; ahead: number;
};

const POLL_MS = 3000;
const panel = $("#panel");
const stage = $("#stage");
const picker = $<HTMLInputElement>("#picker");

let catalog: Catalog;
let photos: Photo[] = [];
let looks: Look[] = [];
let photoId: number | null = null;
let lookId: number | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
/** Goes up with every route: an answer for an earlier screen is dropped. */
let visit = 0;

const form = { gender: "female" as Gender, filter: "popular" as Length | "popular", query: "", styleId: null as string | null, colorId: null as string | null, note: "", view: "origin" as "origin" | "four" };

const styleOf = (id: string | null) => catalog.styles.find((s) => s.id === id);
const colorOf = (id: string | null) => catalog.colors.find((c) => c.id === id);
const live = (l: Look) => l.status === "queued" || l.status === "running";
const current = () => photos.find((p) => p.id === photoId);
const lookName = (l: Look) => [tx(styleOf(l.styleId)?.name) || l.styleId, tx(colorOf(l.colorId)?.name), l.view === "four" ? t("four") : ""].filter(Boolean).join(" · ");

// ------------------------------------------------------------------ pictures

async function scaled(source: Blob, max: number, qualities: number[], limit: number): Promise<Blob | null> {
  const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff"; // JPEG has no transparency
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  for (const q of qualities) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
    if (blob && blob.size < limit) return blob;
  }
  return null;
}

/** Turn upright, fit into 2048 px, re-encode: drops EXIF and stays under the 5 MB the model takes. */
async function upload(file: File) {
  busy(t("preparing"));
  try {
    const blob = await scaled(file, 2048, [0.92, 0.8, 0.65], 4.5 * 1024 * 1024).catch(() => { throw new Error(t("pictureUnreadable")); });
    if (!blob) throw new Error(t("pictureTooLarge"));
    busy(t("uploading"));
    const { photo } = await api<{ photo: Photo }>("/api/photos", { method: "POST", body: blob });
    if (location.hash === `#/p/${photo.id}`) await route();
    else location.hash = `#/p/${photo.id}`;
  } catch (e) {
    toast(errorText(e), "error");
  } finally {
    busy(null);
    picker.value = "";
  }
}

/** Pictures whose small copy was already asked for in this visit. */
const thumbing = new Set<number>();

/** Make and keep the small copy of a picture that has none; without it the full picture is shown. */
async function ensureThumb(p: Picture | null) {
  if (!p || p.thumbUrl || thumbing.has(p.id)) return;
  thumbing.add(p.id);
  try {
    const blob = await scaled(await (await fetch(p.url)).blob(), 360, [0.82, 0.6], 380 * 1024);
    if (blob) p.thumbUrl = (await api<{ thumbUrl: string }>(`/api/assets/${p.id}/thumb`, { method: "PUT", body: blob })).thumbUrl;
  } catch { /* the full picture stands in */ }
}

const small = (p: Picture) => p.thumbUrl ?? p.url;

// ------------------------------------------------------------------ panel: what to try

function seg<T extends string>(label: string, values: readonly T[], value: T, pick: (v: T) => void) {
  return h("div", { class: "sp-seg in-tile wide", role: "group", "aria-label": label },
    ...values.map((v) => h("button", { type: "button", "aria-pressed": String(v === value), onclick: () => pick(v) }, t(v as never))));
}

const section = (title: string, detail: string | null, ...children: (Node | null)[]) =>
  h("section", { class: "group" }, h("div", { class: "group-head" }, h("h2", {}, title), detail ? h("span", {}, detail) : null), ...children);

function matches(): Style[] {
  const q = form.query.trim().toLowerCase();
  return catalog.styles.filter((s) => s.gender === form.gender && (q ? s.name.zh.includes(q) || s.name.en.toLowerCase().includes(q) : form.filter === "popular" ? s.popular : s.length === form.filter));
}

function drawStyles() {
  const list = matches();
  $("#styles").replaceChildren(...(list.length
    ? list.map((s) => h("button", { type: "button", class: "chip", "aria-pressed": String(s.id === form.styleId), onclick: () => { form.styleId = s.id; drawPanel(); } }, tx(s.name)))
    : [h("p", { class: "quiet" }, t("noMatch"))]));
}

function drawPanel() {
  // A redraw keeps the panel where it was scrolled to, and the focused control focused.
  const scroll = $(".panel-scroll", panel)?.scrollTop ?? 0;
  const styleScroll = $("#styles")?.scrollTop ?? 0;
  const focusables = () => [...panel.querySelectorAll<HTMLElement>("button, input, textarea")];
  const focused = focusables().indexOf(document.activeElement as HTMLElement);
  const picked = styleOf(form.styleId);
  const set = <K extends keyof typeof form>(key: K) => (v: (typeof form)[K]) => { form[key] = v; drawPanel(); };
  const total = catalog.styles.filter((s) => s.gender === form.gender).length;

  const search = h("input", { type: "search", class: "sp-input", value: form.query, placeholder: t("search", { n: total }), "aria-label": t("search", { n: total }) }) as HTMLInputElement;
  search.addEventListener("input", () => { form.query = search.value; drawStyles(); });
  const note = h("textarea", { class: "sp-textarea", id: "note", rows: 2, maxlength: catalog.maxNote, placeholder: t("notePlaceholder") }) as HTMLTextAreaElement;
  note.value = form.note;
  note.addEventListener("input", () => { form.note = note.value; });

  const swatch = (c: Color) => h("button", { type: "button", class: "swatch", style: `--c:${c.swatch}`, title: tx(c.name), "aria-label": tx(c.name), "aria-pressed": String(form.colorId === c.id), onclick: () => set("colorId")(c.id) });
  const hint = !photoId ? t("pickPhotoFirst") : !picked ? t("pickStyleFirst") : [tx(picked.name), tx(colorOf(form.colorId)?.name) || t("keepColor")].join(" · ");

  panel.replaceChildren(
    h("div", { class: "panel-scroll" },
      section(t("photo"), null, h("div", { class: "photos" },
        h("button", { type: "button", class: "photo add", title: t("addPhoto"), "aria-label": t("addPhoto"), onclick: () => picker.click() }, "+"),
        ...photos.map((p) => h("a", { class: "photo", href: `#/p/${p.id}`, "aria-label": t("photoN", { n: p.id }), "aria-current": p.id === photoId ? "true" : null }, h("img", { src: small(p.image), alt: "", loading: "lazy" }))))),
      section(t("gender"), null, seg(t("gender"), ["female", "male"] as const, form.gender, (g) => {
        if (g === form.gender) return;
        form.gender = g;
        form.styleId = null;
        draw();
      })),
      section(t("hairstyle"), picked ? tx(picked.name) : null,
        search,
        seg(t("length"), ["popular", ...catalog.lengths] as const, form.filter, (v) => { form.query = ""; set("filter")(v); }),
        h("div", { class: "chips", id: "styles" })),
      section(t("color"), tx(colorOf(form.colorId)?.name) || t("keepColor"),
        h("button", { type: "button", class: "chip", "aria-pressed": String(form.colorId === null), onclick: () => set("colorId")(null) }, t("keepColor")),
        ...(["natural", "fashion"] as const).flatMap((g) => [h("h3", {}, t(g)), h("div", { class: "swatches" }, ...catalog.colors.filter((c) => c.group === g).map(swatch))])),
      section(t("view"), null, seg(t("view"), ["origin", "four"] as const, form.view, set("view"))),
      h("section", { class: "group" }, h("label", { class: "group-head", for: "note" }, t("note")), note),
    ),
    h("div", { class: "go" },
      h("span", { class: "go-hint" }, hint),
      h("button", { type: "button", class: "sp-btn-ink", id: "generate", disabled: !photoId || !picked || !catalog.ready, onclick: () => void generate() }, t("generate"))),
  );
  drawStyles();
  $(".panel-scroll", panel).scrollTop = scroll;
  $("#styles").scrollTop = styleScroll;
  if (focused >= 0) focusables()[focused]?.focus({ preventScroll: true });
}

let submitting = false;

async function generate() {
  if (submitting || !photoId || !form.styleId) return;
  submitting = true;
  const at = photoId;
  try {
    const { look } = await api<{ look: Look }>(`/api/photos/${at}/looks`, {
      method: "POST",
      body: JSON.stringify({ styleId: form.styleId, colorId: form.colorId, note: form.note, view: form.view, key: newKey() }),
    });
    toast(t("queuedToast"));
    if (photoId === at) location.hash = `#/p/${at}/${look.id}`;
  } catch (e) {
    toast(errorText(e), "error");
  } finally {
    submitting = false;
  }
}

// ------------------------------------------------------------------ stage: the photo and its looks

function drawStart() {
  const drop = h("button", { type: "button", class: "drop", onclick: () => picker.click() },
    h("strong", {}, t("startTitle")), h("span", {}, t("startDrop")), h("span", { class: "sp-btn" }, t("choosePhoto")));
  stage.replaceChildren(h("div", { class: "start" },
    drop,
    h("p", { class: "quiet" }, t("privacy")),
  ));
}

/** The result over the photo, with a draggable split. */
function compare(photo: Picture, result: Picture, name: string): HTMLElement {
  const box = h("div", { class: "frame compare", style: `--w:${result.width};--h:${result.height};--x:50%` },
    h("img", { src: result.url, alt: name, draggable: "false" }),
    h("img", { class: "before", src: photo.url, alt: t("original"), draggable: "false" }),
    h("span", { class: "line", "aria-hidden": "true" }),
    h("span", { class: "tag l" }, t("original")), h("span", { class: "tag r" }, t("result")));
  const range = h("input", { type: "range", min: 0, max: 100, value: 50, "aria-label": t("compare") }) as HTMLInputElement;
  range.addEventListener("input", () => box.style.setProperty("--x", `${range.value}%`));
  box.append(range);
  return box;
}

const single = (p: Picture, alt: string, extra = "") => h("div", { class: `frame ${extra}`, style: `--w:${p.width};--h:${p.height}` }, h("img", { src: p.url, alt }));

function drawStage() {
  const photo = current();
  if (!photo) return drawStart();
  const look = looks.find((l) => l.id === lookId);
  const actions: HTMLElement[] = [];
  let picture: HTMLElement;
  let message: HTMLElement | null = null;

  if (look?.status === "done" && look.result) {
    picture = look.view === "four" ? single(look.result, lookName(look)) : compare(photo.image, look.result, lookName(look));
    actions.push(h("a", { class: "sp-btn", href: `${look.result.url}?name=${look.styleId}-${look.id}` }, t("download")));
  } else {
    picture = single(photo.image, t("original"), look && live(look) ? "waiting" : "");
    if (!look) message = looks.length ? null : h("p", { class: "quiet" }, t("noLooks"));
    else if (look.status === "queued") message = h("p", { class: "sp-banner" }, look.ahead ? t("queued", { n: look.ahead }) : t("queuedNext"));
    else if (look.status === "running") message = h("p", { class: "sp-banner" }, t("running"));
    else {
      message = h("p", { class: "sp-banner bad" }, look.status === "unknown" ? t("unknown") : `${t("failed")}${look.error ? `: ${look.error}` : ""}`);
      const b = h("button", { type: "button", class: "sp-btn" }, t("retry")) as HTMLButtonElement;
      const key = newKey(); // one key per drawn button: a double click is one retry
      b.onclick = () => void retry(look, key, b);
      actions.push(b);
    }
  }
  if (look && look.status !== "running") actions.push(h("button", { type: "button", class: "sp-btn ghost", onclick: () => void removeLook(look) }, t(look.status === "queued" ? "cancelLook" : "remove")));
  if (!look) actions.push(h("button", { type: "button", class: "sp-btn ghost", onclick: () => void removePhoto(photo) }, t("deletePhoto")));

  const stripScroll = $(".strip", stage)?.scrollLeft ?? 0;
  const tile = (href: string, on: boolean, pic: Picture | null, label: string, state: string | null) =>
    h("a", { class: "look", href, "aria-current": on ? "true" : null, title: label },
      h("span", { class: "look-pic" }, pic ? h("img", { src: small(pic), alt: "", loading: "lazy" }) : h("span", { class: "quiet" }, state)),
      h("span", { class: "look-name" }, label));

  stage.replaceChildren(
    h("div", { class: "stage-head" }, h("h1", {}, look ? lookName(look) : t("original")), h("div", { class: "stage-actions" }, ...actions)),
    h("div", { class: "view" }, picture),
    h("div", { class: "below" }, message, look?.note ? h("p", { class: "quiet" }, look.note) : null, look?.status === "done" ? h("p", { class: "quiet" }, t("disclaimer")) : null),
    h("nav", { class: "strip", "aria-label": t("looks") },
      tile(`#/p/${photo.id}/0`, !look, photo.image, t("original"), null),
      ...looks.map((l) => tile(`#/p/${photo.id}/${l.id}`, l.id === lookId, l.result, lookName(l), l.status === "done" ? null : t(`short_${l.status}`)))),
  );
  $(".strip", stage).scrollLeft = stripScroll;
}

async function retry(look: Look, key: string, button: HTMLButtonElement) {
  button.disabled = true;
  try {
    const r = await api<{ look: Look }>(`/api/looks/${look.id}/retry`, { method: "POST", body: JSON.stringify({ key }) });
    location.hash = `#/p/${look.photoId}/${r.look.id}`;
  } catch (e) {
    button.disabled = false;
    toast(errorText(e), "error");
  }
}

async function removeLook(look: Look) {
  if (look.status === "done" && !(await ask(t("deleteLookTitle"), t("deleteLookText"), t("remove")))) return;
  try {
    await api(`/api/looks/${look.id}`, { method: "DELETE" });
    location.hash = `#/p/${look.photoId}`;
  } catch (e) {
    toast(errorText(e), "error");
    await route();
  }
}

async function removePhoto(photo: Photo) {
  if (!(await ask(t("deletePhotoTitle"), t("deletePhotoText"), t("remove")))) return;
  try {
    await api(`/api/photos/${photo.id}`, { method: "DELETE" });
    location.hash = "#/";
  } catch (e) {
    toast(errorText(e), "error");
  }
}

// ------------------------------------------------------------------ routes and loading

function draw() {
  drawPanel();
  drawStage();
}

/** Refresh the looks while one is waiting or being made; redraw only when something changed. */
function poll(at: number) {
  clearTimeout(timer);
  if (!looks.some(live)) return;
  timer = setTimeout(async () => {
    try {
      const r = await api<{ looks: Look[] }>(`/api/photos/${photoId}`);
      if (at !== visit) return;
      const state = (ls: Look[]) => JSON.stringify(ls.map((l) => [l.id, l.status, l.ahead]));
      const changed = state(r.looks) !== state(looks);
      if (changed) {
        looks = r.looks;
        drawStage();
        void thumbs(at);
      }
    } catch { /* tried again on the next round */ }
    if (at === visit) poll(at);
  }, POLL_MS);
}

async function thumbs(at: number) {
  const missing = [...photos.map((p) => p.image), ...looks.map((l) => l.result)].filter((p) => p && !p.thumbUrl && !thumbing.has(p.id));
  for (const p of missing) {
    if (at !== visit) return;
    await ensureThumb(p);
  }
}

async function route() {
  const at = ++visit;
  clearTimeout(timer);
  const [kind, p, l] = location.hash.replace(/^#\/?/, "").split("/");
  const wanted = kind === "p" && Number(p) > 0 ? Number(p) : null;
  try {
    const list = await api<{ photos: Photo[] }>("/api/photos");
    const detail = wanted ? await api<{ photo: Photo; looks: Look[] }>(`/api/photos/${wanted}`) : null;
    if (at !== visit) return;
    photos = list.photos;
    if (detail && !photos.some((x) => x.id === detail.photo.id)) photos.push(detail.photo);
    looks = detail?.looks ?? [];
    const other = photoId !== wanted;
    photoId = wanted;
    // `/0` is the photo itself; without a look the newest one is shown.
    lookId = l === undefined ? (looks[0]?.id ?? null) : Number(l) || null;
    // Another photo is likely of the person its last look was made for.
    const last = styleOf(looks[0]?.styleId ?? null);
    if (other && last && !form.styleId) form.gender = last.gender;
    draw();
    poll(at);
    void thumbs(at);
  } catch (e) {
    if (at !== visit) return;
    photoId = null;
    lookId = null;
    looks = [];
    draw();
    if (wanted) history.replaceState(null, "", "#/");
    toast(t("loadFailed", { error: errorText(e) }), "error");
  }
}

function drawNotice() {
  const n = $("#notice");
  n.hidden = catalog.ready;
  if (!catalog.ready) n.replaceChildren(h("span", {}, h("strong", {}, t("noticeTitle")), " ", t("noticeText", { reason: reasonText(catalog.reason) })));
}

/** A photo dropped anywhere on the page is uploaded. */
function setupDrop() {
  let depth = 0;
  const over = (on: boolean) => document.body.classList.toggle("dragging", on);
  const hasFile = (e: DragEvent) => [...(e.dataTransfer?.types ?? [])].includes("Files");
  document.addEventListener("dragenter", (e) => { if (hasFile(e)) { depth++; over(true); } });
  document.addEventListener("dragleave", (e) => { if (hasFile(e) && --depth <= 0) { depth = 0; over(false); } });
  document.addEventListener("dragover", (e) => { if (hasFile(e)) e.preventDefault(); });
  document.addEventListener("drop", (e) => {
    if (!hasFile(e)) return;
    e.preventDefault();
    depth = 0;
    over(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) void upload(f);
  });
}

async function boot() {
  $("#logo").append(h("img", { src: "/icon.svg", alt: "", width: 28, height: 28 }));
  setupPrefs(() => { if (catalog) { drawNotice(); draw(); } });
  try {
    catalog = await api<Catalog>("/api/catalog");
  } catch (e) {
    stage.replaceChildren(h("p", { class: "sp-banner bad" }, t("serviceDown", { error: errorText(e) })));
    return;
  }
  picker.addEventListener("change", () => { const f = picker.files?.[0]; if (f) void upload(f); });
  setupDrop();
  drawNotice();
  addEventListener("hashchange", () => void route());
  await route();
}

void boot();
