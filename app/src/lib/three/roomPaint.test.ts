import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { loadSample } from "@/test/samples";
import { initialPpm, preparePlan, roomTints, type Plan } from "@/lib/plan";
import { buildFloorplanGroup, disposeGroup } from "./buildFloorplanGroup";
import { OUTSIDE_COLOR, paintColor, roomPaint, wallRuns } from "./roomPaint";
import { placeholderTheme } from "./surfaceTheme";

/** Two 2 x 3 m rooms side by side under one 4 m wall along their top. */
const twoRooms = {
  walls: [{ start: { x: 0, y: 0 }, end: { x: 400, y: 0 }, thickness: 10, height: 2.5 }],
  rooms: [
    { type: "kitchen", polygon: [{ x: 0, y: 5 }, { x: 200, y: 5 }, { x: 200, y: 305 }, { x: 0, y: 305 }] },
    { type: "bathroom", polygon: [{ x: 200, y: 5 }, { x: 400, y: 5 }, { x: 400, y: 305 }, { x: 200, y: 305 }] },
  ],
  _plan_ops_normalized: true,
} as unknown as Plan;

const hexes = (mesh: THREE.Mesh) => {
  const c = mesh.geometry.attributes.color;
  const out = new Set<string>();
  const color = new THREE.Color();
  for (let i = 0; i < c.count; i++) out.add(`#${color.fromBufferAttribute(c as THREE.BufferAttribute, i).getHexString()}`);
  return out;
};

describe("room paint", () => {
  it("splits a shared wall where the room changes, with outside on the far side", () => {
    const paint = roomPaint(twoRooms, 100);
    // The wall runs along local X: centre (0, 1.525), length 4 m, +X face looks to -Z... see runs.
    const runs = wallRuns({ kind: "wall", x: 0, y: 1.25, z: 1.525, thickness: 0.1, height: 2.5, length: 4, yaw: Math.PI / 2 }, paint);
    expect(runs).toHaveLength(2);
    const inside = runs.map((r) => Math.max(r.plus, r.minus));
    const outside = runs.map((r) => Math.min(r.plus, r.minus));
    expect(inside).toEqual([0, 1]);
    expect(outside).toEqual([-1, -1]);
    expect(runs[0].to).toBeCloseTo(0, 5);
  });

  it("shows both room colours and the outside lilac on that wall", () => {
    const model = buildFloorplanGroup(twoRooms, { ppm: 100, wallHeightM: 2.5, paintRooms: true, theme: placeholderTheme });
    const walls = model.group.getObjectByName("walls") as THREE.Mesh;
    const [kitchen, bath] = roomTints(twoRooms.rooms!).map((t) => `#${paintColor(t).getHexString()}`);
    expect([...hexes(walls)]).toEqual(expect.arrayContaining([kitchen, bath, OUTSIDE_COLOR]));
    expect((walls.material as THREE.MeshStandardMaterial).vertexColors).toBe(true);
    disposeGroup(model.group);
  });

  it.each(["newri-reference", "bungalow", "cubicasa"])("%s: one wall mesh, one floor mesh, several room colours", (name) => {
    const raw = loadSample(name);
    const plan = preparePlan(raw);
    const model = buildFloorplanGroup(plan, { ppm: initialPpm(raw), wallHeightM: 2.5, includeRooms: true, paintRooms: true, theme: placeholderTheme });
    const walls = model.group.getObjectByName("walls") as THREE.Mesh;
    expect(walls.isMesh).toBe(true);
    const used = roomTints(plan.rooms!).filter((t) => hexes(walls).has(`#${paintColor(t).getHexString()}`));
    expect(new Set(used).size).toBeGreaterThanOrEqual(3);
    expect(model.group.getObjectByName("rooms")!.children).toHaveLength(1);
    disposeGroup(model.group);
  });

  it("AR (no floors) still paints the walls", () => {
    const raw = loadSample("newri-reference");
    const model = buildFloorplanGroup(preparePlan(raw), { ppm: initialPpm(raw), wallHeightM: 2.5, paintRooms: true, theme: placeholderTheme });
    expect(model.group.getObjectByName("rooms")).toBeUndefined();
    expect((model.group.getObjectByName("walls") as THREE.Mesh).geometry.attributes.color).toBeDefined();
    disposeGroup(model.group);
  });
});
