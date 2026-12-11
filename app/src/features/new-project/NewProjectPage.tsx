/**
 * New plan: three ways in.
 *  1. Take or pick a picture -> analysis job, nothing typed.
 *  2. Import a plan JSON file -> saved straight away (no server needed).
 *  3. Add a bundled example.
 */
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { NavIcon } from "@/app/NavIcon";
import { Dialog } from "@/components/Dialog";
import { Steps } from "@/components/Steps";
import { createProject } from "@/lib/db/projects";
import { SAMPLES, fetchSample } from "@/lib/db/samples";
import { parsePlan, type RawPlan } from "@/lib/plan";
import { ImageUploadForm } from "./ImageUploadForm";
import { ServerStatus } from "./ServerStatus";
import styles from "./newProject.module.css";

/** Plan files over this size are almost certainly not plans (largest sample: 60 KB). */
const MAX_JSON_BYTES = 10 * 1024 * 1024;

export function NewProjectPage() {
  const navigate = useNavigate();
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [busySample, setBusySample] = useState<string | null>(null);
  const [examples, setExamples] = useState(false);
  const jsonRef = useRef<HTMLInputElement>(null);

  async function importJson(file: File) {
    setJsonError(null);
    if (file.size > MAX_JSON_BYTES) {
      setJsonError(`"${file.name}" is larger than 10 MB, which is too big for a plan file.`);
      return;
    }
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch (e) {
      setJsonError(`"${file.name}" is not valid JSON: ${(e as Error).message}`);
      return;
    }
    try {
      parsePlan(data); // validate only; the raw form is what gets stored
      const project = await createProject({
        name: file.name.replace(/\.json$/i, ""),
        plan: data as RawPlan,
        origin: "import",
      });
      navigate(`/projects/${project.id}`);
    } catch (e) {
      setJsonError(`"${file.name}": ${(e as Error).message}`);
    }
  }

  async function addSample(id: string, name: string) {
    setBusySample(id);
    try {
      const plan = await fetchSample(id);
      const project = await createProject({ name, plan, origin: "sample", sampleId: id });
      navigate(`/projects/${project.id}`);
    } catch (e) {
      setJsonError((e as Error).message);
      setBusySample(null);
      setExamples(false);
    }
  }

  return (
    <div className="page page-narrow">
      <header className="topbar">
        <Link className="btn btn-round" to="/" aria-label="Back to your places">
          <NavIcon name="back" />
        </Link>
        <Steps done={1} />
        <span />
      </header>

      <div>
        <h1>Snap your floor plan</h1>
        <p className="muted">Keep the whole page inside the corners.</p>
      </div>

      <ServerStatus />
      <ImageUploadForm
        example={
          <button className={styles.side} type="button" onClick={() => setExamples(true)}>
            <NavIcon name="home" size={28} />
            Example
          </button>
        }
      />

      <button className="btn-link" type="button" onClick={() => jsonRef.current?.click()}>
        Open a plan file (.json)
      </button>
      <input
        ref={jsonRef}
        id="json-input"
        className="visually-hidden"
        type="file"
        tabIndex={-1}
        accept=".json,application/json"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // so picking the same file again still fires change
          if (file) void importJson(file);
        }}
      />
      {jsonError && (
        <p className="notice notice-error" role="alert">
          {jsonError}
        </p>
      )}

      <Dialog open={examples} title="Try an example" onClose={() => setExamples(false)}>
        <ul className={styles.samples}>
          {SAMPLES.map((s) => (
            <li key={s.id}>
              <div>
                <strong>{s.name}</strong>
                <p className="small muted">{s.description}</p>
              </div>
              <button
                className="btn"
                type="button"
                disabled={busySample !== null}
                onClick={() => void addSample(s.id, s.name)}
                aria-label={`Add example: ${s.name}`}
              >
                {busySample === s.id ? "Adding…" : "Add"}
              </button>
            </li>
          ))}
        </ul>
        <button className="btn btn-quiet" type="button" onClick={() => setExamples(false)}>
          Close
        </button>
      </Dialog>
    </div>
  );
}
