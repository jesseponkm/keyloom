import { useSignal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { allowed, baseOf, GROUPS, MODS, modsOf, search, usageFromCode, usageOf, withMods, type Usage } from "../hid";

interface Props {
  label: string;
  value: number;
  limits: { keyboardMax: number; consumerMax: number };
  onChange: (usage: number) => void;
}

export function UsagePicker({ label, value, limits, onChange }: Props) {
  const query = useSignal("");
  const group = useSignal(Math.max(0, GROUPS.findIndex((g) => g.usages.some((u) => u.code === baseOf(value)))));
  const listening = useSignal(false);
  const mods = modsOf(value);
  const choose = (code: number) => onChange(withMods(code, mods));

  useEffect(() => {
    if (!listening.value) return;
    const stop = () => (listening.value = false);
    const capture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      stop();
      const code = usageFromCode(e.code);
      if (code) choose(code);
    };
    addEventListener("keydown", capture, true);
    addEventListener("blur", stop);
    return () => {
      removeEventListener("keydown", capture, true);
      removeEventListener("blur", stop);
    };
  }, [listening.value, value]);

  const typed = query.value.trim();
  const shown: Usage[] = (typed ? search(typed) : GROUPS[group.value].usages).filter((u) => allowed(u, limits));

  return (
    <fieldset class="usage">
      <legend>
        {label}: <strong>{usageOf(value)?.name ?? "not chosen"}</strong>
      </legend>
      <div class="usage-tools">
        <input
          type="search"
          placeholder="Search keys"
          aria-label={`Search keys for ${label}`}
          value={query.value}
          onInput={(e) => (query.value = e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && typed && shown[0]) choose(shown[0].code);
          }}
        />
        <button aria-pressed={listening.value} onClick={() => (listening.value = !listening.value)}>
          {listening.value ? "Press any key…" : "Press a key to choose it"}
        </button>
        <span class="hint">Together with</span>
        <div class="chips joined" role="group" aria-label="Together with">
          {MODS.map(([bit, short, long]) => (
            <button
              key={bit}
              title={`Send together with ${long}`}
              aria-pressed={(mods & bit) !== 0}
              disabled={!value}
              onClick={() => onChange(withMods(value, mods ^ bit))}
            >
              {short}
            </button>
          ))}
        </div>
      </div>
      {!typed && (
        <div class="tabs" role="group" aria-label="Key groups">
          {GROUPS.map((g, i) => (
            <button key={g.name} class="quiet" aria-pressed={i === group.value} onClick={() => (group.value = i)}>{g.name}</button>
          ))}
        </div>
      )}
      <div class="usages">
        {shown.map((u) => (
          <button key={u.code} title={u.name} aria-label={u.name} aria-pressed={u.code === baseOf(value)} onClick={() => choose(u.code)}>
            {/^(Left|Right) (Ctrl|Shift|Alt|GUI)$/.test(u.name) ? u.name : u.short}
          </button>
        ))}
        {!shown.length && <p class="hint">No key matches “{typed}”.</p>}
      </div>
    </fieldset>
  );
}
