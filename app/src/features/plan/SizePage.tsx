/**
 * "One tap for size": preselect a detected door, tap its width, done. No width
 * is preselected: a guess must never be saved as a measurement. Without a
 * usable door the user taps any wall and types its length. Skippable; the size
 * then stays marked as estimated.
 */
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { NavIcon } from "@/app/NavIcon";
import { Steps } from "@/components/Steps";
import { useObjectUrl } from "@/hooks/useObjectUrl";
import type { Project } from "@/lib/db/db";
import type { PreparedPlan } from "@/lib/db/hooks";
import { setProjectScale } from "@/lib/db/projects";
import {
  DOOR_CHOICES_CM,
  DOOR_CHOICES_IN,
  defaultDoor,
  doorCandidates,
  formatFootprint,
  fromDisplayLength,
  longestSidePx,
  scaleFromLength,
  unitSuffix,
  wallLengthPx,
} from "@/lib/plan";
import { useSettings } from "@/stores/settings";
import { wallKey } from "./labels";
import { PlanOverlay } from "./PlanOverlay";
import { ProjectGate } from "./ProjectGate";
import styles from "./plan.module.css";

export function SizePage() {
  return <ProjectGate>{(ctx) => <SizeView {...ctx} />}</ProjectGate>;
}

const parse = (text: string) => Number(text.replace(",", "."));

function SizeView({ project, prepared }: { project: Project; prepared: PreparedPlan }) {
  const { plan, bounds } = prepared;
  const units = useSettings((s) => s.units);
  const navigate = useNavigate();
  // A demo result's plan does not belong to the picture, so do not overlay them.
  const imageUrl = useObjectUrl(project.demo ? undefined : project.sourceImage);

  const doors = useMemo(() => doorCandidates(plan), [plan]);
  const choices =
    units === "imperial"
      ? DOOR_CHOICES_IN.map((n) => ({ label: `${n} in`, metres: n * 0.0254 }))
      : DOOR_CHOICES_CM.map((n) => ({ label: `${n} cm`, metres: n / 100 }));

  const [useWall, setUseWall] = useState(false);
  const byWall = useWall || doors.length === 0;
  const [doorId, setDoorId] = useState(() => defaultDoor(doors)?.id ?? null);
  const [chip, setChip] = useState<number | null>(null);
  const [typing, setTyping] = useState(false);
  const [doorText, setDoorText] = useState("");
  const [wallId, setWallId] = useState<string | null>(null);
  const [wallText, setWallText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const longestPx = longestSidePx(bounds);
  // Walls the app added to close gaps are tiny and not on the paper: never a reference.
  const walls = plan.walls.flatMap((w, i) => (w.generated ? [] : [{ id: wallKey(w, i), px: wallLengthPx(w) }]));
  const door = doors.find((d) => d.id === doorId) ?? null;
  const wall = walls.find((w) => w.id === wallId) ?? null;

  // Typed door widths are in cm or inches, like the chips; walls in m or ft.
  const typedDoor = units === "imperial" ? parse(doorText) * 0.0254 : parse(doorText) / 100;
  const metres = byWall ? fromDisplayLength(parse(wallText), units) : typing ? typedDoor : chip === null ? Number.NaN : choices[chip].metres;
  const refPx = byWall ? wall?.px : door?.widthPx;
  const ppm = refPx && metres > 0 ? scaleFromLength(refPx, metres, longestPx) : null;

  const open = () => navigate(`/projects/${project.id}`, { replace: true, state: { fresh: true } });

  async function save() {
    if (!ppm) {
      setError(byWall ? "Tap a wall, then type how long it really is." : "Pick or type the door's width first.");
      return;
    }
    await setProjectScale(project.id, ppm, {
      kind: byWall ? "wall" : "door",
      wallId: (byWall ? wallId : doorId) ?? undefined,
      meters: metres,
    });
    open();
  }

  return (
    <div className="page page-narrow">
      <header className="topbar">
        <Link className="btn btn-round" to={`/projects/${project.id}`} aria-label="Back to the plan">
          <NavIcon name="back" />
        </Link>
        <Steps done={2} />
        <span />
      </header>

      <div>
        <h1>{byWall ? "How long is one wall?" : "How wide is this door?"}</h1>
        <p className="muted">
          {byWall ? "Tap any wall you know, then type its length." : doors.length > 1 ? "Tap its width below. You can tap another door first." : "We found this door. Tap its width below."}
        </p>
      </div>

      {project.demo && <p className="notice notice-warn small">Demo mode: this is a sample plan, not your picture.</p>}

      <PlanOverlay
        plan={plan}
        imageUrl={imageUrl}
        tools={false}
        selectedWallId={byWall ? wallId : null}
        onSelectWall={byWall ? setWallId : undefined}
        doors={doors}
        selectedDoorId={doorId}
        onSelectDoor={byWall ? undefined : setDoorId}
      />

      {byWall ? (
        <div className="stack">
          <div className="field">
            <label htmlFor="size-wall">Wall</label>
            <select id="size-wall" className="select" value={wallId ?? ""} onChange={(e) => setWallId(e.target.value)}>
              <option value="" disabled>
                Tap a wall, or pick one
              </option>
              {[...walls]
                .sort((a, b) => b.px - a.px)
                .map((w, i) => (
                  <option key={w.id} value={w.id}>
                    {`Wall ${i + 1}${i === 0 ? " (longest)" : ""}`}
                  </option>
                ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="size-wall-length">Its real length</label>
            <div className="with-unit">
              <input id="size-wall-length" className="input" inputMode="decimal" value={wallText} onChange={(e) => setWallText(e.target.value)} />
              <span className="unit">{unitSuffix(units)}</span>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className={styles.chips} role="group" aria-label="Door width">
            {choices.map((c, i) => (
              <button
                key={c.label}
                type="button"
                className="btn"
                aria-pressed={!typing && chip === i}
                onClick={() => {
                  setChip(i);
                  setTyping(false);
                }}
              >
                {!typing && chip === i && <NavIcon name="check" size={18} />}
                {c.label}
              </button>
            ))}
          </div>
          {typing && (
            <div className="field">
              <label htmlFor="size-door-width">Door width</label>
              <div className="with-unit">
                <input id="size-door-width" className="input" inputMode="decimal" autoFocus value={doorText} onChange={(e) => setDoorText(e.target.value)} />
                <span className="unit">{units === "imperial" ? "in" : "cm"}</span>
              </div>
            </div>
          )}
        </>
      )}

      {ppm && (
        <p className="muted" role="status">
          Your place comes out about <strong>{formatFootprint(bounds.widthPx / ppm, bounds.heightPx / ppm, units)}</strong>.
        </p>
      )}
      {error && (
        <p className="notice notice-error" role="alert">
          {error}
        </p>
      )}

      <div className="stack">
        <button className="btn btn-primary btn-big" type="button" onClick={() => void save()}>
          Build my place
        </button>
        <div className="row" style={{ justifyContent: "center" }}>
          {!byWall && !typing && (
            <button className="btn-link" type="button" onClick={() => setTyping(true)}>
              Type another width
            </button>
          )}
          {doors.length > 0 && (
            <button className="btn-link" type="button" onClick={() => setUseWall(!useWall)}>
              {byWall ? "Use a door instead" : "Use a wall instead"}
            </button>
          )}
          <button className="btn-link" type="button" onClick={open}>
            Skip for now
          </button>
        </div>
      </div>
    </div>
  );
}
