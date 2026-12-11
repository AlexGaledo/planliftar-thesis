/**
 * Coloured rooms in 3D. Each inside wall face takes the colour of the room it
 * looks into, outside faces take one neutral lilac, and floors take the room's
 * colour. Colours are baked as vertex colours, so the viewer, AR and the GLB
 * export all show them with one wall material and one floor material.
 *
 * A long wall can border several rooms, so each side is sampled along its
 * length and the box is split where the room changes.
 */
import * as THREE from "three";
import { boundsCenter, computeBounds, planToLocal } from "@/lib/plan/geometry";
import { roomTints } from "@/lib/plan/roomPalette";
import { pointInPolygon } from "@/lib/plan/sizing";
import type { Plan, PlanPoint } from "@/lib/plan/types";
import type { BoxSpec } from "./wallLayout";

export const OUTSIDE_COLOR = "#c9b9f5";
export const WALL_TOP_COLOR = "#7a6bb5";
/** Floors are a touch deeper than their walls, so the two stay apart. */
const FLOOR_SHADE = 0.82;
/** Lit 3D surfaces wash pastels out, so the paint is pushed toward its square. */
const DEEPEN = 0.65;
/** How far beyond a wall face to look for a room, metres. Outlines can stop short. */
const PROBES_M = [0.08, 0.25];
const SAMPLE_M = 0.1;
/** Shorter colour stretches are outline noise (corners, gaps between rooms). */
const MIN_RUN_M = 0.25;

export interface RoomPaint {
  /** colour per drawable room, in plan room order */
  tints: string[];
  /** index of the room containing a local-metre point, or -1 */
  roomAt(x: number, z: number): number;
}

export function roomPaint(plan: Plan, ppm: number): RoomPaint {
  const center = boundsCenter(computeBounds(plan));
  const rooms = (plan.rooms ?? []).filter((r) => r.polygon && r.polygon.length >= 3);
  const outlines: PlanPoint[][] = rooms.map((r) =>
    r.polygon.map((p) => {
      const l = planToLocal(p.x, p.y, center, ppm);
      return { x: l.x, y: l.z };
    }),
  );
  return {
    tints: roomTints(rooms),
    roomAt: (x, z) => outlines.findIndex((outline) => pointInPolygon({ x, y: z }, outline)),
  };
}

/** The 3D version of a room's 2D tint: same hue, more body. */
export function paintColor(tint: string): THREE.Color {
  const c = new THREE.Color(tint);
  return c.lerp(c.clone().multiply(c), DEEPEN);
}

export function floorColor(tint: string): THREE.Color {
  return paintColor(tint).multiplyScalar(FLOOR_SHADE);
}

/** Merge stretches shorter than `min` samples into their neighbour. */
function smooth(samples: number[], min: number): number[] {
  const out = [...samples];
  let start = 0;
  for (let i = 1; i <= out.length; i++) {
    if (i < out.length && out[i] === out[start]) continue;
    if (i - start < min && !(start === 0 && i === out.length)) {
      const fill = start > 0 ? out[start - 1] : out[i];
      out.fill(fill, start, i);
    }
    start = i;
  }
  return out;
}

/** The room seen from each side of a wall box, in stretches along its length. */
export function wallRuns(b: BoxSpec, paint: RoomPaint): { from: number; to: number; plus: number; minus: number }[] {
  const count = Math.max(1, Math.round(b.length / SAMPLE_M));
  const step = b.length / count;
  // The box's local +Z (length) and +X (a long face) axes, in world X/Z.
  const along = { x: Math.sin(b.yaw), z: Math.cos(b.yaw) };
  const across = { x: Math.cos(b.yaw), z: -Math.sin(b.yaw) };
  const side = (sign: 1 | -1) =>
    smooth(
      Array.from({ length: count }, (_, i) => {
        const s = -b.length / 2 + (i + 0.5) * step;
        for (const probe of PROBES_M) {
          const o = sign * (b.thickness / 2 + probe);
          const room = paint.roomAt(b.x + along.x * s + across.x * o, b.z + along.z * s + across.z * o);
          if (room >= 0) return room;
        }
        return -1;
      }),
      Math.round(MIN_RUN_M / SAMPLE_M),
    );
  const plus = side(1);
  const minus = side(-1);

  const runs: { from: number; to: number; plus: number; minus: number }[] = [];
  for (let i = 0; i < count; i++) {
    const last = runs[runs.length - 1];
    const to = -b.length / 2 + (i + 1) * step;
    if (last && last.plus === plus[i] && last.minus === minus[i]) last.to = to;
    else runs.push({ from: to - step, to, plus: plus[i], minus: minus[i] });
  }
  return runs;
}

/** One wall box as a non-indexed geometry with metre UVs and vertex colours. */
export function paintedWallGeometry(b: BoxSpec, paint: RoomPaint): THREE.BufferGeometry {
  const runs = wallRuns(b, paint);
  const indexed = new THREE.BoxGeometry(b.thickness, b.height, b.length, 1, 1, runs.length);
  // Move the evenly spaced segment edges onto the places where a room changes.
  const edges = [...runs.map((r) => r.from), b.length / 2];
  const p = indexed.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, edges[Math.round((p.getZ(i) / b.length + 0.5) * runs.length)]);
  const geom = indexed.toNonIndexed();
  indexed.dispose();

  const pos = geom.attributes.position as THREE.BufferAttribute;
  const normal = geom.attributes.normal as THREE.BufferAttribute;
  const uv = geom.attributes.uv as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const rooms = paint.tints.map(paintColor);
  const outside = new THREE.Color(OUTSIDE_COLOR);
  const top = new THREE.Color(WALL_TOP_COLOR);
  const colorOf = (room: number) => rooms[room] ?? outside;

  for (let tri = 0; tri < pos.count; tri += 3) {
    const nx = normal.getX(tri);
    const ny = normal.getY(tri);
    const z = (pos.getZ(tri) + pos.getZ(tri + 1) + pos.getZ(tri + 2)) / 3;
    const run = runs.find((r) => z <= r.to) ?? runs[runs.length - 1];
    const color = nx > 0.5 ? colorOf(run.plus) : nx < -0.5 ? colorOf(run.minus) : ny > 0.5 ? top : outside;
    for (let v = tri; v < tri + 3; v++) {
      color.toArray(colors, v * 3);
      // One texture tile per metre on every face (see scaleBoxUVs).
      if (Math.abs(nx) > 0.5) uv.setXY(v, pos.getZ(v), pos.getY(v));
      else if (Math.abs(ny) > 0.5) uv.setXY(v, pos.getX(v), pos.getZ(v));
      else uv.setXY(v, pos.getX(v), pos.getY(v));
    }
  }
  geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geom.applyMatrix4(
    new THREE.Matrix4().compose(
      new THREE.Vector3(b.x, b.y, b.z),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.yaw),
      new THREE.Vector3(1, 1, 1),
    ),
  );
  return geom;
}
