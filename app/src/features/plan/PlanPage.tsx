/**
 * "Ready": the plan in colour and the ways into it. Anything adjustable lives
 * behind the pencil (EditPage).
 */
import { Link, useLocation } from "react-router-dom";
import { NavIcon } from "@/app/NavIcon";
import { Steps } from "@/components/Steps";
import type { Project } from "@/lib/db/db";
import type { PreparedPlan } from "@/lib/db/hooks";
import { formatFootprint } from "@/lib/plan";
import { useSettings } from "@/stores/settings";
import { PlanOverlay } from "./PlanOverlay";
import { ProjectGate } from "./ProjectGate";
import styles from "./plan.module.css";

export function PlanPage() {
  return <ProjectGate>{(ctx) => <ReadyView {...ctx} />}</ProjectGate>;
}

function ReadyView({ project, prepared }: { project: Project; prepared: PreparedPlan }) {
  const { plan, bounds } = prepared;
  const units = useSettings((s) => s.units);
  // Set by the snap -> size journey, so only a fresh plan gets the cheer.
  const fresh = !!(useLocation().state as { fresh?: boolean } | null)?.fresh;
  const rooms = plan.rooms?.length ?? 0;
  // A size is real once the user measured something or the file states its own scale.
  const estimated = !project.scaleReference && !(Number(plan.metadata?.pixel_to_meter_ratio) > 0);

  return (
    <div className="page page-narrow">
      <header className="topbar">
        <Link className="btn btn-round" to="/" aria-label="Back to your places">
          <NavIcon name="back" />
        </Link>
        {fresh ? <Steps done={3} /> : <span />}
        <Link className="btn btn-round" to={`/projects/${project.id}/edit`} aria-label="Edit plan">
          <NavIcon name="pencil" />
        </Link>
      </header>

      <div>
        <h1>{fresh ? `${project.name} is ready!` : project.name}</h1>
        <p className="muted">
          {rooms} {rooms === 1 ? "room" : "rooms"} · {formatFootprint(bounds.widthPx / project.ppm, bounds.heightPx / project.ppm, units)}
          {estimated && (
            <>
              {" "}
              (estimated) <Link to={`/projects/${project.id}/size`}>Set the real size</Link>
            </>
          )}
        </p>
      </div>

      {project.demo && (
        <p className="notice notice-warn">
          <span>
            <strong>Demo result.</strong> This is a sample plan, not read from the picture you added.
          </span>
        </p>
      )}

      <PlanOverlay plan={plan} imageUrl={null} tools={false} />

      <nav className="stack" aria-label="Open this plan as">
        <Link className="btn btn-primary btn-big" to={`/projects/${project.id}/ar`}>
          <NavIcon name="walk" />
          Walk inside
        </Link>
        <Link className="btn btn-sky btn-big" to={`/projects/${project.id}/3d`}>
          <NavIcon name="cube" />
          See it in 3D
        </Link>
        <Link className={`btn-link ${styles.centre}`} to={`/projects/${project.id}/map`}>
          Live map on a laptop
        </Link>
      </nav>
    </div>
  );
}
