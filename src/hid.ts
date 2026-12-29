import { CONSUMER, KEYBOARD } from "./hid-names";

export interface Usage {
  /** (page << 16) | id */
  code: number;
  name: string;
  short: string;
}

export const MODS = [
  [0x01, "Ctrl", "Left Ctrl"],
  [0x02, "Shift", "Left Shift"],
  [0x04, "Alt", "Left Alt"],
  [0x08, "GUI", "Left GUI"],
  [0x10, "R Ctrl", "Right Ctrl"],
  [0x20, "R Shift", "Right Shift"],
  [0x40, "R Alt", "Right Alt"],
  [0x80, "R GUI", "Right GUI"],
] as const;

export const KEYBOARD_PAGE = 7;
export const CONSUMER_PAGE = 12;

export const modsOf = (usage: number) => usage >>> 24;
export const baseOf = (usage: number) => usage & 0xffffff;
export const pageOf = (usage: number) => (usage >>> 16) & 0xff;
export const idOf = (usage: number) => usage & 0xffff;
export const withMods = (usage: number, mods: number) => ((mods << 24) | baseOf(usage)) >>> 0;

// Legends for US keycaps, where the official usage name is too long or unclear.
const SHORT: Record<number, string> = {};
const legends = (page: number, start: number, list: string) =>
  list.split(" ").forEach((s, i) => (SHORT[(page << 16) | (start + i)] = s));
legends(7, 0x1e, "1 2 3 4 5 6 7 8 9 0 Enter Esc Bksp Tab Space - = [ ] \\ NUHS ; ' ` , . / Caps");
legends(7, 0x46, "PrtSc ScrLk Pause Ins Home PgUp Del End PgDn → ← ↓ ↑ NumLk / * - + Enter 1 2 3 4 5 6 7 8 9 0 . NUBS App");
legends(7, 0xe0, "Ctrl Shift Alt GUI Ctrl Shift AltGr GUI");
for (const [id, s] of [
  [0x6f, "Bright +"], [0x70, "Bright −"], [0xb0, "Play"], [0xb1, "Pause"], [0xb5, "Next"], [0xb6, "Prev"],
  [0xb7, "Stop"], [0xb8, "Eject"], [0xcd, "Play/ Pause"], [0xe2, "Mute"], [0xe9, "Vol +"], [0xea, "Vol −"],
] as const) SHORT[(12 << 16) | id] = s;

const unpack = (page: number, packed: string): Usage[] =>
  packed.split("|").map((entry) => {
    const cut = entry.indexOf(":");
    const code = (page << 16) | parseInt(entry.slice(0, cut), 36);
    const mod = page === KEYBOARD_PAGE ? MODS[(code & 0xffff) - 0xe0] : undefined;
    const name = mod?.[2] ?? entry.slice(cut + 1);
    return { code, name, short: SHORT[code] ?? name };
  });

const keyboard = unpack(7, KEYBOARD);
const consumer = unpack(12, CONSUMER);
const byCode = new Map([...keyboard, ...consumer].map((u) => [u.code, u]));

export const usageOf = (usage: number) => byCode.get(baseOf(usage));

export function shortName(usage: number): string {
  const base = baseOf(usage);
  return byCode.get(base)?.short ?? (base ? `0x${base.toString(16)}` : "");
}

const range = (from: number, to: number) => (u: Usage) => idOf(u.code) >= from && idOf(u.code) <= to;
const pick = (ids: number[]) => (u: Usage) => ids.includes(idOf(u.code));

const common = [0xcd, 0xb5, 0xb6, 0xb7, 0xe2, 0xe9, 0xea, 0x6f, 0x70];
export const GROUPS: { name: string; usages: Usage[] }[] = [
  { name: "Typing", usages: [...keyboard.filter(range(0x04, 0x39)), ...keyboard.filter(range(0xe0, 0xe7))] },
  {
    name: "Function and navigation",
    usages: [...keyboard.filter(range(0x3a, 0x52)), ...keyboard.filter(range(0x65, 0x65)), ...keyboard.filter(range(0x68, 0x73))],
  },
  {
    name: "Number pad",
    usages: [...keyboard.filter(range(0x53, 0x63)), ...keyboard.filter(range(0x67, 0x67)), ...keyboard.filter(range(0x85, 0x86)), ...keyboard.filter(range(0xb0, 0xdf))],
  },
  { name: "Media", usages: consumer.filter(pick(common)) },
  {
    name: "Language and system",
    usages: [...keyboard.filter(pick([0x64, 0x66])), ...keyboard.filter(range(0x74, 0x84)), ...keyboard.filter(range(0x87, 0xaf))],
  },
  { name: "All consumer controls", usages: consumer },
];

/** Keyboards report how far into each page they accept; 0 means no limit. Modifiers are always accepted. */
export function allowed(u: Usage, limits: { keyboardMax: number; consumerMax: number }) {
  const id = idOf(u.code);
  if (pageOf(u.code) === KEYBOARD_PAGE) return id <= (limits.keyboardMax || Infinity) || (id >= 0xe0 && id <= 0xe7);
  return id <= (limits.consumerMax || Infinity);
}

export function search(query: string): Usage[] {
  const q = query.trim().toLowerCase();
  const rank = (u: Usage) => {
    const short = u.short.toLowerCase();
    const name = u.name.toLowerCase();
    if (short === q || name === q) return 0;
    if (short.startsWith(q) || name.startsWith(q)) return 1;
    return name.includes(q) || short.includes(q) ? 2 : 3;
  };
  return [...byCode.values()]
    .map((u) => [rank(u), u] as const)
    .filter(([r]) => r < 3)
    .sort((a, b) => a[0] - b[0])
    .map(([, u]) => u);
}

// KeyboardEvent.code -> usage id, for "press a key" capture.
const CODES: Record<string, number> = {};
[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].forEach((c, i) => (CODES["Key" + c] = 4 + i));
[..."1234567890"].forEach((c, i) => (CODES["Digit" + c] = 0x1e + i));
[..."1234567890"].forEach((c, i) => (CODES["Numpad" + c] = 0x59 + i));
for (let i = 1; i <= 24; i++) CODES["F" + i] = i <= 12 ? 0x39 + i : 0x68 + i - 13;
const codes = (start: number, list: string) => list.split(" ").forEach((c, i) => (CODES[c] = start + i));
codes(0x28, "Enter Escape Backspace Tab Space Minus Equal BracketLeft BracketRight Backslash IntlHash Semicolon Quote Backquote Comma Period Slash CapsLock");
codes(0x46, "PrintScreen ScrollLock Pause Insert Home PageUp Delete End PageDown ArrowRight ArrowLeft ArrowDown ArrowUp NumLock NumpadDivide NumpadMultiply NumpadSubtract NumpadAdd NumpadEnter");
codes(0x63, "NumpadDecimal IntlBackslash ContextMenu");
codes(0xe0, "ControlLeft ShiftLeft AltLeft MetaLeft ControlRight ShiftRight AltRight MetaRight");

export const usageFromCode = (code: string) => (CODES[code] ? (KEYBOARD_PAGE << 16) | CODES[code] : undefined);
