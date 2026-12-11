/**
 * Line icons for navigation and round buttons: chunky rounded strokes, inline
 * SVG so there is no icon font to download and it works offline.
 */
const PATHS = {
  home: "M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  map: "M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14",
  learn: "M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1zM12 6v14",
  settings: "M4 7h10M18 7h2M4 17h4M12 17h8M14 5v4M8 15v4",
  back: "M15 5l-7 7 7 7",
  pencil: "M4 20l4-1 11-11-3-3L5 16z",
  image: "M4 5h16v14H4zM4 16l5-5 5 5 3-3 3 3",
  walk: "M13 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM12 9l-3 3-1 3M12 9l3 3 3 1M12 9l-1 6 3 3v4M11 15l-3 6",
  cube: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.500M12 12v9",
  turn: "M20 12a8 8 0 1 1-3-6.2M20 3v5h-5",
  check: "M5 13l4 4 10-11",
} as const;

export type NavIconName = keyof typeof PATHS;

export function NavIcon({ name, size = 24 }: { name: NavIconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === "more" ? 3.2 : 2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
