// Minimal protobuf codec plus the ZMK Studio RPC schema
// (field numbers follow github.com/zmkfirmware/zmk-studio-messages).

type Scalar = "uint" | "int" | "sint" | "bool" | "string" | "bytes";
/** "opt" = oneof member (absent when not sent), "rep" = repeated. */
type Field = [num: number, name: string, type: Scalar | Schema, mode?: "opt" | "rep"];
export type Schema = Field[];

const utf8 = new TextEncoder();
const utf8d = new TextDecoder();

function varint(out: number[], n: number) {
  if (n < 0) {
    // Negative int32 is sign-extended to 64 bits on the wire.
    let v = BigInt.asUintN(64, BigInt(n));
    while (v > 127n) {
      out.push(Number(v & 127n) | 128);
      v >>= 7n;
    }
    out.push(Number(v));
    return;
  }
  while (n > 127) {
    out.push((n % 128) | 128);
    n = Math.floor(n / 128);
  }
  out.push(n);
}

function write(schema: Schema, msg: any, out: number[]) {
  for (const [num, name, type, mode] of schema) {
    const v = msg[name];
    if (v === undefined || v === null) continue;
    for (const item of mode === "rep" ? v : [v]) {
      if (typeof type === "object" || type === "string" || type === "bytes") {
        let body: ArrayLike<number> & Iterable<number>;
        if (type === "string") body = utf8.encode(item);
        else if (type === "bytes") body = item;
        else write(type, item, (body = []) as number[]);
        varint(out, num * 8 + 2);
        varint(out, body.length);
        for (const b of body) out.push(b);
      } else {
        varint(out, num * 8);
        if (type === "uint") varint(out, item >>> 0);
        else if (type === "sint") varint(out, ((item << 1) ^ (item >> 31)) >>> 0);
        else varint(out, Number(item));
      }
    }
  }
}

export function encode<T>(schema: Schema, msg: T): Uint8Array {
  const out: number[] = [];
  write(schema, msg, out);
  return Uint8Array.from(out);
}

function initial(type: Scalar | Schema) {
  if (typeof type === "object") return undefined;
  if (type === "string") return "";
  if (type === "bool") return false;
  if (type === "bytes") return new Uint8Array();
  return 0;
}

export function decode<T>(schema: Schema, buf: Uint8Array): T {
  const msg: any = {};
  for (const [, name, type, mode] of schema) {
    if (mode === "rep") msg[name] = [];
    else if (mode !== "opt") msg[name] = initial(type);
  }

  let pos = 0;
  /** Reads a varint, keeping the low 32 bits. */
  const read = () => {
    let value = 0;
    for (let shift = 0; ; shift += 7) {
      if (pos >= buf.length) throw new Error("Truncated message");
      const b = buf[pos++];
      if (shift < 32) value |= (b & 127) << shift;
      if (b < 128) return value >>> 0;
    }
  };
  const scalar = (type: Scalar) => {
    const v = read();
    if (type === "bool") return v !== 0;
    if (type === "int") return v | 0;
    if (type === "sint") return (v >>> 1) ^ -(v & 1);
    return v;
  };

  while (pos < buf.length) {
    const tag = read();
    const wire = tag & 7;
    const field = schema.find((f) => f[0] === tag >>> 3);
    if (wire === 0) {
      if (!field) {
        read();
        continue;
      }
      const v = scalar(field[2] as Scalar);
      if (field[3] === "rep") msg[field[1]].push(v);
      else msg[field[1]] = v;
    } else if (wire === 2) {
      const len = read();
      const end = pos + len;
      if (end > buf.length) throw new Error("Truncated message");
      const body = buf.subarray(pos, end);
      if (field) {
        const [, name, type, mode] = field;
        if (typeof type === "object") {
          const sub = decode(type, body);
          if (mode === "rep") msg[name].push(sub);
          else msg[name] = sub;
        } else if (type === "string") msg[name] = utf8d.decode(body);
        else if (type === "bytes") msg[name] = body.slice();
        else while (pos < end) msg[name].push(scalar(type)); // packed repeated
      }
      pos = end;
    } else if (wire === 5) pos += 4;
    else if (wire === 1) pos += 8;
    else throw new Error("Bad wire type");
  }
  return msg;
}

/* ---------- message types ---------- */

export interface Binding {
  behaviorId: number;
  param1: number;
  param2: number;
}
export interface Layer {
  id: number;
  name: string;
  bindings: Binding[];
}
export interface Keymap {
  layers: Layer[];
  availableLayers: number;
  maxLayerNameLength: number;
}
export interface KeyAttrs {
  width: number;
  height: number;
  x: number;
  y: number;
  r: number;
  rx: number;
  ry: number;
}
export interface PhysicalLayout {
  name: string;
  keys: KeyAttrs[];
}
export interface PhysicalLayouts {
  activeLayoutIndex: number;
  layouts: PhysicalLayout[];
}
export interface ParamDesc {
  name: string;
  nil?: object;
  constant?: number;
  range?: { min: number; max: number };
  hidUsage?: { keyboardMax: number; consumerMax: number };
  layerId?: object;
}
export interface ParamSet {
  param1: ParamDesc[];
  param2: ParamDesc[];
}
export interface Behavior {
  id: number;
  displayName: string;
  metadata: ParamSet[];
}
type Result<T> = { ok?: T; err?: number };

export interface CoreRequest {
  getDeviceInfo?: boolean;
  getLockState?: boolean;
  lock?: boolean;
  resetSettings?: boolean;
}
export interface BehaviorsRequest {
  listAllBehaviors?: boolean;
  getBehaviorDetails?: { behaviorId: number };
}
export interface KeymapRequest {
  getKeymap?: boolean;
  setLayerBinding?: { layerId: number; keyPosition: number; binding: Binding };
  checkUnsavedChanges?: boolean;
  saveChanges?: boolean;
  discardChanges?: boolean;
  getPhysicalLayouts?: boolean;
  setActivePhysicalLayout?: number;
  moveLayer?: { startIndex: number; destIndex: number };
  addLayer?: object;
  removeLayer?: { layerIndex: number };
  restoreLayer?: { layerId: number; atIndex: number };
  setLayerProps?: { layerId: number; name: string };
}
export interface Request {
  requestId: number;
  core?: CoreRequest;
  behaviors?: BehaviorsRequest;
  keymap?: KeymapRequest;
}
export interface Reply {
  requestId: number;
  meta?: { noResponse?: boolean; simpleError?: number };
  core?: {
    getDeviceInfo?: { name: string; serialNumber: Uint8Array };
    getLockState?: number;
    resetSettings?: boolean;
  };
  behaviors?: { listAllBehaviors?: { behaviors: number[] }; getBehaviorDetails?: Behavior };
  keymap?: {
    getKeymap?: Keymap;
    setLayerBinding?: number;
    checkUnsavedChanges?: boolean;
    saveChanges?: Result<boolean>;
    discardChanges?: boolean;
    getPhysicalLayouts?: PhysicalLayouts;
    setActivePhysicalLayout?: Result<Keymap>;
    moveLayer?: Result<Keymap>;
    addLayer?: Result<{ index: number; layer: Layer }>;
    removeLayer?: Result<object>;
    restoreLayer?: Result<Layer>;
    setLayerProps?: number;
  };
}
export interface Notification {
  core?: { lockStateChanged?: number };
  keymap?: { unsavedChangesStatusChanged?: boolean };
}
export interface Response {
  requestResponse?: Reply;
  notification?: Notification;
}

/* ---------- schema ---------- */

const binding: Schema = [[1, "behaviorId", "sint"], [2, "param1", "uint"], [3, "param2", "uint"]];
const layer: Schema = [[1, "id", "uint"], [2, "name", "string"], [3, "bindings", binding, "rep"]];
const keymap: Schema = [
  [1, "layers", layer, "rep"],
  [2, "availableLayers", "uint"],
  [3, "maxLayerNameLength", "uint"],
];
const keyAttrs: Schema = [
  [1, "width", "sint"], [2, "height", "sint"], [3, "x", "sint"], [4, "y", "sint"],
  [5, "r", "sint"], [6, "rx", "sint"], [7, "ry", "sint"],
];
const layouts: Schema = [
  [1, "activeLayoutIndex", "uint"],
  [2, "layouts", [[1, "name", "string"], [2, "keys", keyAttrs, "rep"]], "rep"],
];
const paramDesc: Schema = [
  [1, "name", "string"],
  [2, "nil", [], "opt"],
  [3, "constant", "uint", "opt"],
  [4, "range", [[1, "min", "int"], [2, "max", "int"]], "opt"],
  [5, "hidUsage", [[1, "keyboardMax", "uint"], [2, "consumerMax", "uint"]], "opt"],
  [6, "layerId", [], "opt"],
];
const behavior: Schema = [
  [1, "id", "uint"],
  [2, "displayName", "string"],
  [3, "metadata", [[1, "param1", paramDesc, "rep"], [2, "param2", paramDesc, "rep"]], "rep"],
];
const result = (ok: Scalar | Schema): Schema => [[1, "ok", ok, "opt"], [2, "err", "uint", "opt"]];

export const RequestSchema: Schema = [
  [1, "requestId", "uint"],
  [3, "core", [
    [1, "getDeviceInfo", "bool", "opt"],
    [2, "getLockState", "bool", "opt"],
    [3, "lock", "bool", "opt"],
    [4, "resetSettings", "bool", "opt"],
  ], "opt"],
  [4, "behaviors", [
    [1, "listAllBehaviors", "bool", "opt"],
    [2, "getBehaviorDetails", [[1, "behaviorId", "uint"]], "opt"],
  ], "opt"],
  [5, "keymap", [
    [1, "getKeymap", "bool", "opt"],
    [2, "setLayerBinding", [[1, "layerId", "uint"], [2, "keyPosition", "int"], [3, "binding", binding]], "opt"],
    [3, "checkUnsavedChanges", "bool", "opt"],
    [4, "saveChanges", "bool", "opt"],
    [5, "discardChanges", "bool", "opt"],
    [6, "getPhysicalLayouts", "bool", "opt"],
    [7, "setActivePhysicalLayout", "uint", "opt"],
    [8, "moveLayer", [[1, "startIndex", "uint"], [2, "destIndex", "uint"]], "opt"],
    [9, "addLayer", [], "opt"],
    [10, "removeLayer", [[1, "layerIndex", "uint"]], "opt"],
    [11, "restoreLayer", [[1, "layerId", "uint"], [2, "atIndex", "uint"]], "opt"],
    [12, "setLayerProps", [[1, "layerId", "uint"], [2, "name", "string"]], "opt"],
  ], "opt"],
];

export const ResponseSchema: Schema = [
  [1, "requestResponse", [
    [1, "requestId", "uint"],
    [2, "meta", [[1, "noResponse", "bool", "opt"], [2, "simpleError", "uint", "opt"]], "opt"],
    [3, "core", [
      [1, "getDeviceInfo", [[1, "name", "string"], [2, "serialNumber", "bytes"]], "opt"],
      [2, "getLockState", "uint", "opt"],
      [4, "resetSettings", "bool", "opt"],
    ], "opt"],
    [4, "behaviors", [
      [1, "listAllBehaviors", [[1, "behaviors", "uint", "rep"]], "opt"],
      [2, "getBehaviorDetails", behavior, "opt"],
    ], "opt"],
    [5, "keymap", [
      [1, "getKeymap", keymap, "opt"],
      [2, "setLayerBinding", "uint", "opt"],
      [3, "checkUnsavedChanges", "bool", "opt"],
      [4, "saveChanges", result("bool"), "opt"],
      [5, "discardChanges", "bool", "opt"],
      [6, "getPhysicalLayouts", layouts, "opt"],
      [7, "setActivePhysicalLayout", result(keymap), "opt"],
      [8, "moveLayer", result(keymap), "opt"],
      [9, "addLayer", result([[1, "index", "uint"], [2, "layer", layer]]), "opt"],
      [10, "removeLayer", result([]), "opt"],
      [11, "restoreLayer", result(layer), "opt"],
      [12, "setLayerProps", "uint", "opt"],
    ], "opt"],
  ], "opt"],
  [2, "notification", [
    [2, "core", [[1, "lockStateChanged", "uint", "opt"]], "opt"],
    [5, "keymap", [[1, "unsavedChangesStatusChanged", "bool", "opt"]], "opt"],
  ], "opt"],
];
