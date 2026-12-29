import type { Transport } from "./rpc";

const SERVICE = "00000000-0196-6107-c967-c5cfb1c2482a";
const RPC_CHAR = "00000001-0196-6107-c967-c5cfb1c2482a";

export const hasSerial = "serial" in navigator;
// Other desktop systems claim paired keyboards for themselves, so browsers only reach them on Linux.
export const hasBluetooth = "bluetooth" in navigator && /Linux/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent);

export const portKey = (port: SerialPort) => {
  const { usbVendorId = 0, usbProductId = 0 } = port.getInfo();
  return [usbVendorId, usbProductId].map((n) => n.toString(16).padStart(4, "0")).join(":");
};

export async function openSerial(port?: SerialPort): Promise<Transport> {
  port ??= await navigator.serial.requestPort();
  const p = port;
  try {
    await p.open({ baudRate: 12500 });
  } catch (cause) {
    throw new Error("Couldn't open that port. Close any other app or tab using the keyboard, then try again.", { cause });
  }
  const reader = p.readable!.getReader();
  const writer = p.writable!.getWriter();
  let done: Promise<void> | undefined;

  return {
    label: portKey(p),
    start(onData, onClose) {
      done = (async () => {
        try {
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            onData(value);
          }
        } catch {
          // Unplugged mid-read; handled the same as a clean close.
        }
        reader.releaseLock();
        writer.releaseLock();
        await p.close().catch(() => {});
        onClose();
      })();
    },
    write: (data) => writer.write(data as BufferSource as Uint8Array<ArrayBuffer>),
    async close() {
      await reader.cancel().catch(() => {});
      await done;
    },
  };
}

export async function openBluetooth(): Promise<Transport> {
  const dev = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE] }] });
  const gatt = await dev.gatt!.connect();
  const char = await (await gatt.getPrimaryService(SERVICE)).getCharacteristic(RPC_CHAR);

  return {
    label: dev.name || "Bluetooth keyboard",
    async start(onData, onClose) {
      char.addEventListener("characteristicvaluechanged", () => {
        const v = char.value;
        if (v) onData(new Uint8Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength)));
      });
      dev.addEventListener("gattserverdisconnected", onClose, { once: true });
      // A stop before the start is needed, or reconnecting to the same device delivers nothing.
      await char.stopNotifications();
      await char.startNotifications();
    },
    async write(data) {
      // 20 bytes fits the smallest Bluetooth packet size.
      for (let i = 0; i < data.length; i += 20) await char.writeValueWithoutResponse(data.slice(i, i + 20));
    },
    async close() {
      gatt.disconnect();
    },
  };
}
