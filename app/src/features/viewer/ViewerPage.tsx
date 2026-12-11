/**
 * 3D viewer: the extruded plan with orbit controls, coloured rooms, a
 * dollhouse / top switch and a see-through option.
 *
 * Built with @react-three/fiber (React renderer for three.js: the scene is
 * written as JSX) and drei (ready-made helpers like OrbitControls and Html).
 * The geometry itself comes from the same buildFloorplanGroup() the AR session
 * uses, so what you see here is exactly what you walk in AR.
 */
import { Canvas } from "@react-three/fiber";
import { useState } from "react";
import { Link } from "react-router-dom";
import { NavIcon } from "@/app/NavIcon";
import { Dialog } from "@/components/Dialog";
import type { Project } from "@/lib/db/db";
import type { PreparedPlan } from "@/lib/db/hooks";
import { formatFootprint } from "@/lib/plan";
import { downloadBlob, planToGlb, safeFilename } from "@/lib/three/exportGlb";
import { useSettings } from "@/stores/settings";
import { ProjectGate } from "../plan/ProjectGate";
import { FloorplanScene, type ViewMode } from "./FloorplanScene";
import styles from "./viewer.module.css";

export function ViewerPage() {
  return <ProjectGate>{(ctx) => <Viewer {...ctx} />}</ProjectGate>;
}

/** WebGL is missing in some locked-down browsers and VMs; say so instead of a blank box. */
function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function Viewer({ project, prepared }: { project: Project; prepared: PreparedPlan }) {
  const units = useSettings((s) => s.units);
  const [showLabels, setShowLabels] = useState(true);
  const [seeThrough, setSeeThrough] = useState(false);
  const [view, setView] = useState<ViewMode>("dollhouse");
  const [resetCount, setResetCount] = useState(0);
  const [menu, setMenu] = useState(false);
  const [exportState, setExportState] = useState<"idle" | "busy" | string>("idle");
  const [webgl] = useState(hasWebGL);
  const { plan, bounds } = prepared;

  async function exportGlb() {
    setExportState("busy");
    try {
      const blob = await planToGlb(plan, { ppm: project.ppm, wallHeightM: project.wallHeightM });
      downloadBlob(blob, safeFilename(project.name, "glb"));
      setExportState("idle");
    } catch (e) {
      setExportState((e as Error).message);
    }
  }

  return (
    <div className={styles.page}>
      <header className="topbar">
        <Link className="btn btn-round" to={`/projects/${project.id}`} aria-label="Back to the plan">
          <NavIcon name="back" />
        </Link>
        <h1>{project.name}</h1>
        <button className="btn btn-round" type="button" aria-label="More options" onClick={() => setMenu(true)}>
          <NavIcon name="more" />
        </button>
      </header>
      {exportState !== "idle" && exportState !== "busy" && (
        <p className="notice notice-error small" role="alert">
          Export failed: {exportState}
        </p>
      )}

      <div className={styles.stage}>
        {webgl ? (
          <Canvas
            camera={{ fov: 45, near: 0.05, far: 2000, position: [0, 10, 10] }}
            dpr={[1, 2]}
            aria-label={`3D model of ${project.name}, ${formatFootprint(bounds.widthPx / project.ppm, bounds.heightPx / project.ppm, units)}. Drag to turn, pinch or scroll to zoom.`}
            role="img"
          >
            <FloorplanScene
              plan={plan}
              ppm={project.ppm}
              wallHeightM={project.wallHeightM}
              showLabels={showLabels}
              wallOpacity={seeThrough ? 0.35 : 1}
              view={view}
              resetCount={resetCount}
            />
          </Canvas>
        ) : (
          <div className="notice notice-error" role="alert">
            <strong>This browser cannot draw 3D.</strong>
            <span>WebGL is turned off or unavailable. Try Chrome or Safari, or enable hardware acceleration.</span>
          </div>
        )}
        <div className={styles.floating}>
          <button className="btn btn-round" type="button" aria-label="Reset view" onClick={() => setResetCount((n) => n + 1)}>
            <NavIcon name="turn" />
          </button>
          <button
            className={`btn btn-round ${seeThrough ? styles.on : ""}`}
            type="button"
            aria-label="See-through walls"
            aria-pressed={seeThrough}
            onClick={() => setSeeThrough(!seeThrough)}
          >
            <NavIcon name="cube" />
          </button>
        </div>
      </div>

      <div className="seg" role="group" aria-label="View">
        <button type="button" aria-pressed={view === "dollhouse"} onClick={() => setView("dollhouse")}>
          Dollhouse
        </button>
        <button type="button" aria-pressed={view === "top"} onClick={() => setView("top")}>
          Top view
        </button>
      </div>
      <Link className="btn btn-primary btn-big" to={`/projects/${project.id}/ar`}>
        <NavIcon name="walk" />
        Walk inside
      </Link>

      <Dialog open={menu} title="3D options" onClose={() => setMenu(false)}>
        <label className="check">
          <input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} />
          <span>Room names</span>
        </label>
        <button className="btn" type="button" onClick={() => void exportGlb()} disabled={exportState === "busy"}>
          {exportState === "busy" ? "Exporting…" : "Save 3D file (.glb)"}
        </button>
        <button className="btn btn-quiet" type="button" data-autofocus onClick={() => setMenu(false)}>
          Done
        </button>
      </Dialog>
    </div>
  );
}
