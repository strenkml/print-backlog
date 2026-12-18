import type { Material } from "@/server/services/types";

export const MATERIALS: Record<Material, { label: string; blurb: string }> = {
  pla: {
    label: "PLA",
    blurb: "Easiest to print, stiff, good detail. Softens around 55 °C: indoor use, not in a hot car.",
  },
  petg: {
    label: "PETG",
    blurb: "Tougher than PLA with a little flex, better heat and UV resistance. A good all-rounder for functional or outdoor parts.",
  },
  tpu: {
    label: "TPU",
    blurb: "Flexible and rubber-like. Gaskets, bumpers, phone cases, feet.",
  },
  asa: {
    label: "ASA",
    blurb: "UV and weather resistant, handles heat to about 95 °C. Best choice for long-term outdoor parts.",
  },
  abs: {
    label: "ABS",
    blurb: "Tough, heat resistant (about 95 °C) and sandable. Warps easily; mostly replaced by ASA.",
  },
  other: { label: "Other", blurb: "Something else. Describe it." },
  any: { label: "No preference", blurb: "Matt picks whatever suits the part." },
};

/** Short chip text for a print's material. */
export function materialLabel(material: Material, other: string | null): string {
  if (material === "other") return other?.trim() || MATERIALS.other.label;
  if (material === "any") return "Any material";
  return MATERIALS[material].label;
}
