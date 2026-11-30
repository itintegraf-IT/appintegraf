import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/db";
import { recordMaketyFileEvent } from "@/lib/makety-file-events";
import {
  MAKETY_FILE_MODULE,
  MAKETY_MAX_BYTES,
  MAKETY_MAX_MB,
} from "@/lib/makety-files";

/**
 * Uloží buffer na disk + `file_uploads` (server-only).
 * Nesmí se importovat z client komponent — obsahuje fs/DB.
 */
export async function saveMaketyFileFromBuffer(params: {
  maketaId: number;
  uploadedBy: number;
  documentType: string;
  originalFilename: string;
  content: Buffer;
  mimeType?: string;
}): Promise<{
  id: number;
  original_filename: string;
  file_path: string;
  file_size: number;
}> {
  if (params.content.length > MAKETY_MAX_BYTES) {
    throw new Error(`Soubor je větší než ${MAKETY_MAX_MB} MB`);
  }

  const uploadDir = path.join(process.cwd(), "public", "uploads", "makety");
  await mkdir(uploadDir, { recursive: true });

  const ext = path.extname(params.originalFilename) || ".pdf";
  const safeName = `${Date.now()}_${Math.random().toString(36).slice(2, 12)}${ext}`;
  const diskPath = path.join(uploadDir, safeName);
  const webPath = `/uploads/makety/${safeName}`;

  await writeFile(diskPath, params.content);

  const mime = (params.mimeType || "application/pdf").slice(0, 100);
  const row = await prisma.file_uploads.create({
    data: {
      filename: safeName,
      original_filename: params.originalFilename.slice(0, 250),
      file_path: webPath,
      file_size: params.content.length,
      mime_type: mime,
      module: MAKETY_FILE_MODULE,
      document_type: params.documentType.slice(0, 30),
      record_id: params.maketaId,
      uploaded_by: params.uploadedBy,
      is_public: false,
    },
  });

  await recordMaketyFileEvent({
    maketaId: params.maketaId,
    fileId: row.id,
    eventType: "uploaded",
    userId: params.uploadedBy,
    meta: {
      filename: row.original_filename,
      document_type: params.documentType,
      file_size: row.file_size,
      source: "client_softproof_reject",
    },
  });

  return {
    id: row.id,
    original_filename: row.original_filename,
    file_path: row.file_path,
    file_size: row.file_size,
  };
}
