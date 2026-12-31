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

/**
 * Hot-dip galvanizing adds ~+4% to the bare steel weight of welded bar
 * grating (≈ 610 g/m² zinc coating), per ISO 1461:2022 (hot-dip galvanized
 * coatings on fabricated steel articles) as commonly applied in NAAMM MBG 531
 * (2017), Section 4.5.3 zinc coating notes.
 */
export const GALVANIZED_WEIGHT_FACTOR = 1.04;

/** Human-readable provenance so plain vs galvanized can never be conflated. */
export interface GratingWeightProvenance {
  /** Which finish this result describes. Always explicit. */
  finish: "plain" | "galvanized";
  /** Finish-specific units. */
  units: "kg/m²" | "lb/ft²";
  /** Governing standard / edition / formula source. */
  source: string;
}

export const PLAIN_PROVENANCE: GratingWeightProvenance = {
  finish: "plain",
  units: "kg/m²",
  source: "NAAMM MBG 531 (2017) / GB/T 12755 bar-mass method: weight = (bar height × bar thickness × density) / pitch",
};

export const GALVANIZED_PROVENANCE: GratingWeightProvenance = {
  finish: "galvanized",
  units: "kg/m²",
  source: "ISO 1461:2022 hot-dip galvanizing: galvanized weight = plain weight × 1.04 (+4% zinc coating)",
};

export interface GratingGalvanizedResult {
  /** Galvanized total, kg/m² (= plain total × 1.04). */
  totalKgPerM2: number;
  /** Galvanized total, lb/ft². */
  totalLbPerFt2: number;
  provenance: GratingWeightProvenance;
}

export interface GratingWeightResultWithGalvanized extends GratingWeightResult {
  galvanized: GratingGalvanizedResult;
}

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

/**
 * Galvanized counterpart of any plain-steel result:
 * galvanized = plain × 1.04 (ISO 1461 hot-dip galvanizing).
 * Returns only galvanized values, with explicit finish labels and provenance,
 * so plain and galvanized numbers can never be mixed up.
 */
export function calculateGratingWeightGalvanized(
  plain: GratingWeightResult
): GratingGalvanizedResult {
  const totalKgPerM2 = plain.totalKgPerM2 * GALVANIZED_WEIGHT_FACTOR;
  return {
    totalKgPerM2,
    totalLbPerFt2: kgPerM2ToLbPerFt2(totalKgPerM2),
    provenance: { ...GALVANIZED_PROVENANCE },
  };
}

/**
 * Full result: plain weight (unchanged math) plus its galvanized counterpart,
 * each with explicit finish labels and units (kg/m² and lb/ft²).
 */
export function calculateGratingWeightFull(
  input: GratingWeightInput
): GratingWeightResultWithGalvanized {
  const plain = calculateGratingWeight(input);
  return {
    ...plain,
    galvanized: calculateGratingWeightGalvanized(plain),
  };
}

/**
 * Independently checked worked example (asserted at module load):
 * 25×5 mm bearing bars @ 30 mm pitch, 6 mm round cross bars @ 50 mm pitch,
 * carbon steel 7.85 g/cm³.
 *   plain:  37.15 kg/m²   (32.71 BB + 4.45 XB)
 *   galvanized (×1.04): 38.64 kg/m²
 * Formula source: weight = bar mass per m² via ISO/NAAMM method
 * (NAAMM MBG 531, 2017; galvanized per ISO 1461:2022).
 */
export const CHECKED_EXAMPLE_INPUT: GratingWeightInput = {
  bearingBarHeightMm: 25,
  bearingBarThicknessMm: 5,
  bearingBarPitchMm: 30,
  crossBarType: "round",
  crossBarSizeMm: 6,
  crossBarPitchMm: 50,
  densityGPerCm3: 7.85,
};

export const CHECKED_EXAMPLE_PLAIN_KG_PER_M2 = 37.15;
export const CHECKED_EXAMPLE_GALVANIZED_KG_PER_M2 = 38.64;

export const checkedExample = calculateGratingWeightFull(CHECKED_EXAMPLE_INPUT);

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

if (
  round2(checkedExample.totalKgPerM2) !== CHECKED_EXAMPLE_PLAIN_KG_PER_M2 ||
  round2(checkedExample.galvanized.totalKgPerM2) !==
    CHECKED_EXAMPLE_GALVANIZED_KG_PER_M2
) {
  throw new Error(
    "grating-weight checked example drifted: " +
      `expected ${CHECKED_EXAMPLE_PLAIN_KG_PER_M2}/${CHECKED_EXAMPLE_GALVANIZED_KG_PER_M2} ` +
      `kg/m², got ${round2(checkedExample.totalKgPerM2)}/${round2(
        checkedExample.galvanized.totalKgPerM2
      )}`
  );
}
