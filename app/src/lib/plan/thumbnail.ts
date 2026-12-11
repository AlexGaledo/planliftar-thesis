/**
 * Plan thumbnail as a tiny standalone SVG string: rooms in their colours, walls
 * in ink. It is always shown on a light tile, so the colours are fixed.
 */
import { computeBounds } from "./geometry";
import { roomTints } from "./roomPalette";
import type { Plan } from "./types";

/** viewBox padding as a fraction of the plan's longest side. */
const PADDING_FRACTION = 0.06;
const INK = "#2a2250";

const round = (n: number) => Math.round(n * 10) / 10;

export function planThumbnailSvg(plan: Plan): string {
  const b = computeBounds(plan);
  const longest = Math.max(b.widthPx, b.heightPx, 1);
  const pad = longest * PADDING_FRACTION;
  const viewBox = [b.minX - pad, b.minY - pad, b.widthPx + 2 * pad, b.heightPx + 2 * pad]
    .map(round)
    .join(" ");

  const drawable = (plan.rooms || []).filter((r) => (r.polygon || []).length >= 3);
  const tints = roomTints(drawable);
  const rooms = drawable
    .map((r, i) => `<polygon fill="${tints[i]}" points="${r.polygon.map((p) => `${round(p.x)},${round(p.y)}`).join(" ")}"/>`)
    .join("");

  // Thickness is clamped to a minimum share of the drawing so thin walls do not
  // vanish when a big plan is shrunk to card size.
  const minStroke = longest / 90;
  const walls = plan.walls
    .map((w) => {
      const sw = round(Math.max(minStroke, w.thickness || 4));
      return `<line x1="${round(w.start.x)}" y1="${round(w.start.y)}" x2="${round(w.end.x)}" y2="${round(w.end.y)}" stroke-width="${sw}"/>`;
    })
    .join("");

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" preserveAspectRatio="xMidYMid meet">` +
    `<g stroke="none">${rooms}</g>` +
    `<g stroke="${INK}" stroke-linecap="round" fill="none">${walls}</g>` +
    `</svg>`
  );
}
