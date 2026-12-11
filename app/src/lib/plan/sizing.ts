/**
 * "One tap for size": the user picks a door (or, failing that, a wall) and says
 * how wide it really is. Pure maths over the normalised openings, so it is
 * unit-tested without a screen.
 */
import { normalizeFixtures, openingCenter, openingWidthPx } from "./fixtures";
import { computeBounds, longestSidePx } from "./geometry";
import { clampRealLongest, ppmFromReference } from "./scale";
import type { Plan, PlanPoint } from "./types";

/** Real door widths offered as one-tap chips, in metres. */
export const DOOR_CHOICES_CM = [70, 80, 90] as const;
export const DOOR_CHOICES_IN = [28, 32, 36] as const;

/** Only to switch off the builder's minimum-width filter on unmeasured plans. */
const LENIENT_LONGEST_M = 40;
/** A "door" under this share of the typical door width is a detector fragment. */
const FRAGMENT_SHARE = 0.5;

export interface DoorCandidate {
  id: string;
  /** the two ends of the opening, plan px */
  a: PlanPoint;
  b: PlanPoint;
  center: PlanPoint;
  widthPx: number;
}

export function pointInPolygon(p: PlanPoint, polygon: readonly PlanPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * The door to preselect: the middle one by width (the narrower of two). The
 * widest are often double or entry doors; the chips mean a normal door.
 */
export function defaultDoor(doors: readonly DoorCandidate[]): DoorCandidate | null {
  const sorted = [...doors].sort((x, y) => x.widthPx - y.widthPx);
  return sorted[Math.floor((sorted.length - 1) / 2)] ?? null;
}

/**
 * Usable doors, de-duplicated by the same normalisation the 3D model uses, with
 * fragments dropped. Everything here is relative, because the scale is exactly
 * what we do not know yet.
 */
export function doorCandidates(plan: Plan): DoorCandidate[] {
  const lenientPpm = longestSidePx(computeBounds(plan)) / LENIENT_LONGEST_M;
  if (!(lenientPpm > 0)) return [];
  const doors = normalizeFixtures(plan, lenientPpm)
    .openings.filter((o) => o.kind === "door")
    .map((o) => {
      const at = (s: number) => ({ x: o.origin.x + o.dir.x * s, y: o.origin.y + o.dir.y * s });
      return { id: o.id, a: at(o.s0), b: at(o.s1), center: openingCenter(o), widthPx: openingWidthPx(o) };
    });
  // Upper median here, so one fragment among two real doors cannot set the bar.
  const widths = doors.map((d) => d.widthPx).sort((x, y) => x - y);
  const bar = (widths[Math.floor(widths.length / 2)] ?? 0) * FRAGMENT_SHARE;
  return doors.filter((d) => d.widthPx >= bar);
}

/**
 * ppm from one real length, with the building kept inside the protocol's
 * 0.5..500 m range. null when the numbers do not give a scale.
 */
export function scaleFromLength(refPx: number, meters: number, longestPx: number): number | null {
  const ppm = ppmFromReference(refPx, meters);
  return ppm ? longestPx / clampRealLongest(longestPx / ppm) : null;
}
