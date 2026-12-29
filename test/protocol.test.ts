// Checks our codec against the official client library, in both directions.
import { Request as OfficialRequest, Response as OfficialResponse } from "@zmkfirmware/zmk-studio-ts-client/studio";
import { get_decoder, get_encoder } from "@zmkfirmware/zmk-studio-ts-client/framing";
import { expect, test } from "vitest";
import { decode, encode, RequestSchema, ResponseSchema, type Request, type Response } from "../src/proto";
import { deframer, frame } from "../src/rpc";

const requests: Request[] = [
  { requestId: 0, core: { getDeviceInfo: true } },
  { requestId: 300, core: { resetSettings: true } },
  { requestId: 1, behaviors: { getBehaviorDetails: { behaviorId: 70000 } } },
  { requestId: 2, keymap: { setLayerBinding: { layerId: 3, keyPosition: 41, binding: { behaviorId: -5, param1: 0x80070004, param2: 0xffffffff } } } },
  { requestId: 3, keymap: { setActivePhysicalLayout: 0 } },
  { requestId: 4, keymap: { addLayer: {} } },
  { requestId: 5, keymap: { moveLayer: { startIndex: 0, destIndex: 2 } } },
  { requestId: 6, keymap: { setLayerProps: { layerId: 1, name: "Điều hướng" } } },
  { requestId: 7, keymap: { restoreLayer: { layerId: 1, atIndex: 0 } } },
];

test.each(requests)("official library reads our request %#", (req) => {
  const theirs = OfficialRequest.decode(encode(RequestSchema, req));
  expect(theirs).toEqual(OfficialRequest.fromPartial(req as any));
});

const responses: Response[] = [
  { notification: { core: { lockStateChanged: 0 } } },
  { notification: { keymap: { unsavedChangesStatusChanged: false } } },
  { requestResponse: { requestId: 0, meta: { simpleError: 0 } } },
  { requestResponse: { requestId: 9, core: { getDeviceInfo: { name: "Bàn phím", serialNumber: Uint8Array.of(0, 171, 255) } } } },
  { requestResponse: { requestId: 9, behaviors: { listAllBehaviors: { behaviors: [1, 0, 65535] } } } },
  { requestResponse: { requestId: 9, behaviors: { getBehaviorDetails: { id: 4, displayName: "X", metadata: [{ param1: [{ name: "a", constant: 0 }, { name: "b", range: { min: -3, max: 9 } }, { name: "c", nil: {} }], param2: [{ name: "d", hidUsage: { keyboardMax: 255, consumerMax: 4095 } }, { name: "e", layerId: {} }] }] } } } },
  { requestResponse: { requestId: 9, keymap: { setLayerBinding: 0 } } },
  { requestResponse: { requestId: 9, keymap: { setActivePhysicalLayout: { ok: { availableLayers: 1, maxLayerNameLength: 20, layers: [{ id: 0, name: "", bindings: [{ behaviorId: -1, param1: 0, param2: 4000000000 }] }] } } } } },
  { requestResponse: { requestId: 9, keymap: { getPhysicalLayouts: { activeLayoutIndex: 0, layouts: [{ name: "L", keys: [{ width: 100, height: 100, x: -50, y: 0, r: -1500, rx: 0, ry: 300 }] }] } } } },
  { requestResponse: { requestId: 9, keymap: { removeLayer: { ok: {} } } } },
];

test.each(responses)("we read the official library's response %#", (res) => {
  const bytes = Uint8Array.from(OfficialResponse.encode(OfficialResponse.fromPartial(res as any)).finish());
  expect(decode(ResponseSchema, bytes)).toEqual(res);
});

const payload = Uint8Array.of(0xab, 1, 0xac, 2, 0xad, 0xad);

test("framing agrees with the official library", async () => {
  const collect = async (chunk: Uint8Array, t: Transformer<Uint8Array, Uint8Array>) => {
    const out: number[] = [];
    await new Blob([chunk as BlobPart]).stream().pipeThrough(new TransformStream(t)).pipeTo(new WritableStream({ write: (c) => void out.push(...c) }));
    return Uint8Array.from(out);
  };
  expect(await collect(payload, get_encoder())).toEqual(frame(payload));
  expect(await collect(frame(payload), get_decoder())).toEqual(payload);
});

test("deframer copes with noise, byte-sized chunks and a cut-off frame", () => {
  const got: Uint8Array[] = [];
  const push = deframer((f) => got.push(f));
  for (const b of [7, 0xad, ...frame(payload), 9, 0xab, 1, 2, ...frame(payload)]) push(Uint8Array.of(b));
  expect(got).toEqual([payload, payload]);
});
