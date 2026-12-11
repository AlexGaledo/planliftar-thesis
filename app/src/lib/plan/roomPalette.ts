/**
 * One colour per room, shared by the 2D plan, the thumbnails and the 3D model
 * (floors and inside wall faces), so a yellow room is yellow everywhere.
 *
 * A known room type gets its own colour; unnamed or repeated types take the
 * next free one, so neighbouring rooms stay distinct for up to eight rooms.
 */
export const ROOM_TINTS = {
  sun: "#ffd75e",
  sky: "#a9e1ff",
  leaf: "#9be5b4",
  lilac: "#d9ccff",
  peach: "#ffc2b0",
  sand: "#f3dcae",
  aqua: "#9fe3dd",
  pink: "#ffc4e1",
} as const;

const BY_TYPE: Record<string, string> = {
  kitchen: ROOM_TINTS.sun,
  bathroom: ROOM_TINTS.sky,
  entry: ROOM_TINTS.leaf,
  bedroom: ROOM_TINTS.lilac,
  living_room: ROOM_TINTS.peach,
  storage: ROOM_TINTS.sand,
  garage: ROOM_TINTS.aqua,
};

/** Colours for a plan's rooms, in room order. */
export function roomTints(rooms: readonly { type?: string }[]): string[] {
  const all = Object.values(ROOM_TINTS);
  const used = new Set<string>();
  return rooms.map((room, i) => {
    const preferred = BY_TYPE[(room.type ?? "").toLowerCase()];
    const tint = preferred && !used.has(preferred) ? preferred : (all.find((c) => !used.has(c)) ?? all[i % all.length]);
    used.add(tint);
    return tint;
  });
}
