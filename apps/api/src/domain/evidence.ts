// How much each kind of purity evidence can be trusted. Shown on every record; never averaged.
export type Evidence = "lab" | "machine" | "self" | "hallmark" | "declared" | "simulated";

export const EVIDENCE: Record<Evidence, { label: string; rank: number; bandBp: bigint; note?: string }> = {
  lab: { label: "Lab or testing-shop report", rank: 5, bandBp: 10n },
  machine: { label: "Karat meter (XRF) reading", rank: 4, bandBp: 50n, note: "Reads the surface; plating or solder can mislead it" },
  hallmark: { label: "BIS hallmark record (HUID)", rank: 3, bandBp: 100n, note: "Grade when marked; wear and repairs can lower it" },
  self: { label: "Jeweller's own test (touchstone, acid or melt), voice verdict recorded", rank: 2, bandBp: 200n, note: "Surface test, about ±2%; the jeweller's spoken verdict is saved with the record; lab test recommended" },
  declared: { label: "Stamp, old bill or someone's word", rank: 1, bandBp: 417n, note: "A claim, not a test" },
  simulated: { label: "SIMULATED reading (demo only)", rank: 0, bandBp: 0n, note: "Not a real measurement" },
};

/** "No test, no gold": only these can finalise an old-gold deal or a loan. */
export const FINAL_EVIDENCE: Evidence[] = ["lab", "machine", "hallmark", "self", "simulated"];
