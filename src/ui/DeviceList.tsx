import { useSignal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { listDevices, openNative, type NativeDevice } from "../native";
import { connect, fail, status } from "../store";

const remembered = (d: NativeDevice) => {
  try {
    return localStorage.getItem(`device:${d.kind}:${d.id}`);
  } catch {
    return null;
  }
};

/** Keyboards found by the Windows app. Refreshes itself while it's on screen. */
export function DeviceList() {
  const devices = useSignal<NativeDevice[] | null>(null);
  const opening = useSignal("");
  const busy = status.value === "connecting";

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const poll = async () => {
      if (status.value === "idle") {
        try {
          const found = await listDevices();
          if (!gone) devices.value = found.sort((a, b) => Number(b.online) - Number(a.online) || a.label.localeCompare(b.label));
        } catch (e) {
          if (devices.value === null) fail(e);
          devices.value ??= [];
        }
      }
      if (!gone) timer = setTimeout(poll, 3000);
    };
    poll();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);

  if (devices.value === null) return <p class="note">Looking for keyboards…</p>;
  if (!devices.value.length)
    return (
      <p class="note">
        No keyboard found yet. Plug it in over USB, or pair it in Windows Bluetooth settings. It appears here by itself.
      </p>
    );
  return (
    <ul class="devices">
      {devices.value.map((d) => (
        <li key={d.kind + d.id}>
          <button
            disabled={busy}
            onClick={() => {
              opening.value = d.kind + d.id;
              connect(() => openNative(d));
            }}
          >
            <strong>{(d.kind === "usb" && remembered(d)) || d.label}</strong>
            <span>
              {busy && opening.value === d.kind + d.id
                ? "Connecting…"
                : d.kind === "usb"
                  ? `USB, ${d.id}`
                  : d.online
                    ? "Bluetooth, connected"
                    : "Bluetooth, not connected"}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
