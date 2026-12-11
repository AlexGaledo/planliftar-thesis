/**
 * The viewfinder: take or pick a picture of a floor plan and it is sent
 * straight away. Nothing is typed; the plan is named "Home N" and the second
 * model's room check stays on.
 *
 * Two inputs on purpose: `capture="environment"` makes phones open the rear
 * camera directly (the shutter), while the plain input opens the gallery.
 * Desktop browsers ignore `capture`, so there the shutter opens the file picker.
 */
import { useMutation } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useNavigate } from "react-router-dom";
import { NavIcon } from "@/app/NavIcon";
import { ACCEPTED_IMAGE_TYPES, checkImageFile, usePlanApi } from "@/lib/api";
import { savePendingUpload } from "@/lib/db/pendingUploads";
import { nextHomeName } from "@/lib/db/projects";
import { UseDemoButton } from "./ServerStatus";
import styles from "./newProject.module.css";

const isTouch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;

export function ImageUploadForm({ example }: { example: ReactNode }) {
  const api = usePlanApi();
  const navigate = useNavigate();
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  // Object URL for the preview; revoked when the file changes to free memory.
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  const upload = useMutation({
    mutationFn: async (image: File) => {
      const { id } = await api.createJob(image, { use_cubicasa: true });
      await savePendingUpload(id, {
        name: await nextHomeName(),
        image,
        fileName: image.name,
        demo: api.kind === "demo",
      });
      return id;
    },
    onSuccess: (id) => navigate(`/new/job/${encodeURIComponent(id)}`),
  });

  function pick(f: File | undefined) {
    if (!f || upload.isPending) return;
    const problem = checkImageFile(f);
    setFileError(problem);
    setFile(problem ? null : f);
    upload.reset();
    if (!problem) upload.mutate(f);
  }

  const input = (id: string, ref: RefObject<HTMLInputElement>, accept: string, capture?: "environment") => (
    <input
      ref={ref}
      id={id}
      className="visually-hidden"
      type="file"
      tabIndex={-1}
      accept={accept}
      capture={capture}
      onChange={(e) => {
        pick(e.target.files?.[0]);
        e.target.value = ""; // so picking the same file again still fires change
      }}
    />
  );

  return (
    <div className="stack">
      <div className={styles.viewfinder} aria-busy={upload.isPending}>
        {previewUrl ? (
          <img src={previewUrl} alt={`Preview of ${file?.name}`} className={styles.preview} />
        ) : (
          <p>A flat, straight-on photo or scan works best. PNG, JPEG or WebP, up to 15 MB.</p>
        )}
        {upload.isPending && <p role="status">Sending your picture…</p>}
      </div>

      {fileError && (
        <p className="notice notice-error" role="alert">
          {fileError}
        </p>
      )}
      {upload.isError && (
        <div className="notice notice-error" role="alert">
          <span>{(upload.error as Error).message}</span>
          <span className="row">
            <button className="btn" type="button" onClick={() => file && upload.mutate(file)}>
              Try again
            </button>
            {api.kind !== "demo" && <UseDemoButton />}
          </span>
        </div>
      )}

      <div className={styles.shootRow}>
        <button className={styles.side} type="button" onClick={() => galleryRef.current?.click()}>
          <NavIcon name="image" size={28} />
          Photos
        </button>
        <button
          className={styles.shutter}
          type="button"
          disabled={upload.isPending}
          aria-label={isTouch ? "Take a photo" : "Choose a picture"}
          onClick={() => (isTouch ? cameraRef : galleryRef).current?.click()}
        />
        {example}
      </div>
      {input("image-input", galleryRef, ACCEPTED_IMAGE_TYPES.join(","))}
      {input("camera-input", cameraRef, "image/*", "environment")}
    </div>
  );
}
