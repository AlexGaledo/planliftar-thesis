/**
 * One place in the library: a small coloured plan, its name, rooms and size,
 * and a "…" button for rename and delete.
 */
import { useMemo } from "react";
import { Link } from "react-router-dom";
import { NavIcon } from "@/app/NavIcon";
import { PlanDrawing } from "@/components/PlanDrawing";
import type { Project } from "@/lib/db/db";
import { computeBounds, formatFootprint, normalizePlan, planThumbnailSvg } from "@/lib/plan";
import { useSettings } from "@/stores/settings";
import styles from "./projects.module.css";

interface ProjectCardProps {
  project: Project;
  onMore: () => void;
}

export function ProjectCard({ project, onMore }: ProjectCardProps) {
  const units = useSettings((s) => s.units);
  // Normalisation is cheap (no gap closure). The picture is drawn here rather
  // than read from the record, so plans saved before the redesign get colours.
  const facts = useMemo(() => {
    const plan = normalizePlan(project.plan);
    const b = computeBounds(plan);
    return {
      size: formatFootprint(b.widthPx / project.ppm, b.heightPx / project.ppm, units),
      rooms: plan.rooms?.length ?? 0,
      picture: planThumbnailSvg(plan),
    };
  }, [project.plan, project.ppm, units]);

  return (
    <article className={styles.card}>
      <PlanDrawing svg={facts.picture} label="" className={styles.thumb} />
      <div className={styles.info}>
        <h2 className={styles.name}>
          {/* Stretched over the whole card, so any part of it opens the plan. */}
          <Link to={`/projects/${project.id}`} aria-label={`Open ${project.name}`}>
            {project.name}
          </Link>
        </h2>
        <p className="small muted">
          {facts.rooms} {facts.rooms === 1 ? "room" : "rooms"} · {facts.size}
        </p>
        {project.demo && <p className={styles.demo}>Demo result</p>}
      </div>
      <button type="button" className={`btn btn-quiet btn-icon ${styles.more}`} onClick={onMore} aria-label={`Rename or delete ${project.name}`}>
        <NavIcon name="more" />
      </button>
    </article>
  );
}
