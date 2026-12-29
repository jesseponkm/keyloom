import { useSignal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { canRedo, canUndo, locked, message, redo, save, status, undo, unsaved } from "../store";
import { Board } from "./Board";
import { Editor } from "./Editor";
import { Header } from "./Header";
import { Layers } from "./Layers";
import { Modal } from "./Modal";
import { Signature } from "./Signature";
import { Start } from "./Start";

function shortcuts(e: KeyboardEvent) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented || status.value !== "ready" || locked.value) return;
  const typing = e.target instanceof HTMLInputElement;
  const key = e.key.toLowerCase();
  if (key === "s") {
    e.preventDefault();
    if (unsaved.value) save();
  } else if (typing) return;
  else if (key === "z" && !e.shiftKey) {
    e.preventDefault();
    if (canUndo.value) undo();
  } else if (key === "y" || key === "z") {
    e.preventDefault();
    if (canRedo.value) redo();
  }
}

export function App() {
  useEffect(() => {
    addEventListener("keydown", shortcuts);
    return () => removeEventListener("keydown", shortcuts);
  }, []);

  return (
    <>
      {status.value === "ready" ? <Workspace /> : <Start />}
      <Toast />
    </>
  );
}

function Workspace() {
  const about = useSignal(false);
  return (
    <div class="workspace">
      <Header about={about} />
      <Layers />
      <Board />
      <Editor />
      <Unlock />
      {about.value && (
        <Modal title="About Keyloom" onClose={() => (about.value = false)}>
          <p>
            Keyloom is an independent keymap editor for keyboards running ZMK firmware with Studio support. It isn't made or
            endorsed by the ZMK project.
          </p>
          <p>Everything happens between this page and your keyboard. Nothing is uploaded.</p>
          <p>
            Released under the Apache License 2.0. Parts of its behavior follow{" "}
            <a href="https://github.com/zmkfirmware/zmk-studio" target="_blank" rel="noreferrer">ZMK Studio</a>, © The ZMK
            Contributors.
          </p>
          <Signature />
        </Modal>
      )}
    </div>
  );
}

function Unlock() {
  if (!locked.value) return null;
  return (
    <Modal title="Press your unlock key">
      <p>The keyboard only accepts changes after you press its Studio Unlock key. This closes by itself once you do.</p>
      <p>
        No such key?{" "}
        <a href="https://zmk.dev/docs/keymaps/behaviors/studio-unlock" target="_blank" rel="noreferrer">
          Add one to your firmware's keymap
        </a>
        .
      </p>
    </Modal>
  );
}

function Toast() {
  const m = message.value;
  return (
    <div class="toast-area" role="status">
      {m && (
        <div class={m.bad ? "toast bad" : "toast"}>
          {m.text}
          <button class="quiet" aria-label="Dismiss" onClick={() => (message.value = null)}>✕</button>
        </div>
      )}
    </div>
  );
}
