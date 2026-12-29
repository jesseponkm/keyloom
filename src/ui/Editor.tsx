import { useComputed, useSignal } from "@preact/signals";
import { useLayoutEffect } from "preact/hooks";
import { choices, isValid, layerName, matches, setFor } from "../binding";
import type { Behavior, Binding, ParamDesc } from "../proto";
import { behaviors, keyPos, layer, layers, setBinding } from "../store";
import { UsagePicker } from "./UsagePicker";

export function Editor() {
  const pos = keyPos.value;
  const binding = pos === null ? undefined : layer.value?.bindings[pos];
  if (!binding)
    return (
      <section class="editor">
        <p class="hint">Pick a key above to change what it does. Arrow keys move between keys.</p>
      </section>
    );
  // Keyed so that a half-finished choice never carries over to another key.
  return <BindingEditor key={`${layer.value!.id}:${pos}`} binding={binding} />;
}

function BindingEditor({ binding }: { binding: Binding }) {
  /** What's being put together; sent to the keyboard as soon as it's complete. */
  const draft = useSignal(binding);
  useLayoutEffect(() => {
    draft.value = binding;
  }, [binding]);

  const sorted = useComputed(() => [...behaviors.value.values()].sort((a, b) => a.displayName.localeCompare(b.displayName)));
  const { behaviorId, param1, param2 } = draft.value;
  const behavior = behaviors.value.get(behaviorId);

  const change = (next: Binding) => {
    const b = behaviors.value.get(next.behaviorId);
    if (!b) return;
    // A different first choice can make the second one meaningless, so start that one again.
    const set = setFor(b, next.param1, layers.value);
    if (set && next.param2 !== 0 && !isValid(b, next, layers.value)) next = { ...next, param2: 0 };
    draft.value = next;
    if (isValid(b, next, layers.value)) setBinding(next);
  };

  return (
    <section class="editor">
      <div class="behaviors" role="group" aria-label="Behavior">
        {sorted.value.map((b) => (
          <button
            key={b.id}
            class="quiet"
            aria-pressed={b.id === behaviorId}
            onClick={() => b.id !== behaviorId && change({ behaviorId: b.id, param1: 0, param2: 0 })}
          >
            {b.displayName}
          </button>
        ))}
      </div>
      <div class="params">
        {behavior && (
          <Params
            key={behaviorId}
            behavior={behavior}
            param1={param1}
            param2={param2}
            onParam1={(v) => change({ behaviorId, param1: v, param2 })}
            onParam2={(v) => change({ behaviorId, param1, param2: v })}
          />
        )}
      </div>
    </section>
  );
}

interface ParamsProps {
  behavior: Behavior;
  param1: number;
  param2: number;
  onParam1: (v: number) => void;
  onParam2: (v: number) => void;
}

function Params({ behavior, param1, param2, onParam1, onParam2 }: ParamsProps) {
  const first = choices(behavior.metadata.flatMap((s) => s.param1));
  const second = choices(setFor(behavior, param1, layers.value)?.param2 ?? []);
  const pending = !isValid(behavior, { behaviorId: behavior.id, param1, param2 }, layers.value);

  if (!first.length && !second.length) return <p class="hint">{behavior.displayName} has no options. It's ready to use.</p>;
  return (
    <>
      {pending && <p class="hint pending" role="status">Finish the choices below and the key changes.</p>}
      <Param descs={first} value={param1} onChange={onParam1} />
      <Param descs={second} value={param2} onChange={onParam2} />
    </>
  );
}

function Param({ descs, value, onChange }: { descs: ParamDesc[]; value: number; onChange: (v: number) => void }) {
  const constants = descs.filter((d) => d.constant !== undefined);
  return (
    <>
      {constants.length > 0 && (
        <div class="chips">
          {constants.map((d) => (
            <button key={d.constant} aria-pressed={d.constant === value} onClick={() => onChange(d.constant!)}>{d.name}</button>
          ))}
        </div>
      )}
      {descs.map((d, i) => {
        if (d.hidUsage)
          return <UsagePicker key={i} label={d.name || "Key"} limits={d.hidUsage} value={matches(d, value, layers.value) ? value : 0} onChange={onChange} />;
        if (d.layerId)
          return (
            <fieldset key={i}>
              <legend>{d.name || "Layer"}</legend>
              <div class="chips">
                {layers.value.map((l) => (
                  <button key={l.id} aria-pressed={l.id === value} onClick={() => onChange(l.id)}>{layerName(layers.value, l.id)}</button>
                ))}
              </div>
            </fieldset>
          );
        if (d.range) {
          const { min, max } = d.range;
          return (
            <label key={i} class="number">
              {d.name || "Value"}
              <input
                type="number"
                min={min}
                max={max}
                value={min < 0 ? value | 0 : value}
                onChange={(e) => {
                  const el = e.currentTarget;
                  if (el.value !== "" && el.checkValidity()) onChange(el.valueAsNumber >>> 0);
                  else el.reportValidity();
                }}
              />
              <span class="hint">{min} to {max}</span>
            </label>
          );
        }
        return null;
      })}
    </>
  );
}
