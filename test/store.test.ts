// Drives the whole store against the pretend keyboard, through real encoded frames.
import { beforeEach, expect, test, vi } from "vitest";
import { isValid, legend } from "../src/binding";
import { demoTransport, type DemoOptions } from "../src/demo";
import { withMods } from "../src/hid";
import * as s from "../src/store";

vi.spyOn(console, "error").mockImplementation(() => {});
const until = (ok: () => boolean) => vi.waitFor(() => expect(ok()).toBe(true));
const names = () => s.layers.value.map((l) => l.name);
const A = 0x70004;
const B = 0x70005;
const press = (param1: number) => ({ behaviorId: 1, param1, param2: 0 });

async function open(options: DemoOptions = {}) {
  const t = demoTransport({ delay: 0, ...options });
  await s.connect(async () => t);
  return t;
}
const ready = () => until(() => s.behaviors.value.size === 14);

beforeEach(async () => {
  await s.disconnect();
  s.message.value = null;
});

test("loads the board, layers and behaviors", async () => {
  await open();
  await ready();
  expect(s.deviceName.value).toBe("Demo 36");
  expect(names()).toEqual(["Base", "Numbers", "System"]);
  expect(s.layer.value!.bindings).toHaveLength(36);
});

test("waits for unlock, then loads", async () => {
  const t = await open({ locked: true });
  expect(s.locked.value).toBe(true);
  expect(s.keymap.value).toBeNull();
  t.unlock();
  await ready();
  expect(s.locked.value).toBe(false);
});

test("edits a key, then undoes, redoes and discards", async () => {
  await open();
  await ready();
  s.keyPos.value = 0;
  const original = s.layer.value!.bindings[0];
  await Promise.all([s.setBinding(press(A)), s.setBinding(press(B))]);
  expect(s.layer.value!.bindings[0]).toEqual(press(B));
  expect(s.unsaved.value).toBe(true);
  await s.undo();
  expect(s.layer.value!.bindings[0]).toEqual(press(A));
  await s.undo();
  expect(s.layer.value!.bindings[0]).toEqual(original);
  expect(s.canUndo.value).toBe(false);
  await s.redo();
  await s.redo();
  expect(s.layer.value!.bindings[0]).toEqual(press(B));
  await s.discard();
  expect(s.layer.value!.bindings[0]).toEqual(original);
  expect([s.unsaved.value, s.canUndo.value, s.canRedo.value]).toEqual([false, false, false]);
});

test("saved edits survive a discard", async () => {
  await open();
  await ready();
  s.keyPos.value = 5;
  await s.setBinding(press(A));
  await s.save();
  expect(s.unsaved.value).toBe(false);
  await s.setBinding(press(B));
  await s.discard();
  expect(s.layer.value!.bindings[5]).toEqual(press(A));
});

test("a refused edit is rolled back and can't be undone", async () => {
  await open();
  await ready();
  s.keyPos.value = 0;
  const before = s.layer.value!.bindings[0];
  await s.setBinding({ behaviorId: 999, param1: 0, param2: 0 });
  expect(s.layer.value!.bindings[0]).toEqual(before);
  expect(s.canUndo.value).toBe(false);
  expect(s.message.value?.bad).toBe(true);
});

test("adds, renames, moves and removes layers, all undoable", async () => {
  await open();
  await ready();
  await s.addLayer();
  expect(s.layerIndex.value).toBe(3);
  await s.renameLayer(s.layerId.value, "Games");
  await s.moveLayer(3, 0);
  expect(names()).toEqual(["Games", "Base", "Numbers", "System"]);
  expect(s.layer.value!.name).toBe("Games");
  await s.removeLayer();
  expect(names()).toEqual(["Base", "Numbers", "System"]);
  await s.undo();
  expect(names()).toEqual(["Games", "Base", "Numbers", "System"]);
  await s.undo();
  await s.undo();
  await s.undo();
  expect(names()).toEqual(["Base", "Numbers", "System"]);
  expect(s.keymap.value!.availableLayers).toBe(3);
});

test("switches physical layout and back", async () => {
  await open();
  await ready();
  await s.setLayout(1);
  expect(s.layoutIndex.value).toBe(1);
  await s.undo();
  expect(s.layoutIndex.value).toBe(0);
});

test("restores the original keymap", async () => {
  await open();
  await ready();
  s.keyPos.value = 0;
  const original = s.layer.value!.bindings[0];
  await s.setBinding(press(A));
  await s.save();
  await s.resetSettings();
  expect(s.layer.value!.bindings[0]).toEqual(original);
});

test("a device that never answers gives an error and returns to the start", async () => {
  await s.connect(async () => ({ label: "x", start() {}, write: async () => {}, close: async () => {} }));
  expect(s.status.value).toBe("idle");
  expect(s.message.value?.bad).toBe(true);
});

test("unplugging returns to the start", async () => {
  const t = await open();
  await ready();
  await t.close();
  expect(s.status.value).toBe("idle");
  expect(s.message.value?.text).toMatch(/disconnected/);
});

test("legends and validation", async () => {
  await open();
  await ready();
  const read = (behaviorId: number, param1 = 0, param2 = 0) => legend({ behaviorId, param1, param2 }, s.behaviors.value, s.layers.value);
  expect(read(1, withMods(A, 0x82))).toMatchObject({ kind: "key", main: "Shift+R GUI+A" });
  expect(read(4, 0x700e1, B)).toMatchObject({ kind: "hold", main: "B", sub: "Shift" });
  expect(read(5, 1, B)).toMatchObject({ kind: "layer", main: "B", sub: "Numbers" });
  expect(read(9, 3, 2)).toMatchObject({ kind: "system", top: "Bluetooth", main: "Select Profile", sub: "2" });
  const ok = (behaviorId: number, param1 = 0, param2 = 0) => isValid(s.behaviors.value.get(behaviorId)!, { behaviorId, param1, param2 }, s.layers.value);
  expect([ok(1), ok(1, A), ok(4, A), ok(4, A, B), ok(6, 2), ok(6, 9), ok(9, 3, 4), ok(9, 3, 5), ok(9, 1, 1), ok(2)]).toEqual(
    [false, true, false, true, true, false, true, false, false, true]);
});
