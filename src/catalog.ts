/**
 * What a person picks from: cuts by gender and length, hair colours, and how the result is
 * framed. The library comes from the ai-hairstyle-changer site. The English name of a cut or a
 * colour is also what the model is told, so change it as carefully as a prompt.
 */

import { badRequest } from "./errors.ts";

/** Words a person reads, in both page languages (ai-space docs/app-spec.md#app-pages). */
export type Text = { zh: string; en: string };
export type Gender = "female" | "male";
export type Length = "very-short" | "short" | "medium" | "long";
export type View = "origin" | "four";

export type Style = { id: string; gender: Gender; length: Length; name: Text; popular: boolean };
export type Color = { id: string; group: "natural" | "fashion"; name: Text; /** CSS background of the swatch. */ swatch: string };

export const LENGTHS: Length[] = ["very-short", "short", "medium", "long"];
export const MAX_NOTE = 300;

/** "English name|中文名"; a leading * marks the popular ones. */
const LIBRARY: Record<Gender, Record<Length, string[]>> = {
  female: {
    "very-short": ["Buzz Cut|寸头", "*Pixie Cut|精灵短发", "*Bixie|比克西短发", "Cropped Cut|利落短发", "Textured Pixie|纹理精灵短发", "Asymmetrical Pixie|不对称精灵短发", "Pixie with Undercut|铲边精灵短发", "Micro Pixie|超短精灵发"],
    short: ["*Bob Cut|波波头", "Layered Bob|层次波波头", "*Blunt Bob|齐切波波头", "Inverted Bob|后短前长波波头", "Ear-Length Cut|齐耳短发", "*A-Line Bob|A 字波波头", "Curly Bob|卷发波波头", "French Bob|法式波波头", "Wavy Bob|微卷波波头", "Shag Cut|碎层次短发", "Pageboy|侍童头"],
    medium: ["*Lob (Long Bob)|长波波头", "Shoulder-Length Cut|齐肩发", "Bun / Updo|盘发", "Messy Bun|慵懒丸子头", "Half-Up Half-Down|半扎发", "Low Bun|低丸子头", "*Curtain Bangs|八字刘海", "Chignon|法式低髻", "*Wolf Cut|狼尾剪", "French Twist|法式扭髻", "Medium Shag|碎层次中长发", "Butterfly Cut|蝴蝶剪", "Top Knot|高丸子头", "Gibson Tuck|吉布森卷髻", "Twisted Updo|扭转盘发", "Feathered Layers|羽毛层次", "Space Buns|双丸子头", "Octopus Cut|章鱼剪", "Braided Updo|编发盘发"],
    long: ["Long Straight|长直发", "*Long Layers|长层次", "Ponytail|马尾", "*Beach Waves|沙滩波浪", "High Ponytail|高马尾", "*Curly Long Hair|长卷发", "Low Ponytail|低马尾", "French Braid|法式编发", "Fishtail Braid|鱼骨辫", "Dutch Braid|荷兰辫", "Waterfall Braid|瀑布辫", "Mermaid Waves|美人鱼波浪", "Box Braids|方格辫", "Side Braid|侧编发", "Two Braids / Pigtails|双辫", "Sleek Straight|柔顺直发", "V-Cut Layers|V 形层次", "Old Hollywood Waves|复古好莱坞波浪", "U-Cut Layers|U 形层次", "Cornrows|玉米辫", "Rapunzel Length|及腰超长发"],
  },
  male: {
    "very-short": ["*Buzz Cut|寸头", "Fade Cut|渐变短发", "*Crew Cut|平头", "Skin Fade|贴皮渐变", "*High and Tight|高铲短发", "Caesar Cut|凯撒头", "Flat Top|平顶头", "French Crop|法式短发", "Taper Cut|渐层短发", "Ivy League|常春藤头", "Butch Cut|圆寸", "Bald Fade|光头渐变"],
    short: ["*Undercut|铲边头", "*Quiff|飞机头", "*Pompadour|庞帕多背头", "Side Part|侧分", "Slick Back|油头背头", "Textured Crop|纹理短发", "Comb Over|侧梳", "Messy Textured|凌乱纹理", "Faux Hawk|假莫霍克", "Two Block|两段式", "Spiky Hair|刺猬头", "Angular Fringe|斜刘海", "Brush Up|上梳短发", "Hard Part|刻线侧分", "Modern Bowl Cut|现代锅盖头", "Edgar Cut|埃德加头", "Disconnected Undercut|断层铲边", "Burst Fade|弧形渐变"],
    medium: ["*Curtain Hair|中分", "*Man Bun|男士丸子头", "*Medium Flow|中长飘逸", "Top Knot|顶髻", "Shaggy Mid-Length|蓬松中长发", "Samurai Bun|武士髻"],
    long: ["*Long Flow|长发飘逸", "*Long Layers|长层次", "*Long Slick Back|长发背头"],
  },
};

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const STYLES: Style[] = (Object.keys(LIBRARY) as Gender[]).flatMap((gender) =>
  LENGTHS.flatMap((length) =>
    LIBRARY[gender][length].map((raw) => {
      const popular = raw.startsWith("*");
      const [en, zh] = (popular ? raw.slice(1) : raw).split("|") as [string, string];
      return { id: `${gender[0]}-${slug(en)}`, gender, length, name: { zh, en }, popular };
    }),
  ),
);

/** [English name, 中文名, swatch] */
const NATURAL: [string, string, string][] = [
  ["Jet black", "乌黑", "#0b0b0d"], ["Natural black", "自然黑", "#1d1917"], ["Dark brown", "深棕", "#3a261b"], ["Medium brown", "中棕", "#5a3b28"],
  ["Light brown", "浅棕", "#85603f"], ["Chestnut", "栗色", "#6b3a22"], ["Auburn", "赤褐", "#7a2f1d"], ["Golden brown", "金棕", "#95652f"],
  ["Dirty blonde", "暗金", "#a88a5c"], ["Dark blonde", "深金", "#9c7a45"], ["Medium blonde", "中金", "#c19e5f"], ["Light blonde", "浅金", "#dcc07f"],
  ["Platinum blonde", "铂金", "#ece2c6"], ["Strawberry blonde", "草莓金", "#d6945f"], ["Ginger/Red", "姜红", "#b4501f"], ["Gray", "灰色", "#8f9194"], ["White", "白色", "#eeeeec"],
];
const FASHION: [string, string, string][] = [
  ["Ash blonde", "亚麻灰金", "#bfb193"], ["Ash brown", "灰棕", "#6f6254"], ["Burgundy", "酒红", "#5e1428"], ["Mahogany", "桃花心木", "#4f1f1a"],
  ["Copper", "铜色", "#b5632c"], ["Rose gold", "玫瑰金", "#d49a8b"], ["Pastel pink", "粉彩粉", "#f1b6c8"], ["Lavender", "薰衣草紫", "#b6a2d8"],
  ["Silver", "银色", "#c3c7cc"], ["Blue black", "蓝黑", "#131c33"], ["Caramel", "焦糖", "#a96a34"], ["Honey", "蜂蜜", "#c98f3c"],
  ["Ombre", "渐变", "linear-gradient(180deg,#33221a 20%,#dcb878 90%)"],
];
const colors = (group: Color["group"], list: [string, string, string][]): Color[] => list.map(([en, zh, swatch]) => ({ id: slug(en), group, name: { zh, en }, swatch }));
export const COLORS: Color[] = [...colors("natural", NATURAL), ...colors("fashion", FASHION)];

export const style = (id: string) => STYLES.find((s) => s.id === id);
export const color = (id: string) => COLORS.find((c) => c.id === id);

/** One try-on as asked for; `colorId` null keeps the hair colour of the photo. */
export type Choice = { styleId: string; colorId: string | null; note: string; view: View };

export function cleanChoice(raw: Record<string, unknown>): Choice {
  const styleId = String(raw.styleId ?? "");
  if (!style(styleId)) throw badRequest("no_style", "no such hairstyle");
  const colorId = raw.colorId === null || raw.colorId === undefined || raw.colorId === "" ? null : String(raw.colorId);
  if (colorId !== null && !color(colorId)) throw badRequest("no_color", "no such hair colour");
  const view = raw.view ?? "origin";
  if (view !== "origin" && view !== "four") throw badRequest("bad_view", "view must be origin or four");
  const note = typeof raw.note === "string" ? raw.note.replace(/\s+/g, " ").trim() : "";
  if (note.length > MAX_NOTE) throw badRequest("note_length", `at most ${MAX_NOTE} characters`, { max: MAX_NOTE });
  return { styleId, colorId, note, view };
}

export function buildPrompt(c: Choice): string {
  const s = style(c.styleId)!;
  const col = c.colorId ? color(c.colorId)! : null;
  const parts = [
    "Edit img1, a photo of a person, and produce exactly one photorealistic image.",
    `Change the person's hairstyle to this ${s.gender === "female" ? "women's" : "men's"} hairstyle: ${s.name.en} (${s.length.replace("-", " ")} hair).`,
    col ? `Dye the hair ${col.name.en.toLowerCase()}, with natural roots, highlights and shadows.` : "Keep the hair colour of img1.",
    "Keep the person's identity, face shape, facial features, expression, skin tone, facial hair, glasses and clothing exactly as they are.",
    "The hairline must fit the head, and the hair must follow the light of the photo.",
  ];
  if (c.view === "four") {
    parts.push("Lay the result out as one square picture with a 2 by 2 grid of four equal 1:1 panels showing the same person with the new hairstyle: front, back, left side and right side. In every panel the head fills about two thirds of the frame, on the same plain light background.");
  } else {
    parts.push("Keep the same framing, aspect ratio, pose and background as img1. Where shorter hair uncovers something, fill it in so that it matches the scene. Change nothing but the hair.");
  }
  parts.push("Do not add any text, letters, captions, watermarks or logos.");
  if (c.note) parts.push(`The person also asks, about the hair: ${c.note}`);
  return parts.join(" ");
}
