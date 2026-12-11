/**
 * Everything adjustable about one plan, out of the main journey: name, real
 * size and wall height, the layers over the source image, and downloads.
 */
import { useState } from "react";
import { Link } from "react-router-dom";
import { NavIcon } from "@/app/NavIcon";
import { useObjectUrl } from "@/hooks/useObjectUrl";
import type { Project } from "@/lib/db/db";
import type { PreparedPlan } from "@/lib/db/hooks";
import { renameProject } from "@/lib/db/projects";
import { downloadBlob, planToGlb, safeFilename } from "@/lib/three/exportGlb";
import { PlanOverlay } from "./PlanOverlay";
import { ProjectGate } from "./ProjectGate";
import { ScaleForm, type ScaleMode } from "./ScaleForm";
import styles from "./plan.module.css";

export function EditPage() {
  return <ProjectGate>{(ctx) => <EditView {...ctx} />}</ProjectGate>;
}

/** Notes the acceptance barrier attaches, in plain language. */
const NOTE_TEXT: Record<string, string> = {
  merged_rooms: "Some open-plan areas are kept as one room. The app never invents walls.",
  mitunet_only: "Only the wall finder ran; rooms were not double-checked.",
  synthetic_reference_plan: "A hand-drawn example plan, not read from a picture.",
};

function EditView({ project, prepared }: { project: Project; prepared: PreparedPlan }) {
  const { plan, bounds } = prepared;
  // A demo result's plan does not belong to the picture, so do not overlay them.
  const imageUrl = useObjectUrl(project.demo ? undefined : project.sourceImage);
  const [mode, setMode] = useState<ScaleMode>(project.scaleReference?.kind === "wall" ? "wall" : "longest");
  const [selectedWall, setSelectedWall] = useState<string | null>(
    project.scaleReference?.kind === "wall" ? (project.scaleReference.wallId ?? null) : null,
  );
  const [name, setName] = useState(project.name);
  const [nameMessage, setNameMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const notes = (plan.acceptance?.notes ?? []).filter((n) => NOTE_TEXT[n]);
  const filled = plan.walls.filter((w) => w.generated).length;

  async function exportGlb() {
    setExporting(true);
    setExportError(null);
    try {
      const blob = await planToGlb(plan, { ppm: project.ppm, wallHeightM: project.wallHeightM });
      downloadBlob(blob, safeFilename(project.name, "glb"));
    } catch (e) {
      setExportError((e as Error).message);
    } finally {
      setExporting(false);
    }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(project.plan, null, 2)], { type: "application/json" });
    downloadBlob(blob, safeFilename(project.name, "json"));
  }

  return (
    <div className="page">
      <header className="topbar">
        <Link className="btn btn-round" to={`/projects/${project.id}`} aria-label="Back to the plan">
          <NavIcon name="back" />
        </Link>
        <h1>Edit plan</h1>
        <span />
      </header>

      <p className="small muted">
        {plan.walls.length} walls{filled ? ` (${filled} small gaps closed)` : ""}
      </p>
      {notes.map((n) => (
        <p key={n} className="notice small">
          {NOTE_TEXT[n]}
        </p>
      ))}

      <div className={styles.layout}>
        <PlanOverlay
          plan={plan}
          imageUrl={imageUrl}
          selectedWallId={mode === "wall" ? selectedWall : null}
          onSelectWall={(id) => {
            setMode("wall");
            setSelectedWall(id);
          }}
        />
        <div className="stack">
          <form
            className="panel"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await renameProject(project.id, name);
                setNameMessage({ kind: "ok", text: "Name saved." });
              } catch (err) {
                setNameMessage({ kind: "error", text: (err as Error).message });
              }
            }}
          >
            <div className="field">
              <label htmlFor="plan-name">Name</label>
              <input id="plan-name" className="input" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            {nameMessage && (
              <p className={`notice small ${nameMessage.kind === "error" ? "notice-error" : "notice-live"}`} role={nameMessage.kind === "error" ? "alert" : "status"}>
                {nameMessage.text}
              </p>
            )}
            <button className="btn" type="submit">
              Save name
            </button>
          </form>
          <ScaleForm
            project={project}
            plan={plan}
            bounds={bounds}
            selectedWallId={selectedWall}
            mode={mode}
            onMode={setMode}
            onSelectWall={setSelectedWall}
          />
          <Link className="btn-link" to={`/projects/${project.id}/size`}>
            Measure with one tap instead
          </Link>
          <section className="panel" aria-labelledby="download-heading">
            <h2 id="download-heading">Download</h2>
            <p className="small muted">The 3D model uses metres, at the size set above.</p>
            <div className="row">
              <button className="btn" type="button" onClick={() => void exportGlb()} disabled={exporting}>
                {exporting ? "Building model…" : "3D model (.glb)"}
              </button>
              <button className="btn" type="button" onClick={exportJson}>
                Plan file (.json)
              </button>
            </div>
            {exportError && (
              <p className="notice notice-error small" role="alert">
                The model could not be exported: {exportError}
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
