"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Loader2, Mail, Trash2, Upload } from "lucide-react";

export type EmailApprovalFileRow = {
  id: number;
  original_filename: string;
  file_size: number;
  mime_type: string;
  created_at: string;
  uploaded_by: number;
  users: { first_name: string; last_name: string } | null;
};

type Props = {
  productId: number;
  canWrite?: boolean;
  currentUserId?: number;
  isAdmin?: boolean;
  /** Po nahrání (stav schválení / interní poznámka). */
  onProductMetaChange?: (meta: {
    approval_status?: string | null;
    approval_date?: string | null;
    internal_note?: string | null;
  }) => void;
};

function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function ProductEmailApprovalsPanel({
  productId,
  canWrite = false,
  currentUserId,
  isAdmin = false,
  onProductMetaChange,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<EmailApprovalFileRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [markApproved, setMarkApproved] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/iml/products/${productId}/email-approvals`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFiles([]);
        setError(data.error ?? "Nepodařilo se načíst přílohy.");
        return;
      }
      setFiles(Array.isArray(data.files) ? data.files : []);
    } catch {
      setError("Chyba při načítání.");
      setFiles([]);
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    void load();
  }, [load]);

  const canDelete = (f: EmailApprovalFileRow) =>
    canWrite && (isAdmin || f.uploaded_by === currentUserId);

  const upload = async (list: FileList | null) => {
    if (!list?.length || !canWrite) return;
    setUploading(true);
    setError("");
    try {
      for (const file of Array.from(list)) {
        const form = new FormData();
        form.set("file", file);
        if (note.trim()) form.set("note", note.trim());
        if (markApproved) form.set("mark_approved", "1");
        const res = await fetch(`/api/iml/products/${productId}/email-approvals`, {
          method: "POST",
          body: form,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error ?? `Nahrání „${file.name}“ selhalo.`);
          break;
        }
        if (data.product && onProductMetaChange) {
          onProductMetaChange(data.product);
        }
      }
      setNote("");
      await load();
    } catch {
      setError("Chyba při nahrávání.");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async (id: number) => {
    if (!confirm("Opravdu smazat tuto e-mailovou přílohu?")) return;
    setError("");
    try {
      const res = await fetch(`/api/iml/products/${productId}/email-approvals/${id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Smazání selhalo.");
        return;
      }
      setFiles((prev) => prev.filter((f) => f.id !== id));
    } catch {
      setError("Chyba při mazání.");
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold text-gray-800">
        <Mail className="h-4 w-4 text-red-600" />
        Schválení e-mailem
      </h3>
      <p className="mb-3 text-xs text-gray-500">
        Klienti, kteří neschvalují v systému — uložte .msg / .eml a volitelně poznámku. Lze
        automaticky nastavit stav schválení na „máme“.
      </p>

      {canWrite && (
        <div className="mb-4 space-y-3 rounded-lg border border-dashed border-gray-300 bg-gray-50 p-3">
          <label className="block text-sm">
            <span className="mb-1 block text-gray-600">Poznámka k schválení (volitelné)</span>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="např. schváleno mailem od p. Nováka, bez připomínek"
              disabled={uploading}
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={markApproved}
              onChange={(e) => setMarkApproved(e.target.checked)}
              disabled={uploading}
            />
            Nastavit stav schválení na „máme“ (a datum, pokud chybí)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={inputRef}
              type="file"
              accept=".msg,.eml,message/rfc822,application/vnd.ms-outlook"
              multiple
              className="sr-only"
              onChange={(e) => void upload(e.target.files)}
              disabled={uploading}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              Nahrát .msg / .eml
            </button>
            <span className="text-xs text-gray-500">max. 20 MB / soubor</span>
          </div>
        </div>
      )}

      {error && (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-500">Načítání…</p>
      ) : files.length === 0 ? (
        <p className="text-sm text-gray-500">Zatím žádné e-mailové schválení.</p>
      ) : (
        <ul className="space-y-2">
          {files.map((f) => {
            const uploader = f.users
              ? `${f.users.first_name} ${f.users.last_name}`.trim()
              : null;
            return (
              <li
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-gray-400" />
                  <div className="min-w-0">
                    <a
                      href={`/api/iml/products/${productId}/email-approvals/${f.id}`}
                      className="truncate font-medium text-red-700 hover:underline"
                    >
                      {f.original_filename}
                    </a>
                    <p className="text-xs text-gray-500">
                      {formatSize(f.file_size)}
                      {uploader ? ` · ${uploader}` : ""}
                      {" · "}
                      {new Date(f.created_at).toLocaleString("cs-CZ")}
                    </p>
                  </div>
                </div>
                {canDelete(f) && (
                  <button
                    type="button"
                    onClick={() => void remove(f.id)}
                    className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Smazat
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
