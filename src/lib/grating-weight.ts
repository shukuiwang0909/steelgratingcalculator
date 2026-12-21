export type CrossBarType = "round" | "square";

export interface GratingWeightInput {
  bearingBarHeightMm: number;
  bearingBarThicknessMm: number;
  bearingBarPitchMm: number;
  crossBarType: CrossBarType;
  crossBarSizeMm: number;
  crossBarPitchMm: number;
  densityGPerCm3?: number;
}

export interface GratingWeightResult {
  bearingBarKgPerM2: number;
  crossBarKgPerM2: number;
  totalKgPerM2: number;
  totalLbPerFt2: number;
}

export const KG_PER_M2_TO_LB_PER_FT2 = 0.2048161436221738;

export function kgPerM2ToLbPerFt2(kgPerM2: number): number {
  return kgPerM2 * KG_PER_M2_TO_LB_PER_FT2;
}

export function calculateGratingWeight({
  bearingBarHeightMm,
  bearingBarThicknessMm,
  bearingBarPitchMm,
  crossBarType,
  crossBarSizeMm,
  crossBarPitchMm,
  densityGPerCm3 = 7.85,
}: GratingWeightInput): GratingWeightResult {
  const bearingBarKgPerM2 =
    (bearingBarHeightMm * bearingBarThicknessMm * densityGPerCm3) /
    bearingBarPitchMm;
  const crossBarKgPerM2 =
    crossBarType === "round"
      ? (Math.PI / 4 * crossBarSizeMm * crossBarSizeMm * densityGPerCm3) /
        crossBarPitchMm
      : (crossBarSizeMm * crossBarSizeMm * densityGPerCm3) / crossBarPitchMm;
  const totalKgPerM2 = bearingBarKgPerM2 + crossBarKgPerM2;

  return {
    bearingBarKgPerM2,
    crossBarKgPerM2,
    totalKgPerM2,
    totalLbPerFt2: kgPerM2ToLbPerFt2(totalKgPerM2),
  };
}
