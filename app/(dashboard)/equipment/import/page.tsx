"use client";

import { useCallback, useRef, useState } from "react";
import { ArrowLeft, FileSpreadsheet, Upload } from "lucide-react";
import { cn } from "@/lib/utils";
import { Alert } from "../_components/ui/Alert";
import { Button, ButtonLink } from "../_components/ui/Button";
import { Card } from "../_components/ui/Card";
import { Table, TBody, TD, TH, THead, TR } from "../_components/ui/Table";
import { SettingsPageHeader } from "../settings/_components/SettingsShell";

/*
 * Vzhled (Task 15, artboard Nastaveni): stránka je v menu nastavení (obal v `layout.tsx`), Zpět vede jako dřív
 * na přehled majetku. Jediná červená akce je Importovat nezařazený majetek, po dokončení importu odkaz
 * Zobrazit nezařazený majetek (tlačítko importu je pak zakázané).
 */

type Preview = {
  stats: {
    categoriesCreate: number;
    categoriesReuse: number;
    roomsCreate: number;
    roomsReuse: number;
    itemsCreate: number;
    itemsSkip: number;
  };
  categoriesToCreate: {
    name: string;
    code: string;
    responsibleLabel: string | null;
  }[];
  roomsToCreate: { code: string; name: string }[];
  itemsSample: {
    assetTag: string;
    name: string;
    categoryName: string;
    quantity: number;
    year: number | null;
    location: string | null;
  }[];
  itemsToSkipSample: { assetTag: string; name: string; reason: string }[];
  warnings: string[];
  errors: string[];
  blocked: boolean;
};

type CommitResult = {
  categoriesCreated: number;
  roomsCreated: number;
  itemsCreated: number;
  itemsSkipped: number;
  warnings: string[];
};

export default function EquipmentImportClient() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState<"preview" | "commit" | null>(null);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [result, setResult] = useState<CommitResult | null>(null);

  const reset = () => {
    setPreview(null);
    setResult(null);
    setError("");
  };

  const onFile = (f: File | undefined) => {
    if (!f) return;
    const lower = f.name.toLowerCase();
    if (!lower.endsWith(".xlsx") && !lower.endsWith(".xls")) {
      setError("Povolené formáty: .xlsx, .xls");
      return;
    }
    setFile(f);
    reset();
  };

  const send = useCallback(
    async (url: string, mode: "preview" | "commit") => {
      if (!file) {
        setError("Vyberte soubor Excel");
        return;
      }
      setError("");
      setLoading(mode);
      try {
        const body = new FormData();
        body.append("file", file);
        const res = await fetch(url, { method: "POST", body });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(typeof data.error === "string" ? data.error : "Požadavek selhal");
          return;
        }
        if (mode === "preview") {
          setPreview(data as Preview);
          setResult(null);
        } else {
          setResult(data as CommitResult);
        }
      } catch {
        setError("Nepodařilo se spojit se serverem");
      } finally {
        setLoading(null);
      }
    },
    [file]
  );

  return (
    <>
      <SettingsPageHeader
        crumb="Import z Excelu"
        title="Import majetku z Excelu"
        subtitle="Záložky majetek, kategorie a místnosti. Položky vzniknou jako nezařazené (bez místnosti), původní umístění se uloží jako nápověda pro inventuru."
        actions={
          <ButtonLink href="/equipment">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Zpět
          </ButtonLink>
        }
      />

      {error ? <Alert tone="danger">{error}</Alert> : null}

      {result ? (
        <Alert tone="success" title="Import dokončen.">
          <ul className="m-0 mt-2 list-inside list-disc p-0 tabular-nums">
            <li>Skupiny: {result.categoriesCreated}</li>
            <li>Místnosti: {result.roomsCreated}</li>
            <li>Položky (nezařazené): {result.itemsCreated}</li>
            <li>Přeskočeno (už existuje): {result.itemsSkipped}</li>
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <ButtonLink href="/equipment?scope=all&unassigned=1" variant="primary">
              Zobrazit nezařazený majetek
            </ButtonLink>
            <ButtonLink href="/equipment?scope=all">Celý seznam</ButtonLink>
          </div>
        </Alert>
      ) : null}

      <div
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          onFile(e.dataTransfer.files?.[0]);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        className={cn(
          "rounded-[var(--mj-radius-lg)] border-2 border-dashed p-8 text-center text-[var(--mj-ink)] transition-colors duration-[120ms] motion-reduce:transition-none",
          dragOver
            ? "border-[color:var(--mj-ink)] bg-[var(--mj-surface-sunken)]"
            : "border-[color:var(--mj-line-strong)] bg-[var(--mj-surface-raised)] hover:border-[color:var(--mj-ink-muted)]",
        )}
      >
        <FileSpreadsheet className="mx-auto mb-2 h-10 w-10 text-[var(--mj-ink-muted)]" aria-hidden />
        <p className="m-0 mb-2 text-[14px] leading-5 font-bold">Přetáhněte soubor sem nebo klikněte pro výběr</p>
        <p className="m-0 mb-4 text-[12px] leading-4 text-[var(--mj-ink-muted)]">Excel .xlsx / .xls (vzor: Podklady pro inventuru majetku)</p>
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
        <Button onClick={() => fileInputRef.current?.click()}>Vybrat soubor</Button>
        {file ? (
          <p className="m-0 mt-2 text-[14px] leading-5 [overflow-wrap:anywhere]">
            <strong>{file.name}</strong>
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button disabled={!file || loading != null} onClick={() => send("/api/equipment/import/preview", "preview")}>
          {loading === "preview" ? "Načítám náhled…" : "Náhled"}
        </Button>
        {/* Po dokončení importu je tlačítko zakázané a červená patří odkazu Zobrazit nezařazený majetek. */}
        <Button
          variant={result ? "secondary" : "primary"}
          disabled={!file || !preview || preview.blocked || loading != null || !!result}
          onClick={() => send("/api/equipment/import", "commit")}
        >
          <Upload className="h-4 w-4" aria-hidden />
          {loading === "commit" ? "Importuji…" : "Importovat nezařazený majetek"}
        </Button>
      </div>

      {preview ? (
        <div className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat
              label="Položky k založení"
              value={preview.stats.itemsCreate}
              hint={`přeskočit ${preview.stats.itemsSkip}`}
            />
            <Stat
              label="Skupiny"
              value={preview.stats.categoriesCreate}
              hint={`už existuje ${preview.stats.categoriesReuse}`}
            />
            <Stat
              label="Místnosti (číselník)"
              value={preview.stats.roomsCreate}
              hint={`už existuje ${preview.stats.roomsReuse}`}
            />
          </div>

          {preview.errors.length > 0 ? (
            <Box title="Chyby" tone="red" items={preview.errors} />
          ) : null}
          {preview.warnings.length > 0 ? (
            <Box title="Upozornění" tone="amber" items={preview.warnings} />
          ) : null}

          {preview.categoriesToCreate.length > 0 ? (
            <Card title="Nové skupiny">
              <ul className="m-0 list-none p-0 text-[14px] leading-5">
                {preview.categoriesToCreate.map((c) => (
                  <li key={c.code}>
                    {c.name} <span className="font-mono text-[12px] text-[var(--mj-ink-muted)]">({c.code})</span>
                    {c.responsibleLabel ? ` — ${c.responsibleLabel}` : ""}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {preview.itemsSample.length > 0 ? (
            <Card title="Vzorek položek (nezařazené)">
              <Table dense>
                <THead>
                  <tr>
                    <TH>Inv. č.</TH>
                    <TH>Název</TH>
                    <TH>Skupina</TH>
                    <TH numeric>Ks</TH>
                    <TH numeric>Rok</TH>
                    <TH>Původní umístění</TH>
                  </tr>
                </THead>
                <TBody>
                  {preview.itemsSample.map((row) => (
                    <TR key={row.assetTag}>
                      <TD className="font-mono">{row.assetTag}</TD>
                      <TD>{row.name}</TD>
                      <TD>{row.categoryName}</TD>
                      <TD numeric>{row.quantity}</TD>
                      <TD numeric>{row.year ?? "—"}</TD>
                      <TD className="text-[var(--mj-ink-muted)]">{row.location ?? "—"}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </Card>
          ) : null}

          {preview.itemsToSkipSample.length > 0 ? (
            <Box
              title="Přeskočené (už v evidenci)"
              tone="gray"
              items={preview.itemsToSkipSample.map(
                (s) => `${s.assetTag} — ${s.name} (${s.reason})`
              )}
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function Stat({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] p-4 text-[var(--mj-ink)]">
      <p className="m-0 text-[14px] leading-5 text-[var(--mj-ink-muted)]">{label}</p>
      <p className="m-0 text-[24px] leading-8 font-bold tabular-nums lining-nums">{value}</p>
      <p className="m-0 text-[12px] leading-4 text-[var(--mj-ink-muted)]">{hint}</p>
    </div>
  );
}

/** Seznam hlášek náhledu: chyby a upozornění jako hlášení sady, přeskočené jako neutrální rámeček. */
function Box({
  title,
  tone,
  items,
}: {
  title: string;
  tone: "red" | "amber" | "gray";
  items: string[];
}) {
  const shown = items.slice(0, 30);
  const body = (
    <>
      <ul className="m-0 mt-2 list-inside list-disc p-0">
        {shown.map((item, i) => (
          <li key={`${i}-${item.slice(0, 40)}`}>{item}</li>
        ))}
      </ul>
      {items.length > shown.length ? (
        <p className="m-0 mt-1 text-[12px] leading-4">…a dalších {items.length - shown.length}</p>
      ) : null}
    </>
  );
  const heading = `${title} (${items.length})`;
  if (tone === "gray") {
    return (
      <div className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-sunken)] p-4 text-[14px] leading-5 text-[var(--mj-ink)]">
        <p className="m-0 font-bold">{heading}</p>
        {body}
      </div>
    );
  }
  return (
    <Alert tone={tone === "red" ? "danger" : "warning"} title={heading}>
      {body}
    </Alert>
  );
}
