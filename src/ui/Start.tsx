import { useSignal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { isNative } from "../native";
import { connect, status } from "../store";
import { hasBluetooth, hasSerial, openBluetooth, openSerial, portKey } from "../transports";
import { DeviceList } from "./DeviceList";
import { Signature } from "./Signature";

const nameOf = (port: SerialPort) => {
  try {
    return localStorage.getItem("device:" + portKey(port)) ?? `USB device ${portKey(port)}`;
  } catch {
    return `USB device ${portKey(port)}`;
  }
};

export function Start() {
  const known = useSignal<SerialPort[]>([]);
  const busy = status.value === "connecting";

  useEffect(() => {
    if (isNative || !hasSerial) return;
    const refresh = async () => (known.value = await navigator.serial.getPorts());
    refresh();
    navigator.serial.addEventListener("connect", refresh);
    navigator.serial.addEventListener("disconnect", refresh);
    return () => {
      navigator.serial.removeEventListener("connect", refresh);
      navigator.serial.removeEventListener("disconnect", refresh);
    };
  }, []);

  return (
    <main class="start">
      <h1 class="wordmark" aria-label="Keyloom">
        {[..."keyloom"].map((c, i) => (
          <span class="cap" key={i} aria-hidden="true">{c}</span>
        ))}
      </h1>
      <p class="lead">Change what any key does on your ZMK keyboard. Edits work the moment you make them, no flashing.</p>

      {isNative && <DeviceList />}
      {known.value.length > 0 && (
        <section class="known">
          <h2>Plugged in now</h2>
          {known.value.map((port, i) => (
            <button key={i} class="primary" disabled={busy} onClick={() => connect(() => openSerial(port))}>
              {nameOf(port)}
            </button>
          ))}
        </section>
      )}

      <div class="actions">
        {!isNative && hasSerial && (
          <button class={known.value.length ? "" : "primary"} disabled={busy} onClick={() => connect(() => openSerial())}>
            {known.value.length ? "Choose another USB keyboard" : "Connect over USB"}
          </button>
        )}
        {!isNative && hasBluetooth && (
          <button disabled={busy} onClick={() => connect(openBluetooth)}>Connect over Bluetooth</button>
        )}
        <button
          disabled={busy}
          onClick={() => connect(async () => (await import("../demo")).demoTransport())}
        >
          Try a demo keyboard
        </button>
      </div>

      <p class="note" role="status">
        {busy
          ? "Connecting…"
          : isNative || hasSerial
            ? "Your firmware needs ZMK Studio support turned on."
            : "This browser can't talk to USB keyboards. Open this page in Chrome or Edge on a computer."}
      </p>
      <Signature />
    </main>
  );
}
