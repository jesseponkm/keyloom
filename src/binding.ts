import { idOf, modsOf, MODS, pageOf, shortName } from "./hid";
import type { Behavior, Binding, Layer, ParamDesc } from "./proto";

export function matches(d: ParamDesc, value: number, layers: Layer[]): boolean {
  if (d.constant !== undefined) return d.constant === value;
  if (d.range) {
    const v = d.range.min < 0 ? value | 0 : value;
    return v >= d.range.min && v <= d.range.max;
  }
  if (d.hidUsage) return pageOf(value) !== 0 && idOf(value) !== 0;
  if (d.layerId) return layers.some((l) => l.id === value);
  return value === 0; // nil
}

const accepts = (descs: ParamDesc[], value: number, layers: Layer[]) =>
  descs.length === 0 ? value === 0 : descs.some((d) => matches(d, value, layers));

/** The descriptors for param2 depend on which set param1 falls in. */
export const setFor = (b: Behavior, param1: number, layers: Layer[]) =>
  b.metadata.find((s) => accepts(s.param1, param1, layers));

export function isValid(b: Behavior, binding: Binding, layers: Layer[]): boolean {
  if (b.metadata.length === 0) return binding.param1 === 0 && binding.param2 === 0;
  return b.metadata.some((s) => accepts(s.param1, binding.param1, layers) && accepts(s.param2, binding.param2, layers));
}

/** Descriptors the user can actually choose between. */
export const choices = (descs: ParamDesc[]) => descs.filter((d) => !d.nil);

export const layerName = (layers: Layer[], id: number) => {
  const i = layers.findIndex((l) => l.id === id);
  return i < 0 ? "?" : layers[i].name || `Layer ${i}`;
};

function text(descs: ParamDesc[], value: number, layers: Layer[]): { text: string; hid: boolean } {
  const d = descs.find((d) => matches(d, value, layers));
  if (!d || d.nil) return { text: "", hid: false };
  if (d.hidUsage) {
    const mods = MODS.filter(([bit]) => modsOf(value) & bit).map(([, name]) => name);
    return { text: [...mods, shortName(value)].join("+"), hid: true };
  }
  if (d.layerId) return { text: layerName(layers, value), hid: false };
  if (d.constant !== undefined) return { text: d.name, hid: false };
  return { text: String(d.range!.min < 0 ? value | 0 : value), hid: false };
}

export type Kind = "key" | "layer" | "hold" | "system" | "blank" | "loading";
export interface Legend {
  kind: Kind;
  /** Behavior name, shown small at the top. Empty for plain key presses. */
  top: string;
  main: string;
  /** Second parameter: the hold action, profile number and so on. */
  sub: string;
}

export function legend(binding: Binding | undefined, behaviors: Map<number, Behavior>, layers: Layer[]): Legend {
  const b = binding && behaviors.get(binding.behaviorId);
  if (!b) return { kind: "loading", top: "", main: "", sub: "" };
  const name = b.displayName;
  if (name === "None") return { kind: "blank", top: "", main: "✕", sub: "" };
  if (name === "Transparent") return { kind: "blank", top: "", main: "▽", sub: "" };

  const set = setFor(b, binding.param1, layers);
  const one = text(set?.param1 ?? [], binding.param1, layers);
  const two = text(set?.param2 ?? [], binding.param2, layers);
  const usesLayer = b.metadata.some((s) => s.param1.some((d) => d.layerId));

  if (two.hid) return { kind: usesLayer ? "layer" : "hold", top: "", main: two.text, sub: one.text };
  const kind: Kind = usesLayer ? "layer" : one.hid ? "key" : "system";
  if (!one.text) return { kind, top: "", main: name, sub: "" };
  return { kind, top: name === "Key Press" ? "" : name, main: one.text, sub: two.text };
}
