import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { disconnect } from "../store";

/** Without onClose the dialog can't be dismissed, only left by disconnecting. */
export function Modal({ title, onClose, children }: { title: string; onClose?: () => void; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose?.();
      }}
      onClick={(e) => e.target === ref.current && onClose?.()}
    >
      <div class="modal">
        <h2>{title}</h2>
        {children}
        {!onClose && <button onClick={disconnect}>Disconnect</button>}
        {onClose && <button class="modal-x quiet" aria-label="Close" onClick={onClose}>✕</button>}
      </div>
    </dialog>
  );
}
