/**
 * Every string the page shows, in Chinese and English (ai-space docs/app-spec.md#app-pages), and
 * the language and theme controls. The inline script in index.html applies both before the first
 * paint. Names of cuts and colours come from the API in both languages; errors come as codes.
 */

const MESSAGES = {
  zh: {
    title: "换发型",
    language: "语言",
    theme_system: "主题：跟随系统",
    theme_light: "主题：浅色",
    theme_dark: "主题：深色",
    themeNext: "点击切换",
    dropToUpload: "松手上传这张照片",
    noticeTitle: "暂时不能生成。",
    noticeText: "{reason}。可以先上传照片，也能查看已有的结果。",
    "reason.not_connected": "没有连上 ai-space 的模型服务",
    "reason.not_ready": "生成服务还没准备好",
    serviceDown: "服务连不上：{error}",
    loadFailed: "打不开：{error}",
    working: "正在处理…",
    preparing: "正在准备照片…",
    uploading: "正在上传…",
    pictureUnreadable: "这张图片无法读取，请换成 JPEG 或 PNG",
    pictureTooLarge: "图片压缩后仍然过大",
    cancel: "取消",
    photo: "照片",
    addPhoto: "上传照片",
    photoN: "照片 {n}",
    gender: "性别",
    female: "女",
    male: "男",
    hairstyle: "发型",
    length: "长度",
    popular: "热门",
    "very-short": "极短",
    short: "短",
    medium: "中",
    long: "长",
    search: "搜索全部 {n} 款发型",
    noMatch: "没有匹配的发型",
    color: "发色",
    keepColor: "保持原发色",
    natural: "自然色",
    fashion: "潮色",
    note: "补充要求（可选）",
    notePlaceholder: "例如：刘海薄一点，发尾内扣",
    view: "出图方式",
    origin: "原图角度",
    four: "四视图",
    generate: "生成",
    pickPhotoFirst: "先上传或选一张照片",
    pickStyleFirst: "先选一款发型",
    queuedToast: "已加入队列，可以继续选下一款",
    startTitle: "上传一张正脸照片",
    startDrop: "把照片拖到这里，或点击选择。光线均匀、头发完整入镜时效果最好。",
    choosePhoto: "选择照片",
    privacy: "照片保存在这台 Space 里。生成时，照片会发给 Space 配置的图像模型。",
    original: "原图",
    result: "新发型",
    compare: "拖动对比原图和新发型",
    noLooks: "选好发型，点「生成」。新发型会出现在这里。",
    looks: "试过的发型",
    queued: "排队中，前面还有 {n} 个",
    queuedNext: "马上开始",
    running: "生成中，通常要一两分钟。可以关掉页面，任务会继续跑。",
    failed: "没有生成成功",
    unknown: "服务重启打断了这次生成。它没有自动重试，因为模型调用可能已经计费。",
    short_queued: "排队中",
    short_running: "生成中",
    short_failed: "失败",
    short_unknown: "已中断",
    retry: "重试",
    download: "下载",
    remove: "删除",
    cancelLook: "取消排队",
    deletePhoto: "删除照片",
    deletePhotoTitle: "删除这张照片？",
    deletePhotoText: "照片和它的所有换发型结果都会删除，无法恢复。",
    deleteLookTitle: "删除这个结果？",
    deleteLookText: "删除后无法恢复。",
    disclaimer: "AI 生成，仅供参考。",
    "error.image_type": "只支持 JPEG、PNG 或 WebP 图片",
    "error.image_size": "读不出图片尺寸，文件可能已损坏",
    "error.no_picture": "没有收到图片",
    "error.picture_too_large": "图片太大，最多 {mb} MB",
    "error.photo_not_found": "这张照片已经不在了",
    "error.look_not_found": "这个结果已经不在了",
    "error.picture_not_found": "这张图片已经不在了",
    "error.photo_busy": "这张照片还有发型在排队或生成，请稍后再删",
    "error.look_busy": "正在生成，完成后才能删除",
    "error.no_style": "没有这款发型",
    "error.no_color": "没有这个发色",
    "error.note_length": "补充要求最多 {max} 个字",
    "error.not_retryable": "只有失败或中断的任务可以重试",
    "error.not_connected": "没有连上 ai-space 的模型服务",
    "error.internal": "服务内部出错，请稍后重试",
  },
  en: {
    title: "Hairstyle Try-On",
    language: "Language",
    theme_system: "Theme: system",
    theme_light: "Theme: light",
    theme_dark: "Theme: dark",
    themeNext: "click to change",
    dropToUpload: "Drop to upload this photo",
    noticeTitle: "Generating is unavailable.",
    noticeText: "{reason}. You can still upload photos and view earlier results.",
    "reason.not_connected": "The ai-space model service is not connected",
    "reason.not_ready": "The generator is not ready",
    serviceDown: "The service cannot be reached: {error}",
    loadFailed: "Could not open this: {error}",
    working: "Working…",
    preparing: "Preparing the photo…",
    uploading: "Uploading…",
    pictureUnreadable: "This picture cannot be read. Try a JPEG or PNG.",
    pictureTooLarge: "The picture is still too large after compression",
    cancel: "Cancel",
    photo: "Photo",
    addPhoto: "Upload a photo",
    photoN: "Photo {n}",
    gender: "Gender",
    female: "Women",
    male: "Men",
    hairstyle: "Hairstyle",
    length: "Length",
    popular: "Popular",
    "very-short": "Very short",
    short: "Short",
    medium: "Medium",
    long: "Long",
    search: "Search all {n} hairstyles",
    noMatch: "No matching hairstyle",
    color: "Hair color",
    keepColor: "Keep my color",
    natural: "Natural",
    fashion: "Fashion",
    note: "Details (optional)",
    notePlaceholder: "For example: lighter bangs, ends curled in",
    view: "Output",
    origin: "Same angle",
    four: "Four views",
    generate: "Generate",
    pickPhotoFirst: "Upload or pick a photo first",
    pickStyleFirst: "Pick a hairstyle first",
    queuedToast: "Added to the queue. You can pick another one.",
    startTitle: "Upload a front-facing photo",
    startDrop: "Drop a photo here or click to choose one. Even light and all of your hair in frame work best.",
    choosePhoto: "Choose a photo",
    privacy: "Photos are stored in this Space. Generating sends the photo to the image model your Space uses.",
    original: "Original",
    result: "New hairstyle",
    compare: "Drag to compare the original and the new hairstyle",
    noLooks: "Pick a hairstyle and click Generate. The result will appear here.",
    looks: "Hairstyles tried",
    queued: "In the queue, {n} ahead",
    queuedNext: "Starting now",
    running: "Generating. This usually takes a minute or two. You can close the page and it will keep going.",
    failed: "This one could not be generated",
    unknown: "A service restart interrupted this one. It was not retried automatically, because the model call may already have been charged.",
    short_queued: "Queued",
    short_running: "Generating",
    short_failed: "Failed",
    short_unknown: "Interrupted",
    retry: "Retry",
    download: "Download",
    remove: "Delete",
    cancelLook: "Cancel",
    deletePhoto: "Delete photo",
    deletePhotoTitle: "Delete this photo?",
    deletePhotoText: "The photo and all its results will be deleted. This cannot be undone.",
    deleteLookTitle: "Delete this result?",
    deleteLookText: "This cannot be undone.",
    disclaimer: "AI-generated, for reference only.",
    "error.image_type": "Only JPEG, PNG or WebP pictures are supported",
    "error.image_size": "The picture's size cannot be read. The file may be damaged.",
    "error.no_picture": "No picture was received",
    "error.picture_too_large": "The picture is too large. The limit is {mb} MB.",
    "error.photo_not_found": "This photo no longer exists",
    "error.look_not_found": "This result no longer exists",
    "error.picture_not_found": "This picture no longer exists",
    "error.photo_busy": "This photo still has hairstyles being made. Delete it later.",
    "error.look_busy": "You can delete this once it has finished generating",
    "error.no_style": "This hairstyle does not exist",
    "error.no_color": "This hair color does not exist",
    "error.note_length": "Details can have at most {max} characters",
    "error.not_retryable": "Only a failed or interrupted result can be retried",
    "error.not_connected": "The ai-space model service is not connected",
    "error.internal": "Something went wrong in the service. Try again later.",
  },
} as const;

export type Lang = keyof typeof MESSAGES;
export type Key = keyof (typeof MESSAGES)["en"];
/** Words in both languages, as the API sends them. */
export type Text = { zh: string; en: string };
type Theme = "system" | "light" | "dark";
type Vars = Record<string, string | number>;

const root = document.documentElement;
const LANG_KEY = "hairstyle.lang";
const THEME_KEY = "hairstyle.theme";
const save = (key: string, value: string) => {
  try { localStorage.setItem(key, value); } catch { /* private mode: the choice lasts this visit */ }
};

export let lang: Lang = root.lang.startsWith("zh") ? "zh" : "en";
let theme: Theme = (root.dataset.theme as Theme | undefined) ?? "system";
// A ?lang from the panel sticks, so the page opened later on its own keeps it.
if (new URLSearchParams(location.search).get("lang")) save(LANG_KEY, lang);

export function t(key: Key, vars: Vars = {}): string {
  const s: string = MESSAGES[lang][key] ?? MESSAGES.en[key];
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] !== undefined ? String(vars[k]) : m));
}

/** The catalog's words in the page language. */
export const tx = (text: Text | undefined): string => (text ? text[lang] : "");

const locale = () => (lang === "zh" ? "zh-CN" : "en");
/** An error from the API, by its code; anything else (the network, ai-space, the model) as it came. */
export class ApiError extends Error {
  constructor(message: string, readonly code?: string, readonly params: Vars = {}) {
    super(message);
  }
}

export function errorText(e: unknown): string {
  if (e instanceof ApiError && e.code) {
    const key = `error.${e.code}` as Key;
    if (key in MESSAGES.en) return t(key, e.params);
  }
  return e instanceof Error ? e.message : String(e);
}

export function reasonText(code: string | null): string {
  const key = `reason.${code ?? "not_ready"}` as Key;
  return key in MESSAGES.en ? t(key) : (code ?? t("reason.not_ready"));
}

const ICONS: Record<Theme, string> = {
  system: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
  light: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  dark: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>',
};

/** The fixed text in index.html (`data-i18n`, `data-i18n-label`) and both controls. */
function paint() {
  root.lang = locale();
  document.title = t("title");
  document.body.dataset.drop = t("dropToUpload");
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) el.textContent = t(el.dataset.i18n as Key);
  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n-label]")) el.setAttribute("aria-label", t(el.dataset.i18nLabel as Key));
  const langs = document.querySelector<HTMLElement>("#langs")!;
  langs.setAttribute("aria-label", t("language"));
  for (const b of langs.querySelectorAll<HTMLElement>("[data-lang]")) b.setAttribute("aria-pressed", String(b.dataset.lang === lang));
  const button = document.querySelector<HTMLButtonElement>("#theme")!;
  button.title = `${t(`theme_${theme}`)} (${t("themeNext")})`;
  button.setAttribute("aria-label", button.title);
  button.innerHTML = `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[theme]}</svg>`;
}

/** Wires the 中 / EN switch and the theme button; `onLang` redraws what the app drew. */
export function setupPrefs(onLang: () => void) {
  document.querySelector("#langs")!.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-lang]");
    if (!b || b.dataset.lang === lang) return;
    lang = b.dataset.lang as Lang;
    save(LANG_KEY, lang);
    paint();
    onLang();
  });
  document.querySelector("#theme")!.addEventListener("click", () => {
    theme = ({ system: "light", light: "dark", dark: "system" } as const)[theme];
    if (theme === "system") delete root.dataset.theme;
    else root.dataset.theme = theme;
    save(THEME_KEY, theme);
    paint();
  });
  paint();
}
