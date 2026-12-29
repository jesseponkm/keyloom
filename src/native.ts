// Talks to the Windows app (windows/Program.cs) when the page runs inside it.
import type { Transport } from "./rpc";

export interface NativeDevice {
  id: string;
  label: string;
  kind: "ble" | "usb";
  /** Whether the keyboard is reachable right now. */
  online: boolean;
}

interface Bridge {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: (e: MessageEvent) => void): void;
}
const bridge = (window as { chrome?: { webview?: Bridge } }).chrome?.webview;
export const isNative = !!bridge;

type Reply = { id: number; result?: any; error?: string };
type Event = { link: number; data?: string; closed?: boolean };

const calls = new Map<number, { resolve(v: any): void; reject(e: Error): void }>();
let nextCall = 1;
let onEvent: (e: Event) => void = () => {};

bridge?.addEventListener("message", ({ data }: { data: Reply | Event }) => {
  if ("link" in data) return onEvent(data);
  const call = calls.get(data.id);
  calls.delete(data.id);
  if (data.error !== undefined) call?.reject(new Error(data.error));
  else call?.resolve(data.result);
});

function call<T = void>(cmd: string, args: object = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = nextCall++;
    calls.set(id, { resolve, reject });
    bridge!.postMessage({ id, cmd, ...args });
  });
}

export const listDevices = () => call<NativeDevice[]>("list");

export async function openNative(device: NativeDevice): Promise<Transport> {
  // Anything that arrives before start() is kept, so nothing is lost in between.
  const early: Event[] = [];
  onEvent = (e) => early.push(e);
  const link = await call<number>("open", { kind: device.kind, device: device.id });
  return {
    label: `${device.kind}:${device.id}`,
    start(onData, onClose) {
      onEvent = (e) => {
        if (e.link !== link) return;
        if (e.data) onData(Uint8Array.from(atob(e.data), (c) => c.charCodeAt(0)));
        if (e.closed) onClose();
      };
      early.forEach(onEvent);
    },
    write: (data) => call("write", { link, data: btoa(String.fromCharCode(...data)) }),
    close: () => call("close", { link }),
  };
}
