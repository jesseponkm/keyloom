import { batch, computed, signal } from "@preact/signals";
import type { Behavior, Binding, Keymap, KeymapRequest, Layer, PhysicalLayout, Reply } from "./proto";
import { Rpc, RpcError, UNLOCK_REQUIRED, type Transport } from "./rpc";

export const status = signal<"idle" | "connecting" | "ready">("idle");
export const deviceName = signal("");
export const locked = signal(true);
export const keymap = signal<Keymap | null>(null);
export const layouts = signal<PhysicalLayout[]>([]);
export const layoutIndex = signal(0);
export const behaviors = signal<Map<number, Behavior>>(new Map());
export const layerId = signal(0);
export const keyPos = signal<number | null>(null);
export const unsaved = signal(false);
export const message = signal<{ text: string; bad: boolean } | null>(null);

const NO_LAYERS: Layer[] = [];
export const layers = computed(() => keymap.value?.layers ?? NO_LAYERS);
export const layerIndex = computed(() => Math.max(0, layers.value.findIndex((l) => l.id === layerId.value)));
export const layer = computed<Layer | undefined>(() => layers.value[layerIndex.value]);

let rpc: Rpc | null = null;

let messageTimer: ReturnType<typeof setTimeout>;
export function say(text: string, bad = false) {
  message.value = { text, bad };
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => (message.value = null), bad ? 7000 : 2500);
}

export function fail(e: unknown) {
  if (e instanceof RpcError && e.condition === UNLOCK_REQUIRED) {
    locked.value = true;
    return;
  }
  console.error(e);
  say(e instanceof Error ? e.message : String(e), true);
}

/* ---------- connection ---------- */

export async function connect(open: () => Promise<Transport>) {
  if (status.value !== "idle") return;
  status.value = "connecting";
  let mine: Rpc | undefined;
  try {
    const transport = await open();
    mine = rpc = new Rpc(
      transport,
      (n) => {
        if (n.core?.lockStateChanged !== undefined) setLocked(n.core.lockStateChanged === 0);
        if (n.keymap?.unsavedChangesStatusChanged !== undefined) unsaved.value = n.keymap.unsavedChangesStatusChanged;
      },
      () => {
        if (rpc !== mine) return;
        const lost = status.value === "ready";
        clear();
        if (lost) say("Keyboard disconnected.");
      },
    );
    await mine.start();
    const info = (
      await mine.call({ core: { getDeviceInfo: true } }, 3000).catch((cause) => {
        throw new Error("That device didn't answer. Check that its firmware was built with ZMK Studio support.", { cause });
      })
    ).core?.getDeviceInfo;
    if (!info) throw new Error("That device didn't identify itself as a ZMK keyboard.");
    const state = (await mine.call({ core: { getLockState: true } })).core?.getLockState;
    deviceName.value = info.name || "Keyboard";
    try {
      localStorage.setItem("device:" + transport.label, deviceName.value);
    } catch {
      // Storage can be blocked; the name is only a convenience.
    }
    status.value = "ready";
    setLocked(state !== 1);
  } catch (e) {
    if (mine && rpc === mine) {
      rpc = null;
      mine.close().catch(() => {});
    }
    clear();
    // NotFoundError: the browser's device picker was dismissed.
    if (!(e instanceof DOMException && e.name === "NotFoundError")) fail(e);
  }
}

function clear() {
  rpc = null;
  loading = null;
  batch(() => {
    status.value = "idle";
    locked.value = true;
    keymap.value = null;
    layouts.value = [];
    behaviors.value = new Map();
    keyPos.value = null;
    unsaved.value = false;
    done.value = [];
    undone.value = [];
  });
}

export async function disconnect() {
  const r = rpc;
  clear();
  await r?.close().catch(fail);
}

function setLocked(v: boolean) {
  const was = locked.value;
  locked.value = v;
  if (!v && (was || !keymap.value)) load().catch(fail);
}

let loading: object | null = null;

/** Draws the board as soon as keys are known, then fills in behavior names as they arrive. */
async function load() {
  const r = rpc;
  if (!r) return;
  const run = (loading = {});
  const current = () => loading === run && rpc === r;

  const boards = (await r.call({ keymap: { getPhysicalLayouts: true } })).keymap?.getPhysicalLayouts;
  const map = (await r.call({ keymap: { getKeymap: true } })).keymap?.getKeymap;
  if (!current()) return;
  if (!boards || !map) throw new Error("The keyboard didn't send its keymap.");
  batch(() => {
    layouts.value = boards.layouts;
    layoutIndex.value = boards.activeLayoutIndex;
    keymap.value = map;
    if (!map.layers.some((l) => l.id === layerId.value)) layerId.value = map.layers[0]?.id ?? 0;
  });

  // Behaviors on this layer first, so what's on screen gets its labels soonest.
  const ids = (await r.call({ behaviors: { listAllBehaviors: true } })).behaviors?.listAllBehaviors?.behaviors ?? [];
  const visible = new Set(layer.value?.bindings.map((b) => b.behaviorId));
  ids.sort((a, b) => Number(visible.has(b)) - Number(visible.has(a)));
  for (const behaviorId of ids) {
    if (!current()) return;
    if (behaviors.value.has(behaviorId)) continue;
    const b = (await r.call({ behaviors: { getBehaviorDetails: { behaviorId } } })).behaviors?.getBehaviorDetails;
    if (b && current()) behaviors.value = new Map(behaviors.value).set(b.id, b);
  }
  const dirty = (await r.call({ keymap: { checkUnsavedChanges: true } })).keymap?.checkUnsavedChanges;
  if (current()) unsaved.value = !!dirty;
}

/* ---------- edits, undo and redo ---------- */

interface Edit {
  apply(): Promise<void>;
  revert(): Promise<void>;
}
const done = signal<Edit[]>([]);
const undone = signal<Edit[]>([]);
export const canUndo = computed(() => done.value.length > 0);
export const canRedo = computed(() => undone.value.length > 0);

let queue: Promise<void> = Promise.resolve();

/** Edits run strictly in order, and are dropped if the keyboard they were meant for has gone. */
function enqueue(job: () => Promise<void>): Promise<void> {
  const r = rpc;
  queue = queue.then(() => (r && r === rpc ? job() : undefined)).catch(fail);
  return queue;
}

const perform = (edit: Edit) =>
  enqueue(async () => {
    await edit.apply();
    done.value = [...done.value, edit];
    undone.value = [];
  });

export const undo = () =>
  enqueue(async () => {
    const edit = done.value.at(-1);
    if (!edit) return;
    await edit.revert();
    done.value = done.value.slice(0, -1);
    undone.value = [...undone.value, edit];
  });

export const redo = () =>
  enqueue(async () => {
    const edit = undone.value.at(-1);
    if (!edit) return;
    await edit.apply();
    undone.value = undone.value.slice(0, -1);
    done.value = [...done.value, edit];
  });

async function ask(req: KeymapRequest): Promise<NonNullable<Reply["keymap"]>> {
  if (!rpc) throw new Error("The keyboard is disconnected.");
  return (await rpc.call({ keymap: req })).keymap ?? {};
}

const patchLayer = (id: number, change: (l: Layer) => Layer) => {
  const map = keymap.value;
  if (map) keymap.value = { ...map, layers: map.layers.map((l) => (l.id === id ? change(l) : l)) };
};

const BINDING_ERRORS = ["", "that key doesn't exist", "it doesn't have that behavior", "those options aren't valid"];

/** Shows the change at once, and puts the old binding back if the keyboard refuses. */
async function putBinding(id: number, pos: number, binding: Binding): Promise<Binding> {
  const old = layers.value.find((l) => l.id === id)?.bindings[pos];
  if (!old) throw new Error("That key no longer exists.");
  const show = (b: Binding) => patchLayer(id, (l) => ({ ...l, bindings: l.bindings.with(pos, b) }));
  show(binding);
  try {
    const code = (await ask({ setLayerBinding: { layerId: id, keyPosition: pos, binding } })).setLayerBinding;
    if (code !== 0) throw new Error(`The keyboard refused the change: ${BINDING_ERRORS[code ?? 0] || "unknown reason"}.`);
  } catch (e) {
    show(old);
    throw e;
  }
  return old;
}

export function setBinding(binding: Binding) {
  const id = layer.value?.id;
  const pos = keyPos.value;
  if (id === undefined || pos === null) return;
  let old: Binding;
  return perform({
    apply: async () => void (old = await putBinding(id, pos, binding)),
    revert: async () => void (await putBinding(id, pos, old)),
  });
}

async function putLayout(index: number) {
  const map = (await ask({ setActivePhysicalLayout: index })).setActivePhysicalLayout?.ok;
  if (!map) throw new Error("The keyboard couldn't switch layout.");
  batch(() => {
    layoutIndex.value = index;
    keymap.value = map;
    keyPos.value = null;
  });
}

export function setLayout(index: number) {
  const old = layoutIndex.value;
  if (index === old) return;
  return perform({ apply: () => putLayout(index), revert: () => putLayout(old) });
}

async function putMove(startIndex: number, destIndex: number) {
  const map = (await ask({ moveLayer: { startIndex, destIndex } })).moveLayer?.ok;
  if (!map) throw new Error("The keyboard couldn't move that layer.");
  keymap.value = map;
}

export function moveLayer(from: number, to: number) {
  if (from === to || !layers.value[from] || !layers.value[to]) return;
  return perform({ apply: () => putMove(from, to), revert: () => putMove(to, from) });
}

function insert(at: number, l: Layer) {
  const map = keymap.value!;
  batch(() => {
    keymap.value = { ...map, availableLayers: map.availableLayers - 1, layers: map.layers.toSpliced(at, 0, l) };
    layerId.value = l.id;
  });
}

async function dropLayer(index: number) {
  if (!(await ask({ removeLayer: { layerIndex: index } })).removeLayer?.ok) throw new Error("The keyboard couldn't remove that layer.");
  const map = keymap.value!;
  const rest = map.layers.toSpliced(index, 1);
  batch(() => {
    if (map.layers[index].id === layerId.value) layerId.value = rest[Math.min(index, rest.length - 1)].id;
    keymap.value = { ...map, availableLayers: map.availableLayers + 1, layers: rest };
  });
}

export function addLayer() {
  let index: number;
  return perform({
    async apply() {
      const ok = (await ask({ addLayer: {} })).addLayer?.ok;
      if (!ok?.layer) throw new Error("The keyboard has no room for another layer.");
      insert((index = ok.index), ok.layer);
    },
    revert: () => dropLayer(index),
  });
}

export function removeLayer() {
  const index = layerIndex.value;
  const id = layer.value?.id;
  if (id === undefined || layers.value.length < 2) return;
  return perform({
    apply: () => dropLayer(index),
    async revert() {
      const back = (await ask({ restoreLayer: { layerId: id, atIndex: index } })).restoreLayer?.ok;
      if (!back) throw new Error("The keyboard couldn't bring that layer back.");
      insert(index, back);
    },
  });
}

async function putName(id: number, name: string) {
  if ((await ask({ setLayerProps: { layerId: id, name } })).setLayerProps !== 0) throw new Error("The keyboard couldn't rename that layer.");
  patchLayer(id, (l) => ({ ...l, name }));
}

export function renameLayer(id: number, name: string) {
  const old = layers.value.find((l) => l.id === id)?.name;
  if (old === undefined || old === name) return;
  return perform({ apply: () => putName(id, name), revert: () => putName(id, old) });
}

const SAVE_ERRORS: Record<number, string> = {
  2: "This keyboard's firmware can't store changes.",
  3: "The keyboard is out of storage space, so nothing was saved.",
};

export const save = () =>
  enqueue(async () => {
    const res = (await ask({ saveChanges: true })).saveChanges;
    if (!res?.ok) throw new Error(SAVE_ERRORS[res?.err ?? 0] ?? "The keyboard couldn't save your changes.");
    unsaved.value = false;
    say("Saved to keyboard.");
  });

const forget = () =>
  batch(() => {
    done.value = [];
    undone.value = [];
    keyPos.value = null;
    unsaved.value = false;
  });

export const discard = () =>
  enqueue(async () => {
    if (!(await ask({ discardChanges: true })).discardChanges) throw new Error("The keyboard couldn't discard your changes.");
    forget();
    await load();
  });

export const resetSettings = () =>
  enqueue(async () => {
    if (!(await rpc!.call({ core: { resetSettings: true } })).core?.resetSettings) throw new Error("The keyboard couldn't reset itself.");
    forget();
    await load();
    say("Original keymap restored.");
  });
