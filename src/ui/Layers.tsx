import { useSignal } from "@preact/signals";
import {
  addLayer, keymap, layer, layerId, layerIndex, layers, layoutIndex, layouts, moveLayer, removeLayer, renameLayer, setLayout,
} from "../store";
import { Signature } from "./Signature";

export function Layers() {
  const renaming = useSignal(false);
  const dragging = useSignal<number | null>(null);
  const over = useSignal<number | null>(null);
  const map = keymap.value;
  if (!map) return <aside />;

  const index = layerIndex.value;
  const last = layers.value.length - 1;

  return (
    <aside>
      <h2 id="layers-title">Layers</h2>
      <ol aria-labelledby="layers-title">
        {layers.value.map((l, i) => (
          <li
            key={l.id}
            class={over.value === i && dragging.value !== i ? "drop" : ""}
            draggable={!renaming.value}
            onDragStart={(e) => {
              dragging.value = i;
              e.dataTransfer!.effectAllowed = "move";
            }}
            onDragEnd={() => (dragging.value = over.value = null)}
            onDragOver={(e) => {
              if (dragging.value === null) return;
              e.preventDefault();
              over.value = i;
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (dragging.value !== null) moveLayer(dragging.value, i);
            }}
          >
            {renaming.value && i === index ? (
              <input
                class="rename"
                aria-label="Layer name"
                defaultValue={l.name}
                maxLength={map.maxLayerNameLength || undefined}
                ref={(el) => {
                  if (el && document.activeElement !== el) {
                    el.focus();
                    el.select();
                  }
                }}
                onBlur={(e) => {
                  if (!renaming.value) return;
                  renaming.value = false;
                  renameLayer(l.id, e.currentTarget.value.trim());
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  if (e.key === "Escape") renaming.value = false;
                }}
              />
            ) : (
              <button
                class="layer quiet"
                aria-current={i === index}
                onClick={() => (layerId.value = l.id)}
                onDblClick={() => (renaming.value = true)}
              >
                <span class="num">{i}</span>
                {l.name || `Layer ${i}`}
              </button>
            )}
          </li>
        ))}
      </ol>
      <div class="layer-tools">
        <button disabled={!map.availableLayers} onClick={addLayer} title={map.availableLayers ? "" : "The keyboard has no room for more layers"}>Add</button>
        <button disabled={!layer.value} onClick={() => (renaming.value = true)}>Rename</button>
        <button disabled={index === 0} onClick={() => moveLayer(index, index - 1)}>Move up</button>
        <button disabled={index === last} onClick={() => moveLayer(index, index + 1)}>Move down</button>
        <button class="wide" disabled={last < 1} onClick={removeLayer}>Remove layer</button>
      </div>

      {layouts.value.length > 1 && (
        <label class="layout">
          <h2>Physical layout</h2>
          <select value={layoutIndex.value} onChange={(e) => setLayout(+e.currentTarget.value)}>
            {layouts.value.map((l, i) => (
              <option key={i} value={i}>{l.name}</option>
            ))}
          </select>
        </label>
      )}
      <Signature />
    </aside>
  );
}
