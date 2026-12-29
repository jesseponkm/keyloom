import { useComputed, useSignal } from "@preact/signals";
import { useLayoutEffect, useRef } from "preact/hooks";
import { legend } from "../binding";
import type { Binding, KeyAttrs } from "../proto";
import { behaviors, keyPos, layer, layers, layoutIndex, layouts } from "../store";
import { bounds, neighbour } from "./geometry";
import { stored } from "./stored";

const zoom = stored("zoom", "auto");
const ACTUAL_SIZE = 56;

export function Board() {
  const frame = useRef<HTMLDivElement>(null);
  const fit = useSignal(ACTUAL_SIZE);
  const keys = layouts.value[layoutIndex.value]?.keys;
  const box = useComputed(() => bounds(layouts.value[layoutIndex.value]?.keys ?? []));

  useLayoutEffect(() => {
    const el = frame.current!;
    const measure = () => {
      const { w, h } = box.value;
      if (w && h) fit.value = Math.max(18, Math.min((el.clientWidth - 48) / w, (el.clientHeight - 48) / h, 92));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    const stop = box.subscribe(measure);
    return () => {
      ro.disconnect();
      stop();
    };
  }, []);

  const unit = zoom.value === "auto" ? fit.value : ACTUAL_SIZE * +zoom.value;
  const { x, y, w, h } = box.value;
  const current = layer.value;

  return (
    <main class="board">
      <div class="scroll" ref={frame}>
        {keys && current ? (
          <div
            class="keys"
            role="group"
            aria-label="Keyboard"
            style={{ "--u": `${unit}px`, width: `calc(var(--u) * ${w})`, height: `calc(var(--u) * ${h})` }}
            onKeyDown={(e) => {
              const next = neighbour(keys, keyPos.value, e.key);
              if (next === null) return;
              e.preventDefault();
              keyPos.value = next;
              (e.currentTarget.children[next] as HTMLElement).focus();
            }}
          >
            {keys.map((k, i) => (
              <Key key={i} attrs={k} pos={i} dx={x} dy={y} binding={current.bindings[i]} />
            ))}
          </div>
        ) : (
          <p class="hint">Reading the keymap…</p>
        )}
      </div>
      <label class="zoom">
        Zoom
        <select value={zoom.value} onChange={(e) => (zoom.value = e.currentTarget.value)}>
          <option value="auto">Fit</option>
          {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((z) => (
            <option key={z} value={z}>{z * 100}%</option>
          ))}
        </select>
      </label>
    </main>
  );
}

interface KeyProps {
  attrs: KeyAttrs;
  pos: number;
  dx: number;
  dy: number;
  binding?: Binding;
}

/** Long legends get smaller type so they fit the cap. */
const size = (s: string, width: number) => {
  const words = s.split(/\s/);
  const longest = Math.max(...words.map((w) => w.length));
  const fit = (width * 1.45) / Math.max(longest, 1);
  return Math.min(s.length < 3 ? 0.4 : s.length < 7 ? 0.29 : words.length > 2 ? 0.16 : 0.2, Math.max(fit, 0.13));
};

function Key({ attrs: { x, y, width, height, r, rx, ry }, pos, dx, dy, binding }: KeyProps) {
  const selected = useComputed(() => keyPos.value === pos);
  const { kind, top, main, sub } = legend(binding, behaviors.value, layers.value);
  const u = (n: number) => `calc(var(--u) * ${n / 100})`;
  return (
    <button
      class={`cap key k-${kind}`}
      aria-pressed={selected.value}
      aria-label={[`Key ${pos + 1}`, top, main, sub && `with ${sub}`].filter(Boolean).join(", ")}
      title={[top, main, sub].filter(Boolean).join(" · ")}
      tabIndex={selected.value || (pos === 0 && keyPos.value === null) ? 0 : -1}
      disabled={!binding}
      style={{
        left: u(x - dx * 100),
        top: u(y - dy * 100),
        width: u(width),
        height: u(height),
        transform: r ? `rotate(${r / 100}deg)` : undefined,
        transformOrigin: r ? `${u(rx - x)} ${u(ry - y)}` : undefined,
      }}
      onClick={() => (keyPos.value = pos)}
    >
      <span class="face">
        {top && <small>{top}</small>}
        <b style={{ fontSize: `calc(var(--u) * ${size(main, width / 100)})` }}>{main}</b>
        {sub && <small class="sub">{sub}</small>}
      </span>
    </button>
  );
}
