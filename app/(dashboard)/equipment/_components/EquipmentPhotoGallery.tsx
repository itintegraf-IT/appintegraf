"use client";

import { useEffect, useState } from "react";
import { equipmentFileUrl } from "@/lib/equipment/file-url";
import { buttonClasses } from "./ui/Button";
import { Card } from "./ui/Card";

/** Lišta akcí přes fotku: tmavý podklad z barvy textu, světlý text (v tmavém režimu se prohodí, kontrast zůstane). */
const PHOTO_BAR =
  "absolute inset-x-0 bottom-0 flex gap-1 bg-[color-mix(in_srgb,var(--mj-ink)_70%,transparent)] p-1 text-[11px] leading-4 text-[var(--mj-surface-raised)]";
const PHOTO_BAR_BUTTON = "cursor-pointer border-0 bg-transparent px-1 font-bold text-inherit hover:underline";

type FileRow = {
  id: number;
  original_filename: string;
  document_type: string | null;
};

export function EquipmentPhotoGallery({
  equipmentId,
  canWrite,
}: {
  equipmentId: number;
  canWrite: boolean;
}) {
  const [files, setFiles] = useState<FileRow[]>([]);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);

  const load = () => {
    fetch(`/api/equipment/${equipmentId}/photos?kind=photo`)
      .then((r) => r.json())
      .then((d) => setFiles(d.files ?? []));
  };

  useEffect(() => {
    load();
  }, [equipmentId]);

  const upload = async (list: FileList | null, docType: string) => {
    if (!list?.length) return;
    setUploading(true);
    setError("");
    try {
      for (const file of Array.from(list)) {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("document_type", docType);
        const res = await fetch(`/api/equipment/${equipmentId}/photos`, {
          method: "POST",
          body: fd,
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          throw new Error(d.error ?? "Chyba nahrání");
        }
      }
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chyba");
    } finally {
      setUploading(false);
    }
  };

  const remove = async (fileId: number) => {
    if (!confirm("Smazat fotku?")) return;
    await fetch(`/api/equipment/${equipmentId}/photos?fileId=${fileId}`, {
      method: "DELETE",
    });
    load();
  };

  const setCover = async (fileId: number) => {
    await fetch(`/api/equipment/${equipmentId}/photos`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fileId }),
    });
    load();
  };

  const uploadButtons = canWrite ? (
    <>
      <label className={buttonClasses({ size: "sm" })}>
        {uploading ? "Nahrávám…" : "Vybrat soubory"}
        <input
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          disabled={uploading}
          onChange={(e) => void upload(e.target.files, "photo")}
        />
      </label>
      <label className={buttonClasses({ size: "sm" })}>
        Vyfotit
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          disabled={uploading}
          onChange={(e) => void upload(e.target.files, "photo")}
        />
      </label>
    </>
  ) : null;

  return (
    <Card title="Fotogalerie" actions={uploadButtons}>
      {error ? <p className="m-0 mb-2 text-[14px] leading-5 text-[var(--mj-danger)]">{error}</p> : null}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {files.map((f) => (
          <div
            key={f.id}
            className="relative overflow-hidden rounded-[var(--mj-radius-sm)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={equipmentFileUrl(equipmentId, f.id)} alt={f.original_filename} className="h-28 w-full object-cover" />
            {canWrite ? (
              <div className={PHOTO_BAR}>
                <button type="button" className={PHOTO_BAR_BUTTON} onClick={() => void setCover(f.id)}>
                  Hlavní
                </button>
                <button type="button" className={PHOTO_BAR_BUTTON} onClick={() => void remove(f.id)}>
                  Smazat
                </button>
              </div>
            ) : null}
            {f.document_type === "photo_cover" ? (
              <span className="absolute left-1 top-1 rounded-[var(--mj-radius-sm)] bg-[var(--mj-surface-raised)] px-1 text-[11px] leading-4 text-[var(--mj-warning)]">
                ★
              </span>
            ) : null}
          </div>
        ))}
      </div>
      {files.length === 0 ? (
        <p className="m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]">Zatím bez fotek.</p>
      ) : null}
    </Card>
  );
}
