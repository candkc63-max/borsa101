export type SectorProfile = "bank" | "insurer" | "industrial" | "unknown";

export type RatioId = "pe" | "pb" | "roe" | "evEbitda" | "currentRatio" | "combinedRatio";

const BANK_RATIOS: RatioId[] = ["pb", "roe"];
const INSURER_RATIOS: RatioId[] = ["pb", "roe", "combinedRatio"];
const INDUSTRIAL_RATIOS: RatioId[] = ["pe", "pb", "roe", "evEbitda", "currentRatio"];

export function ratiosFor(profile: SectorProfile): RatioId[] {
  if (profile === "bank") return BANK_RATIOS;
  if (profile === "insurer") return INSURER_RATIOS;
  if (profile === "industrial") return INDUSTRIAL_RATIOS;
  return [];
}

export function ratioAllowed(profile: SectorProfile, ratio: RatioId): boolean {
  return ratiosFor(profile).includes(ratio);
}

export function profileLabel(profile: SectorProfile): string {
  if (profile === "bank") return "Banka";
  if (profile === "insurer") return "Sigorta";
  if (profile === "industrial") return "Sanayi ve diğer";
  return "Sektör doğrulanmadı";
}
