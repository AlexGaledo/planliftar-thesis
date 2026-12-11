import { describe, expect, it } from "vitest";
import { loadSample } from "@/test/samples";
import { computeBounds, longestSidePx } from "./geometry";
import { preparePlan } from "./gapClosure";
import { roomTints } from "./roomPalette";
import { defaultDoor, doorCandidates, scaleFromLength } from "./sizing";
import { wallLengthPx } from "./geometry";

const prepared = (name: string) => preparePlan(loadSample(name));

describe("size from one door", () => {
  it("sample with doors: tapping its true width gives the sample's true scale", () => {
    // newri-reference states 0.01 m per px, so a door N px wide is N/100 m.
    const plan = prepared("newri-reference");
    const longestPx = longestSidePx(computeBounds(plan));
    const doors = doorCandidates(plan);
    expect(doors.length).toBeGreaterThan(0);
    const door = defaultDoor(doors)!;
    const ppm = scaleFromLength(door.widthPx, door.widthPx / 100, longestPx)!;
    expect(ppm).toBeCloseTo(100, 6);
    expect(longestPx / ppm).toBeCloseTo(7.9, 0);
  });

  it("preselects a normal door, so the default 90 cm chip lands close to the true size", () => {
    const plan = prepared("newri-reference");
    const longestPx = longestSidePx(computeBounds(plan));
    const door = defaultDoor(doorCandidates(plan))!;
    // The 35 px fragment must not be offered or picked.
    expect(doorCandidates(plan).every((d) => d.widthPx > 60)).toBe(true);
    const ppm = scaleFromLength(door.widthPx, 0.9, longestPx)!;
    expect(Math.abs(ppm - 100) / 100).toBeLessThan(0.05);
  });

  it("offers each doorway once", () => {
    const doors = doorCandidates(prepared("newri-reference"));
    for (const [i, d] of doors.entries()) {
      for (const other of doors.slice(i + 1)) {
        expect(Math.hypot(d.center.x - other.center.x, d.center.y - other.center.y)).toBeGreaterThan(5);
      }
    }
  });

  it("a wider chip means a bigger building", () => {
    const plan = prepared("newri-reference");
    const longestPx = longestSidePx(computeBounds(plan));
    const { widthPx } = defaultDoor(doorCandidates(plan))!;
    const sizes = [0.7, 0.8, 0.9].map((m) => longestPx / scaleFromLength(widthPx, m, longestPx)!);
    expect(sizes[0]).toBeLessThan(sizes[1]);
    expect(sizes[1]).toBeLessThan(sizes[2]);
  });
});

describe("size without a door", () => {
  it("sample with no doors: one wall's real length sets the scale", () => {
    const plan = prepared("bungalow");
    expect(doorCandidates(plan)).toEqual([]);
    expect(defaultDoor([])).toBeNull();
    const longestPx = longestSidePx(computeBounds(plan));
    const wall = plan.walls[0];
    const ppm = scaleFromLength(wallLengthPx(wall), wallLengthPx(wall) / 80, longestPx)!;
    expect(ppm).toBeCloseTo(80, 6);
  });

  it("clamps absurd input and rejects nonsense", () => {
    expect(scaleFromLength(10, 1000, 1000)).toBeCloseTo(1000 / 500);
    expect(scaleFromLength(10, 0, 1000)).toBeNull();
    expect(scaleFromLength(10, Number.NaN, 1000)).toBeNull();
  });
});

describe("room colours", () => {
  it("uses the type colour once and keeps up to eight rooms distinct", () => {
    const tints = roomTints([{ type: "bedroom" }, { type: "bedroom" }, {}, { type: "kitchen" }, {}, {}, {}, {}]);
    expect(new Set(tints).size).toBe(8);
    expect(tints[0]).toBe("#d9ccff");
  });
});
