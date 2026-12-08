"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { FileSpreadsheet } from "lucide-react";
import { EquipmentDialog } from "../../_components/EquipmentDialog";
import { StatusMessage, primaryButton, secondaryButton, type FieldMessage } from "../../inventura/[id]/FieldUi";
import { readApiResponse } from "@/lib/equipment/api-response";
import {
  InfoGroup,
  OverThresholdNote,
  PlanTable,
  TagList,
  formatPrice,
  type PreviewData,
} from "./PriceImportPreview";

type ApplyResult = { applied: number; skipped: { notInPlan: number[]; conflict: number[]; changed: number[] } };

/** Odpověď nedorazila celá — ceny se mohly zapsat, nový náhled to ukáže. */
const UNKNOWN_OUTCOME =
  "Odpověď serveru nedorazila — nevíme, jestli se ceny zapsaly. Náhled se načítá znovu, podle něj poznáte, co se zapsalo.";

function applyMessage(r: ApplyResult): FieldMessage {
  const parts = [`Zapsáno cen: ${r.applied}.`];
  if (r.skipped.conflict.length) parts.push(`Konflikty bez přepisu přeskočeny: ${r.skipped.conflict.length}.`);
  if (r.skipped.changed.length) {
    parts.push(`Položky změněné od náhledu přeskočeny (nic se u nich nezapsalo): ${r.skipped.changed.length}.`);
  }
  if (r.skipped.notInPlan.length) parts.push(`Už nejsou v plánu (přeskočeno): ${r.skipped.notInPlan.length}.`);
  const skipped = r.skipped.conflict.length + r.skipped.changed.length + r.skipped.notInPlan.length;
  return { tone: skipped ? "warning" : "success", text: parts.join(" ") };
}

export default function PriceImportClient() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [overwrite, setOverwrite] = useState(false);
  const [loading, setLoading] = useState<"preview" | "apply" | null>(null);
  const [message, setMessage] = useState<FieldMessage | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const matched = preview?.matched ?? [];
  const fresh = matched.filter((r) => !r.conflict);
  const conflicts = matched.filter((r) => r.conflict);
  const over = matched.filter((r) => r.overThreshold);
  const selected = matched.filter((r) => checked.has(r.itemId) && (!r.conflict || overwrite));
  const selectedConflicts = selected.filter((r) => r.conflict).length;
  const selectedOver = selected.filter((r) => r.overThreshold).length;

  const onFile = (f: File | undefined) => {
    if (!f) return;
    const lower = f.name.toLowerCase();
    if (!lower.endsWith(".xlsx") && !lower.endsWith(".xls")) {
      setMessage({ tone: "error", text: "Povolené formáty: .xlsx, .xls" });
      return;
    }
    setFile(f);
    setPreview(null);
    setMessage(null);
  };

  const loadPreview = (f: File, keepMessage = false) => {
    setLoading("preview");
    if (!keepMessage) setMessage(null);
    const body = new FormData();
    body.append("mode", "preview");
    body.append("file", f);
    fetch("/api/equipment/price-import", { method: "POST", body })
      .then((res) => readApiResponse<PreviewData>(res, "Náhled se nepodařilo načíst."))
      .then((r) => {
        if (!r.ok) {
          setPreview(null);
          setMessage({ tone: "error", text: r.error });
          return;
        }
        setPreview(r.data);
        setOverwrite(false);
        setChecked(new Set(r.data.matched.filter((m) => !m.conflict).map((m) => m.itemId)));
      })
      .catch(() => setMessage({ tone: "error", text: "Spojení se serverem selhalo. Zkuste to znovu." }))
      .finally(() => setLoading(null));
  };

  const apply = () => {
    if (!file) return;
    setLoading("apply");
    setMessage(null);
    const body = new FormData();
    body.append("mode", "apply");
    body.append("file", file);
    // Staré hodnoty z náhledu jsou pro server jen podmínka (položka se mezitím nezměnila), cena jde ze souboru.
    body.append(
      "items",
      JSON.stringify(selected.map((r) => ({ itemId: r.itemId, oldPrice: r.oldPrice, oldDate: r.oldDate })))
    );
    body.append("overwrite", overwrite ? "true" : "false");
    fetch("/api/equipment/price-import", { method: "POST", body })
      .then((res) => readApiResponse<ApplyResult>(res, UNKNOWN_OUTCOME))
      .then((r) => {
        setConfirmOpen(false);
        setLoading(null);
        if (!r.ok) {
          setMessage({ tone: "error", text: r.error });
          if (r.error === UNKNOWN_OUTCOME) loadPreview(file, true);
          return;
        }
        setMessage(applyMessage(r.data));
        loadPreview(file, true);
      })
      .catch(() => {
        setConfirmOpen(false);
        setLoading(null);
        setMessage({ tone: "error", text: UNKNOWN_OUTCOME });
        loadPreview(file, true);
      });
  };

  const toggle = (id: number) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAll = (ids: number[], on: boolean) =>
    setChecked((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  const setOverwriteMode = (on: boolean) => {
    setOverwrite(on);
    // Bez přepisu se konflikty nesmí odeslat — zrušit jejich zaškrtnutí.
    if (!on) toggleAll(conflicts.map((r) => r.itemId), false);
  };

  const busy = loading != null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Ceny z ABRA Gen</h1>
          <p className="mt-1 max-w-prose text-muted-foreground">
            Nahrajte export evidence drobného majetku z ABRA Gen (Excel). Položky se spárují podle inventárního čísla a doplní
            se pořizovací cena bez DPH a datum pořízení. Náhled ukáže, co se změní, zapíše se jen to, co vyberete. Existující
            jinou cenu přepíšete jen vědomě. Import jde i během inventarizace — do soupisu se ceny propíšou při schválení.
          </p>
        </div>
        <Link href="/equipment/settings" className={secondaryButton}>
          Zpět
        </Link>
      </div>

      <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6" aria-label="Soubor">
        <div className="flex flex-wrap items-center gap-3">
          <FileSpreadsheet className="h-8 w-8 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-medium">{file ? file.name : "Soubor není vybraný"}</p>
            <p className="text-sm text-muted-foreground">Excel .xlsx / .xls, nejvýš 10 MB</p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            data-testid="price-import-file"
            onChange={(e) => {
              onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button type="button" className={secondaryButton} disabled={busy} onClick={() => fileInputRef.current?.click()}>
            Vybrat soubor
          </button>
          <button type="button" className={primaryButton} disabled={!file || busy} onClick={() => file && loadPreview(file)}>
            {loading === "preview" ? "Načítám náhled…" : preview ? "Načíst náhled znovu" : "Náhled"}
          </button>
        </div>
        {message ? <StatusMessage message={message} /> : null}
      </section>

      {preview ? (
        <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-6" aria-label="Náhled">
          {preview.columns ? (
            <p className="text-sm text-muted-foreground">
              Sloupce: inventární číslo „{preview.columns.assetTag}“ · cena „{preview.columns.price}“ · datum{" "}
              {preview.columns.purchaseDate ? `„${preview.columns.purchaseDate}“` : "v souboru není (datum se nemění)"}
            </p>
          ) : null}
          <p className="text-sm">
            Spárováno <strong>{fresh.length}</strong> · konflikt <strong>{conflicts.length}</strong> · nad 80 000 Kč{" "}
            <strong>{over.length}</strong> · nespárováno <strong>{preview.unmatched.length}</strong> · duplicitní{" "}
            <strong>{preview.duplicates.length}</strong> · chyby řádků <strong>{preview.errors.length}</strong> · beze změny{" "}
            <strong>{preview.unchangedCount}</strong>
          </p>

          <h2 className="text-lg font-semibold">Spárováno ({fresh.length})</h2>
          {fresh.length ? (
            <PlanTable rows={fresh} checked={checked} disabled={busy} onToggle={toggle} onToggleAll={toggleAll} caption="Spárováno" />
          ) : (
            <p className="text-sm text-muted-foreground">Žádná položka bez ceny ani se změnou jen data.</p>
          )}

          {conflicts.length ? (
            <>
              <h2 className="text-lg font-semibold">Konflikt (jiná cena) ({conflicts.length})</h2>
              <p className="text-sm text-muted-foreground">
                Tyto položky už mají v aplikaci jinou cenu. Přepíšou se jen po zapnutí volby níže a zaškrtnutí.
              </p>
              <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={overwrite}
                  disabled={busy}
                  onChange={(e) => setOverwriteMode(e.target.checked)}
                />
                Přepsat existující ceny
              </label>
              <PlanTable
                rows={conflicts}
                checked={overwrite ? checked : new Set()}
                disabled={busy || !overwrite}
                onToggle={toggle}
                onToggleAll={toggleAll}
                caption="Konflikt (jiná cena)"
              />
            </>
          ) : null}

          <div className="flex flex-col gap-2">
            <InfoGroup
              title="Nad 80 000 Kč"
              count={over.length}
              note="v ABRA Gen jde o odepisovaný majetek — zkontrolujte, zda patří do drobného majetku"
            >
              <ul className="flex flex-col gap-1">
                {over.map((r) => (
                  <li key={r.itemId} className="flex flex-wrap gap-2">
                    <span className="font-mono">{r.assetTag}</span>
                    <span className="min-w-0 truncate">{r.itemName}</span>
                    <span className="tabular-nums">{formatPrice(r.newPrice)}</span>
                    <OverThresholdNote />
                  </li>
                ))}
              </ul>
            </InfoGroup>
            <InfoGroup title="Nespárováno" count={preview.unmatched.length} note="inventární číslo v aplikaci není">
              <TagList tags={preview.unmatched} />
            </InfoGroup>
            <InfoGroup
              title="Nejednoznačné"
              count={preview.ambiguous.length}
              note="číslo odpovídá více položkám v aplikaci"
            >
              <TagList tags={preview.ambiguous} />
            </InfoGroup>
            <InfoGroup
              title="Duplicitní v exportu"
              count={preview.duplicates.length}
              note="číslo je v souboru víckrát nebo má i chybný řádek — nezapíše se"
            >
              <TagList tags={preview.duplicates} />
            </InfoGroup>
            <InfoGroup title="Chyby řádků" count={preview.errors.length} note="řádek se nezapíše">
              <ul className="flex flex-col gap-1">
                {preview.errors.map((e) => (
                  <li key={e.rowNumber}>
                    Řádek {e.rowNumber}
                    {e.assetTag ? <span className="font-mono"> ({e.assetTag})</span> : null}: {e.error}
                  </li>
                ))}
              </ul>
            </InfoGroup>
            {preview.unchangedCount ? (
              <p className="px-3 text-sm text-muted-foreground">
                Beze změny (stejná cena i datum): <strong className="tabular-nums">{preview.unchangedCount}</strong>
              </p>
            ) : null}
          </div>

          <div>
            <button type="button" className={primaryButton} disabled={selected.length === 0 || busy} onClick={() => setConfirmOpen(true)}>
              Zapsat vybrané ceny ({selected.length})
            </button>
          </div>
        </section>
      ) : null}

      <EquipmentDialog
        open={confirmOpen}
        title={`Zapsat ceny u ${selected.length} položek?`}
        confirmLabel={loading === "apply" ? "Zapisuji…" : "Zapsat"}
        destructive={selectedConflicts > 0}
        busy={loading === "apply"}
        onConfirm={apply}
        onCancel={() => setConfirmOpen(false)}
      >
        <p>
          Doplní se pořizovací cena a datum pořízení podle souboru {preview?.fileName}.
          {selectedConflicts > 0 ? ` Z toho ${selectedConflicts} položek už má jinou cenu — přepíše se.` : ""}
          {selectedOver > 0 ? ` ${selectedOver} položek má cenu nad 80 000 Kč (v ABRA Gen odepisovaný majetek).` : ""} Změna se
          zapíše do záznamu změn se starými i novými hodnotami. Přepíše se jen cena, kterou vidíte v náhledu: položka,
          které od náhledu někdo změnil cenu nebo datum, se přeskočí a nic se u ní nezapíše.
        </p>
      </EquipmentDialog>
    </div>
  );
}
