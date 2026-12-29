// A pretend keyboard that answers the real protocol byte for byte. Used by the demo and by the tests.
import {
  decode, encode, RequestSchema, ResponseSchema,
  type Behavior, type Binding, type KeyAttrs, type Keymap, type ParamDesc,
  type PhysicalLayout, type Reply, type Request, type Response,
} from "./proto";
import { deframer, frame, UNLOCK_REQUIRED, type Transport } from "./rpc";

const hid = (name: string): ParamDesc => ({ name, hidUsage: { keyboardMax: 0xff, consumerMax: 0xfff } });
const layer: ParamDesc = { name: "Layer", layerId: {} };
const constant = (name: string, constant: number): ParamDesc => ({ name, constant });

const BEHAVIORS: Behavior[] = (
  [
    ["Key Press", [{ param1: [hid("Key")], param2: [] }]],
    ["Transparent", []],
    ["None", []],
    ["Mod-Tap", [{ param1: [hid("Hold")], param2: [hid("Tap")] }]],
    ["Layer-Tap", [{ param1: [layer], param2: [hid("Tap")] }]],
    ["Momentary Layer", [{ param1: [layer], param2: [] }]],
    ["Toggle Layer", [{ param1: [layer], param2: [] }]],
    ["Sticky Key", [{ param1: [hid("Key")], param2: [] }]],
    ["Bluetooth", [
      { param1: [constant("Next Profile", 1), constant("Previous Profile", 2), constant("Clear Selected Profile", 0), constant("Clear All Profiles", 4)], param2: [] },
      { param1: [constant("Select Profile", 3), constant("Disconnect Profile", 5)], param2: [{ name: "Profile", range: { min: 0, max: 4 } }] },
    ]],
    ["Output Selection", [{ param1: [constant("Toggle Outputs", 0), constant("USB Output", 1), constant("BLE Output", 2)], param2: [] }]],
    ["Caps Word", []],
    ["Bootloader", []],
    ["Reset", []],
    ["Studio Unlock", []],
  ] as [string, Behavior["metadata"]][]
).map(([displayName, metadata], i) => ({ id: i + 1, displayName, metadata }));

const [KP, TRANS, , MT, LT, MO, , SK, BT, OUT, CAPS, BOOT, , UNLOCK] = BEHAVIORS.map((b) => b.id);
const kb = (id: number) => (7 << 16) | id;
const cc = (id: number) => (12 << 16) | id;
const bind = (behaviorId: number, param1 = 0, param2 = 0): Binding => ({ behaviorId, param1, param2 });
const kp = (u: number) => bind(KP, u);
const type = (s: string) => [...s].map((c) => kp(kb(/[a-z]/.test(c) ? c.charCodeAt(0) - 93 : { ";": 0x33, ",": 0x36, ".": 0x37, "/": 0x38 }[c]!)));
const digits = (s: string) => [...s].map((c) => kp(kb(0x1e + ((+c + 9) % 10))));
const t = (n: number) => Array.from({ length: n }, () => bind(TRANS));
const thumbs = [bind(MO, 1), kp(kb(0x2c)), bind(MT, kb(0xe1), kb(0x2b)), kp(kb(0x28)), bind(LT, 2, kb(0x2a)), bind(SK, kb(0xe2))];

function home(row: Binding[]) {
  const mods = [0xe3, 0xe2, 0xe0, 0xe1];
  return row.map((b, i) => {
    const m = i < 4 ? mods[i] : i > 5 ? mods[9 - i] : 0;
    return m ? bind(MT, kb(m), b.param1) : b;
  });
}

const stockKeymap = (): Keymap => ({
  availableLayers: 3,
  maxLayerNameLength: 20,
  layers: [
    { id: 0, name: "Base", bindings: [...type("qwertyuiop"), ...home(type("asdfghjkl;")), ...type("zxcvbnm,./"), ...thumbs] },
    {
      id: 1,
      name: "Numbers",
      bindings: [
        ...digits("1234567890"),
        ...[0x29, 0x35, 0x2d, 0x2e, 0x31].map((c) => kp(kb(c))), ...[0x50, 0x51, 0x52, 0x4f, 0x34].map((c) => kp(kb(c))),
        ...[0x06, 0x19].map((c) => kp(((1 << 24) | kb(c)) >>> 0)), ...t(3), ...[0x4a, 0x4e, 0x4b, 0x4d, 0x4c].map((c) => kp(kb(c))),
        ...t(6),
      ],
    },
    {
      id: 2,
      name: "System",
      bindings: [
        ...[0, 1, 2, 3, 4].map((n) => bind(BT, 3, n)), bind(BT, 1), bind(BT, 2), bind(BT, 0), bind(OUT, 0), bind(BOOT),
        ...[0xb6, 0xcd, 0xb5, 0xea, 0xe9].map((c) => kp(cc(c))), bind(CAPS), ...t(3), bind(UNLOCK),
        ...[0x3a, 0x3b, 0x3c, 0x3d, 0x3e, 0x3f, 0x40, 0x41, 0x42, 0x43].map((c) => kp(kb(c))),
        ...t(6),
      ],
    },
  ],
});

const key = (x: number, y: number, r = 0, rx = 0, ry = 0): KeyAttrs => ({ width: 100, height: 100, x, y, r, rx, ry });
const stagger = [45, 15, 0, 12, 24];
function splitLayout(): PhysicalLayout {
  const keys: KeyAttrs[] = [];
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < 10; col++)
      keys.push(key(col * 100 + (col > 4 ? 250 : 0), row * 100 + stagger[col < 5 ? col : 9 - col]));
  keys.push(key(270, 335), key(375, 340, 1200, 375, 440), key(480, 362, 2400, 480, 462));
  keys.push(key(670, 362, -2400, 770, 462), key(775, 340, -1200, 875, 440), key(880, 335));
  return { name: "Split", keys };
}
function gridLayout(): PhysicalLayout {
  const keys: KeyAttrs[] = [];
  for (let i = 0; i < 30; i++) keys.push(key((i % 10) * 100, Math.floor(i / 10) * 100));
  for (let i = 0; i < 6; i++) keys.push(key(200 + i * 100, 300));
  return { name: "Compact grid", keys };
}

export interface DemoOptions {
  locked?: boolean;
  /** Milliseconds before each reply. */
  delay?: number;
}

export function demoTransport({ locked = false, delay = 4 }: DemoOptions = {}): Transport & { unlock(): void } {
  const layouts = [splitLayout(), gridLayout()];
  let saved = { keymap: stockKeymap(), layout: 0 };
  let live = structuredClone(saved);
  let unsaved = false;
  const removed = new Map<number, Keymap["layers"][number]>();
  let onData: (chunk: Uint8Array) => void = () => {};
  let onClose = () => {};

  const send = (r: Response) => {
    const bytes = frame(encode(ResponseSchema, r));
    // Split replies in awkward places, as a real serial port does.
    for (let i = 0; i < bytes.length; i += 61) onData(bytes.slice(i, i + 61));
  };
  const setUnsaved = (v: boolean) => {
    if (v === unsaved) return;
    unsaved = v;
    send({ notification: { keymap: { unsavedChangesStatusChanged: v } } });
  };

  function handle({ core, behaviors, keymap: k }: Request): Omit<Reply, "requestId"> {
    if (core?.getDeviceInfo) return { core: { getDeviceInfo: { name: "Demo 36", serialNumber: Uint8Array.of(0xab, 0xac, 0xad) } } };
    if (core?.getLockState) return { core: { getLockState: locked ? 0 : 1 } };
    if (locked) return { meta: { simpleError: UNLOCK_REQUIRED } };
    if (core?.resetSettings) {
      saved = { keymap: stockKeymap(), layout: 0 };
      live = structuredClone(saved);
      setUnsaved(false);
      return { core: { resetSettings: true } };
    }
    if (behaviors?.listAllBehaviors) return { behaviors: { listAllBehaviors: { behaviors: BEHAVIORS.map((b) => b.id) } } };
    if (behaviors?.getBehaviorDetails) {
      const { behaviorId } = behaviors.getBehaviorDetails;
      return { behaviors: { getBehaviorDetails: BEHAVIORS.find((b) => b.id === behaviorId) } };
    }
    if (!k) return { meta: { simpleError: 2 } };

    const map = live.keymap;
    if (k.getKeymap) return { keymap: { getKeymap: map } };
    if (k.getPhysicalLayouts) return { keymap: { getPhysicalLayouts: { activeLayoutIndex: live.layout, layouts } } };
    if (k.checkUnsavedChanges) return { keymap: { checkUnsavedChanges: unsaved } };
    if (k.saveChanges) {
      saved = structuredClone(live);
      setUnsaved(false);
      return { keymap: { saveChanges: { ok: true } } };
    }
    if (k.discardChanges) {
      live = structuredClone(saved);
      setUnsaved(false);
      return { keymap: { discardChanges: true } };
    }
    if (k.setLayerBinding) {
      const { layerId, keyPosition, binding } = k.setLayerBinding;
      const l = map.layers.find((l) => l.id === layerId);
      if (!l?.bindings[keyPosition]) return { keymap: { setLayerBinding: 1 } };
      if (!BEHAVIORS.some((b) => b.id === binding.behaviorId)) return { keymap: { setLayerBinding: 2 } };
      l.bindings[keyPosition] = binding;
      setUnsaved(true);
      return { keymap: { setLayerBinding: 0 } };
    }
    if (k.setActivePhysicalLayout !== undefined) {
      if (!layouts[k.setActivePhysicalLayout]) return { keymap: { setActivePhysicalLayout: { err: 2 } } };
      if (live.layout !== k.setActivePhysicalLayout) setUnsaved(true);
      live.layout = k.setActivePhysicalLayout;
      return { keymap: { setActivePhysicalLayout: { ok: map } } };
    }
    if (k.moveLayer) {
      const { startIndex, destIndex } = k.moveLayer;
      if (!map.layers[startIndex] || !map.layers[destIndex]) return { keymap: { moveLayer: { err: 3 } } };
      map.layers.splice(destIndex, 0, ...map.layers.splice(startIndex, 1));
      setUnsaved(true);
      return { keymap: { moveLayer: { ok: map } } };
    }
    if (k.addLayer) {
      if (!map.availableLayers) return { keymap: { addLayer: { err: 2 } } };
      let id = 0;
      while (map.layers.some((l) => l.id === id)) id++;
      const layer = { id, name: "", bindings: t(36) };
      map.layers.push(layer);
      map.availableLayers--;
      setUnsaved(true);
      return { keymap: { addLayer: { ok: { index: map.layers.length - 1, layer } } } };
    }
    if (k.removeLayer) {
      const [gone] = map.layers.splice(k.removeLayer.layerIndex, 1);
      if (!gone) return { keymap: { removeLayer: { err: 2 } } };
      removed.set(gone.id, gone);
      map.availableLayers++;
      setUnsaved(true);
      return { keymap: { removeLayer: { ok: {} } } };
    }
    if (k.restoreLayer) {
      const back = removed.get(k.restoreLayer.layerId);
      if (!back) return { keymap: { restoreLayer: { err: 2 } } };
      map.layers.splice(k.restoreLayer.atIndex, 0, back);
      map.availableLayers--;
      setUnsaved(true);
      return { keymap: { restoreLayer: { ok: back } } };
    }
    if (k.setLayerProps) {
      const l = map.layers.find((l) => l.id === k.setLayerProps!.layerId);
      if (!l) return { keymap: { setLayerProps: 2 } };
      l.name = k.setLayerProps.name;
      setUnsaved(true);
      return { keymap: { setLayerProps: 0 } };
    }
    return { meta: { simpleError: 2 } };
  }

  const push = deframer((data) => {
    const req = decode<Request>(RequestSchema, data);
    setTimeout(() => send({ requestResponse: { requestId: req.requestId, ...handle(req) } }), delay);
  });

  return {
    label: "demo",
    start(data, close) {
      onData = data;
      onClose = close;
    },
    write: async (data) => push(data),
    close: async () => onClose(),
    unlock() {
      locked = false;
      send({ notification: { core: { lockStateChanged: 1 } } });
    },
  };
}
