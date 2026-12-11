/**
 * "One tap for size": the user picks a door (or, failing that, a wall) and says
 * how wide it really is. Pure maths over the normalised openings, so it is
 * unit-tested without a screen.
 */
import { normalizeFixtures, openingCenter, openingWidthPx, type Opening } from "./fixtures";
import { computeBounds, longestSidePx } from "./geometry";
import { clampRealLongest, ppmFromReference } from "./scale";
import type { Plan, PlanPoint } from "./types";

/** Real door widths offered as one-tap chips, in metres. */
export const DOOR_CHOICES_CM = [70, 80, 90] as const;
export const DOOR_CHOICES_IN = [28, 32, 36] as const;

/** Assumed longest side while the plan is still unmeasured, to filter noise. */
const ASSUMED_LONGEST_M = 10;

export interface DoorCandidate {
  id: string;
  /** the two ends of the opening, plan px */
  a: PlanPoint;
  b: PlanPoint;
  center: PlanPoint;
  widthPx: number;
  /** one side of the door is outside every room (a way into the building) */
  exterior: boolean;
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

function isExterior(o: Opening, plan: Plan): boolean {
  const rooms = (plan.rooms ?? []).filter((r) => r.polygon.length >= 3);
  if (!rooms.length) return false;
  const c = openingCenter(o);
  const reach = o.thicknessPx * 1.5;
  return [1, -1].some((side) => {
    const p = { x: c.x - o.dir.y * side * reach, y: c.y + o.dir.x * side * reach };
    return !rooms.some((r) => pointInPolygon(p, r.polygon));
  });
}

/** Usable doors, de-duplicated by the same normalisation the 3D model uses. */
export function doorCandidates(plan: Plan): DoorCandidate[] {
  const noisePpm = longestSidePx(computeBounds(plan)) / ASSUMED_LONGEST_M;
  if (!(noisePpm > 0)) return [];
  return normalizeFixtures(plan, noisePpm)
    .openings.filter((o) => o.kind === "door")
    .map((o) => {
      const at = (s: number) => ({ x: o.origin.x + o.dir.x * s, y: o.origin.y + o.dir.y * s });
      return { id: o.id, a: at(o.s0), b: at(o.s1), center: openingCenter(o), widthPx: openingWidthPx(o), exterior: isExterior(o, plan) };
    });
}

/**
 * The door to preselect: an exterior one if any, and among those the median
 * width, because the widest and narrowest detections are the likely mistakes.
 */
export function defaultDoor(doors: readonly DoorCandidate[]): DoorCandidate | null {
  const exterior = doors.filter((d) => d.exterior);
  const pool = [...(exterior.length ? exterior : doors)].sort((x, y) => x.widthPx - y.widthPx);
  return pool[Math.floor((pool.length - 1) / 2)] ?? null;
}

/**
 * ppm from one real length, with the building kept inside the protocol's
 * 0.5..500 m range. null when the numbers do not give a scale.
 */
export function scaleFromLength(refPx: number, meters: number, longestPx: number): number | null {
  const ppm = ppmFromReference(refPx, meters);
  return ppm ? longestPx / clampRealLongest(longestPx / ppm) : null;
}
