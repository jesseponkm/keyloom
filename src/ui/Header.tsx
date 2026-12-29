import { useSignal, type Signal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { canRedo, canUndo, deviceName, disconnect, discard, redo, resetSettings, save, undo, unsaved } from "../store";
import { Modal } from "./Modal";
import { stored } from "./stored";

const theme = stored("theme", "light dark");
theme.subscribe((v) => (document.documentElement.style.colorScheme = v));

export function Header({ about }: { about: Signal<boolean> }) {
  const confirming = useSignal(false);
  const open = useSignal(false);

  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element).closest?.(".menu")) open.value = false;
    };
    addEventListener("pointerdown", close);
    addEventListener("keydown", close);
    return () => {
      removeEventListener("pointerdown", close);
      removeEventListener("keydown", close);
    };
  }, []);

  const item = (label: string, action: () => void) => (
    <button
      class="quiet"
      onClick={() => {
        open.value = false;
        action();
      }}
    >
      {label}
    </button>
  );

  return (
    <header>
      <div class="menu">
        <button class="device quiet" aria-expanded={open.value} onClick={() => (open.value = !open.value)}>
          {deviceName} <span class="caret" aria-hidden="true" />
        </button>
        {open.value && (
          <div class="menu-items">
            {item("Disconnect", disconnect)}
            {item("Restore original keymap…", () => (confirming.value = true))}
            {item("About Keyloom", () => (about.value = true))}
            <label>
              Theme
              <select value={theme.value} onChange={(e) => (theme.value = e.currentTarget.value)}>
                <option value="light dark">Match system</option>
                <option value="light">Light</option>
                <option value="dark">Dark</option>
              </select>
            </label>
          </div>
        )}
      </div>

      <div class="group">
        <button class="quiet" disabled={!canUndo.value} onClick={undo} title="Undo (Ctrl+Z)">Undo</button>
        <button class="quiet" disabled={!canRedo.value} onClick={redo} title="Redo (Ctrl+Shift+Z)">Redo</button>
      </div>
      <div class="group end">
        <span class="state">{unsaved.value ? "Changes not saved yet" : "All changes saved"}</span>
        <button disabled={!unsaved.value} onClick={discard}>Discard</button>
        <button class="primary" disabled={!unsaved.value} onClick={save} title="Save (Ctrl+S)">Save to keyboard</button>
      </div>

      {confirming.value && (
        <Modal title="Restore the original keymap?" onClose={() => (confirming.value = false)}>
          <p>Every change saved on this keyboard is erased, and it goes back to the keymap built into its firmware. You can't undo this.</p>
          <div class="group">
            <button
              class="danger"
              onClick={() => {
                confirming.value = false;
                resetSettings();
              }}
            >
              Erase and restore
            </button>
            <button autoFocus onClick={() => (confirming.value = false)}>Cancel</button>
          </div>
        </Modal>
      )}
    </header>
  );
}
