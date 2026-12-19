"use client";

import { MATERIALS } from "@/lib/materials";
import { cn } from "@/lib/utils";
import type { Material } from "@/server/services/types";

const ORDER: Material[] = ["pla", "petg", "tpu", "asa", "other", "any"];
// ABS is no longer offered, but a print that already uses it keeps showing it so editing does not silently change it.
const LEGACY: Material = "abs";

/** Radio cards: every material with its short description. */
export function MaterialPicker({ value, onChange }: { value: Material; onChange: (m: Material) => void }) {
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">Material</legend>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {(value === LEGACY ? [...ORDER.slice(0, 4), LEGACY, ...ORDER.slice(4)] : ORDER).map((m) => {
          const { label, blurb } = MATERIALS[m];
          const selected = value === m;
          return (
            <label
              key={m}
              className={cn(
                "flex cursor-pointer flex-col gap-0.5 rounded-md border p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-zinc-400",
                selected ? "border-zinc-900 bg-zinc-50" : "border-zinc-200 hover:border-zinc-400",
              )}
            >
              <input
                type="radio"
                name="material"
                className="sr-only"
                aria-label={label}
                aria-describedby={`material-${m}-blurb`}
                checked={selected}
                onChange={() => onChange(m)}
              />
              <span className="font-medium" aria-hidden>
                {label}
              </span>
              <span id={`material-${m}-blurb`} className="text-xs text-zinc-600">
                {blurb}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
