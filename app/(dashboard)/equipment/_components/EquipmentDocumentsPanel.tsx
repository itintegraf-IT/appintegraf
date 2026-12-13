"use client";

import { useEffect, useState } from "react";
import { Download, FileText, Trash2, Upload } from "lucide-react";
import { equipmentFileUrl } from "@/lib/equipment/file-url";
import { Button, buttonClasses } from "./ui/Button";
import { Card } from "./ui/Card";
import { Label } from "./ui/Field";
import { Select } from "./ui/Select";
import {
  EQUIPMENT_ATTACHMENT_DOC_TYPES,
  equipmentAttachmentTypeLabel,
  type EquipmentAttachmentDocType,
} from "@/lib/equipment/upload";

type FileRow = {
  id: number;
  original_filename: string;
  document_type: string | null;
  mime_type: string | null;
  file_size: number | null;
  created_at: string;
  users?: { first_name: string; last_name: string } | null;
};

function formatBytes(n: number | null): string {
  if (n == null || n <= 0) return "";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function EquipmentDocumentsPanel({
  equipmentId,
  canWrite,
}: {
  equipmentId: number;
  canWrite: boolean;
}) {
  const [files, setFiles] = useState<FileRow[]>([]);
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [docType, setDocType] = useState<EquipmentAttachmentDocType>("invoice");

  const load = () => {
    fetch(`/api/equipment/${equipmentId}/photos?kind=attachment`)
      .then((r) => r.json())
      .then((d) => setFiles(d.files ?? []))
      .catch(() => setError("Chyba načtení dokumentů"));
  };

  useEffect(() => {
    load();
  }, [equipmentId]);

  const upload = async (list: FileList | null) => {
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
      setError(e instanceof Error ? e.message : "Chyba nahrání");
    } finally {
      setUploading(false);
    }
  };

  const remove = async (fileId: number, name: string) => {
    if (!confirm(`Smazat dokument „${name}"?`)) return;
    const res = await fetch(`/api/equipment/${equipmentId}/photos?fileId=${fileId}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d.error ?? "Chyba mazání");
      return;
    }
    load();
  };

  return (
    <Card title="Dokumenty">
      <p className="m-0 -mt-2 mb-3 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
        Faktury, dodací listy, záruční listy a další přílohy (PDF, obrázky, Word).
      </p>
      {error ? <p className="m-0 mb-2 text-[14px] leading-5 text-[var(--mj-danger)]">{error}</p> : null}

      {canWrite ? (
        <div className="mb-3 flex flex-wrap items-end gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Label htmlFor="equipment-doc-type">Typ dokumentu</Label>
            <div className="min-w-52">
              <Select
                id="equipment-doc-type"
                value={docType}
                onChange={(value) => setDocType(value as EquipmentAttachmentDocType)}
                options={EQUIPMENT_ATTACHMENT_DOC_TYPES.map((t) => ({ value: t.value, label: t.label }))}
              />
            </div>
          </div>
          <label className={buttonClasses({})}>
            <Upload className="h-4 w-4" aria-hidden />
            {uploading ? "Nahrávám…" : "Nahrát soubor"}
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,application/pdf,image/*"
              multiple
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                void upload(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      ) : null}

      {files.length === 0 ? (
        <p className="m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]">Zatím bez dokumentů.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {files.map((f) => (
            <li
              key={f.id}
              className="flex flex-wrap items-center gap-2.5 border-t border-[color:var(--mj-line)] py-2 last:border-b"
            >
              <FileText className="h-5 w-5 shrink-0 text-[var(--mj-ink-muted)]" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="m-0 truncate text-[14px] leading-5 font-bold text-[var(--mj-ink)]" title={f.original_filename}>
                  {f.original_filename}
                </p>
                <p className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">
                  {equipmentAttachmentTypeLabel(f.document_type)}
                  {f.file_size ? ` · ${formatBytes(f.file_size)}` : ""}
                  {f.users
                    ? ` · ${f.users.last_name} ${f.users.first_name}`
                    : ""}
                  {f.created_at
                    ? ` · ${new Date(f.created_at).toLocaleDateString("cs-CZ")}`
                    : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <a
                  href={equipmentFileUrl(equipmentId, f.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonClasses({ variant: "ghost", size: "sm" })}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden />
                  Otevřít
                </a>
                {canWrite ? (
                  <Button variant="danger" size="sm" onClick={() => void remove(f.id, f.original_filename)}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    Smazat
                  </Button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
