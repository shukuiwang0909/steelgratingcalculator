import { calculateGratingWeight } from './grating-weight';
import type { CrossBarType } from './grating-weight';

export const MM_PER_INCH = 25.4;

export type BarGratingStandard = 'NAAMM MBG 531' | 'GB/T 12755';
export type BarGratingSurfaceType = 'plain' | 'serrated' | 'unknown';

export interface BarGratingCrossBar {
  type: CrossBarType;
  sizeMm: number;
  sizeIn: number;
  pitchMm: number;
  pitchIn: number;
  specification: string;
}

export interface DecodedBarGrating {
  standard: BarGratingStandard;
  designation: string;
  bearingBarHeightMm: number;
  bearingBarHeightIn: number;
  bearingBarThicknessMm: number;
  bearingBarThicknessIn: number;
  bearingBarPitchMm: number;
  bearingBarPitchIn: number;
  crossBar: BarGratingCrossBar;
  crossBarSpecification: string;
  surfaceType: BarGratingSurfaceType;
  weightKgPerM2: number;
  weightLbPerFt2: number;
}

export type BarGratingDecodeSuccess = DecodedBarGrating & {
  ok: true;
  input: string;
  normalized: string;
};

export interface BarGratingDecodeFailure {
  ok: false;
  reason: string;
  input?: string;
}

export type BarGratingDecodeResult = BarGratingDecodeSuccess | BarGratingDecodeFailure;

const DEFAULT_NAAMM_BEARING_PITCH_MM = 30;
const DEFAULT_NAAMM_CROSS_BAR_PITCH_MM = 100;
const DEFAULT_METRIC_BEARING_PITCH_MM = 30;
const DEFAULT_METRIC_CROSS_BAR_PITCH_MM = 100;
const DEFAULT_CROSS_BAR_SIZE_MM = 6;

// Metric equivalents from the existing NAAMM designation pages and guide.
const NAAMM_HEIGHT_MM: Record<number, number> = {
  11: 20,
  13: 21,
  15: 25,
  19: 30,
  24: 40,
  25: 40,
  32: 50,
};

const NAAMM_THICKNESS_MM: Record<number, number> = {
  2: 3,
  4: 5,
};

const NAAMM_SURFACE_TYPE: Record<string, BarGratingSurfaceType> = {
  W: 'plain',
  SW: 'plain',
  DW: 'plain',
  I: 'serrated',
  SI: 'serrated',
  DI: 'serrated',
};

function normalizeDesignation(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, '');
}

function isPositiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

export function mmToInch(mm: number): number {
  return mm / MM_PER_INCH;
}

export function inchToMm(inch: number): number {
  return inch * MM_PER_INCH;
}

function formatNumber(value: number, decimals: number): string {
  if (!Number.isFinite(value)) return '—';
  const safeDecimals = Number.isFinite(decimals)
    ? Math.max(0, Math.min(10, Math.trunc(decimals)))
    : 1;
  const fixed = value.toFixed(safeDecimals);
  return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
}

export function formatMm(valueMm: number, decimals = 1): string {
  return `${formatNumber(valueMm, decimals)} mm`;
}

export function formatInch(valueIn: number, decimals = 4): string {
  return `${formatNumber(valueIn, decimals)} in`;
}

export function formatKgPerM2(valueKgPerM2: number, decimals = 1): string {
  return `${formatNumber(valueKgPerM2, decimals)} kg/m²`;
}

export function formatLbPerFt2(valueLbPerFt2: number, decimals = 1): string {
  return `${formatNumber(valueLbPerFt2, decimals)} lb/ft²`;
}

// Convenience aliases for pages that prefer shorter names.
export const formatIn = formatInch;
export const formatKgM2 = formatKgPerM2;
export const formatLbFt2 = formatLbPerFt2;

function buildCrossBar(pitchMm: number): BarGratingCrossBar {
  const sizeMm = DEFAULT_CROSS_BAR_SIZE_MM;
  return {
    type: 'round',
    sizeMm,
    sizeIn: mmToInch(sizeMm),
    pitchMm,
    pitchIn: mmToInch(pitchMm),
    specification: `${formatNumber(sizeMm, 0)} mm round cross bar at ${formatNumber(pitchMm, 0)} mm pitch`,
  };
}

interface BuildSuccessParams {
  standard: BarGratingStandard;
  designation: string;
  input: string;
  normalized: string;
  heightMm: number;
  heightIn: number;
  thicknessMm: number;
  thicknessIn: number;
  pitchMm: number;
  pitchIn: number;
  crossBarPitchMm: number;
  surfaceType: BarGratingSurfaceType;
}

function buildSuccess(params: BuildSuccessParams): BarGratingDecodeSuccess {
  const crossBar = buildCrossBar(params.crossBarPitchMm);
  const weight = calculateGratingWeight({
    bearingBarHeightMm: params.heightMm,
    bearingBarThicknessMm: params.thicknessMm,
    bearingBarPitchMm: params.pitchMm,
    crossBarType: crossBar.type,
    crossBarSizeMm: crossBar.sizeMm,
    crossBarPitchMm: crossBar.pitchMm,
  });

  return {
    ok: true,
    input: params.input,
    normalized: params.normalized,
    standard: params.standard,
    designation: params.designation,
    bearingBarHeightMm: params.heightMm,
    bearingBarHeightIn: params.heightIn,
    bearingBarThicknessMm: params.thicknessMm,
    bearingBarThicknessIn: params.thicknessIn,
    bearingBarPitchMm: params.pitchMm,
    bearingBarPitchIn: params.pitchIn,
    crossBar,
    crossBarSpecification: crossBar.specification,
    surfaceType: params.surfaceType,
    weightKgPerM2: weight.totalKgPerM2,
    weightLbPerFt2: weight.totalLbPerFt2,
  };
}

function decodeNaamm(normalized: string, input: string): BarGratingDecodeResult {
  const match = /^(\d{1,3})-?([A-Z]{1,2})-?(\d{1,2})$/.exec(normalized);
  if (!match) {
    return {
      ok: false,
      input,
      reason: 'Unrecognised designation. Use NAAMM notation such as 19-W-4 or GB/T 12755 notation such as G325/30/100.',
    };
  }

  const heightCode = Number(match[1]);
  const surfaceCode = match[2] ?? '';
  const thicknessCode = Number(match[3]);
  const surfaceType = NAAMM_SURFACE_TYPE[surfaceCode];

  if (!isPositiveFinite(heightCode) || !isPositiveFinite(thicknessCode)) {
    return {
      ok: false,
      input,
      reason: 'NAAMM height and thickness codes must be positive numbers.',
    };
  }

  if (!surfaceType) {
    return {
      ok: false,
      input,
      reason: `Unknown NAAMM surface code '${surfaceCode}'. Use W for plain or I for serrated.`,
    };
  }

  const heightMm = NAAMM_HEIGHT_MM[heightCode] ?? inchToMm(heightCode / 16);
  const thicknessMm = NAAMM_THICKNESS_MM[thicknessCode] ?? inchToMm(thicknessCode / 16);
  const pitchMm = DEFAULT_NAAMM_BEARING_PITCH_MM;
  const designation = `${heightCode}-${surfaceCode}-${thicknessCode}`;

  return buildSuccess({
    standard: 'NAAMM MBG 531',
    designation,
    input,
    normalized,
    heightMm,
    heightIn: heightCode / 16,
    thicknessMm,
    thicknessIn: thicknessCode / 16,
    pitchMm,
    pitchIn: mmToInch(pitchMm),
    crossBarPitchMm: DEFAULT_NAAMM_CROSS_BAR_PITCH_MM,
    surfaceType,
  });
}

function decodeGbt(normalized: string, input: string): BarGratingDecodeResult {
  const match = /^G(\d{3})(?:\/(\d{1,3}))?(?:\/(\d{1,3}))?$/.exec(normalized);
  if (!match) {
    return {
      ok: false,
      input,
      reason: 'Unrecognised GB/T 12755 designation. Use a form such as G325/30/100 or G253/30.',
    };
  }

  const barCode = match[1] ?? '';
  const heightMm = Number(barCode.slice(0, 2));
  const thicknessMm = Number(barCode.slice(2, 3));
  const pitchMm = match[2] ? Number(match[2]) : DEFAULT_METRIC_BEARING_PITCH_MM;
  const crossBarPitchMm = match[3] ? Number(match[3]) : DEFAULT_METRIC_CROSS_BAR_PITCH_MM;

  if (
    !isPositiveFinite(heightMm) ||
    heightMm < 10 ||
    heightMm > 100 ||
    !isPositiveFinite(thicknessMm) ||
    thicknessMm > 10
  ) {
    return {
      ok: false,
      input,
      reason: 'Invalid GB/T 12755 bearing bar code. Expected G plus height and thickness in mm, such as G325 for 32×5 mm.',
    };
  }

  if (!isPositiveFinite(pitchMm) || pitchMm < 10 || pitchMm > 200) {
    return {
      ok: false,
      input,
      reason: 'Bearing bar pitch must be a positive value in mm, for example 30.',
    };
  }

  if (!isPositiveFinite(crossBarPitchMm) || crossBarPitchMm < 10 || crossBarPitchMm > 500) {
    return {
      ok: false,
      input,
      reason: 'Cross bar pitch must be a positive value in mm, for example 100.',
    };
  }

  return buildSuccess({
    standard: 'GB/T 12755',
    designation: normalized,
    input,
    normalized,
    heightMm,
    heightIn: mmToInch(heightMm),
    thicknessMm,
    thicknessIn: mmToInch(thicknessMm),
    pitchMm,
    pitchIn: mmToInch(pitchMm),
    crossBarPitchMm,
    surfaceType: 'unknown',
  });
}

export function decodeBarGratingDesignation(input: unknown): BarGratingDecodeResult {
  try {
    if (typeof input !== 'string') {
      return { ok: false, reason: 'Designation must be a string.' };
    }

    const normalized = normalizeDesignation(input);
    if (!normalized) {
      return {
        ok: false,
        input,
        reason: 'Enter a bar grating designation, for example 19-W-4 or G325/30/100.',
      };
    }

    if (normalized.startsWith('G')) {
      return decodeGbt(normalized, input);
    }

    return decodeNaamm(normalized, input);
  } catch {
    return {
      ok: false,
      reason: 'Could not decode the designation. Use NAAMM notation such as 19-W-4 or GB/T 12755 notation such as G325/30/100.',
    };
  }
}

export const decodeBarGrating = decodeBarGratingDesignation;
export const decodeDesignation = decodeBarGratingDesignation;
