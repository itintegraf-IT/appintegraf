"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { EquipmentDialog } from "../../_components/EquipmentDialog";
import { Alert } from "../../_components/ui/Alert";
import { Button, ButtonLink } from "../../_components/ui/Button";
import { Card } from "../../_components/ui/Card";
import { Table, TBody, TD, TH, THead, TR } from "../../_components/ui/Table";
import { readApiResponse } from "@/lib/equipment/api-response";
import { cn } from "@/lib/utils";
import { BODY_TEXT, CHECKBOX, MUTED_TEXT, SECTION_HEADING, SettingsPageHeader, TEXT_LINK } from "../_components/SettingsShell";

/*
 * Vzhled (Task 15, artboard Nastaveni): dva kroky jako karty, tabulky sady, hlášky přes Alert (role jako dřív).
 * Oba kroky jsou rovnocenné a mohou mít náhled zároveň, proto Zařadit / Přiřadit vybrané nejsou červené
 * (pravidlo jedné červené akce na obrazovce); potvrzení v dialogu zůstává hlavní akcí dialogu.
 */

type GroupItem = { id: number; assetTag?: string | null; name?: string };
type Group = { kind: string; label: string; count: number; items: GroupItem[] };

type RoomRow = {
  itemId: number;
  roomId: number;
  reason: "code_name" | "code_alias" | "code_name_differs" | "name_only";
  location: string;
  assetTag: string | null;
  itemName: string;
  roomCode: string;
  roomName: string;
};
type RoomsPreview = {
  auto: RoomRow[];
  suggest: RoomRow[];
  groups: Group[];
  skipped: { alreadyPlaced: number; retired: number };
  inventoryInProgress: boolean;
};

type HolderRow = {
  itemId: number;
  userId: number;
  kind: "full" | "surname";
  holderText: string;
  warning: "same_name_holder" | null;
  assetTag: string | null;
  itemName: string;
  userName: string;
};
type HoldersPreview = {
  rows: HolderRow[];
  groups: Group[];
  skipped: { notInStock: number; alreadyAssigned: number };
  inventoryInProgress: boolean;
};

type ApplyResult = { applied: number; skipped: { itemId: number; reason: string }[] };

const ROOM_REASON: Record<RoomRow["reason"], string> = {
  code_name: "kód i název",
  code_alias: "dřívější název místnosti",
  code_name_differs: "kód sedí, název ne",
  name_only: "jen podle názvu",
};

const GROUP_KIND: Record<string, string> = {
  empty: "bez umístění",
  costCenter: "středisko místo místnosti",
  unknownCode: "kód, který není mezi místnostmi",
  text: "text bez jednoznačné místnosti",
  ambiguous: "jméno odpovídá více lidem",
  none: "pracoviště nebo člověk bez účtu",
  inactive: "neaktivní účet (bývalý zaměstnanec) — vyřešte ručně",
};

/** Hláška kroku přes hlášení sady; role jako dřív: chyba a varování `alert`, informace a úspěch `status`. */
function Banner({ tone, children }: { tone: "info" | "warning" | "error" | "success"; children: React.ReactNode }) {
  return (
    <Alert tone={tone === "error" ? "danger" : tone} role={tone === "error" || tone === "warning" ? "alert" : "status"}>
      {children}
    </Alert>
  );
}

function Groups({ groups, note }: { groups: Group[]; note: string }) {
  if (groups.length === 0) return null;
  const total = groups.reduce((sum, g) => sum + g.count, 0);
  return (
    <div className="flex flex-col gap-2">
      <h3 className="m-0 [font-family:var(--mj-font-heading)] text-[15px] leading-[22px] font-bold lining-nums text-[var(--mj-ink)]">
        Zůstane k ručnímu dořešení: {total}
      </h3>
      <p className={MUTED_TEXT}>{note}</p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {groups.map((g) => (
          <li key={`${g.kind}:${g.label}`}>
            <details className="rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] text-[var(--mj-ink)]">
              <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 px-3 text-[14px] leading-5">
                <span className="font-bold">{g.label}</span>
                <span className="text-[var(--mj-ink-muted)]">· {GROUP_KIND[g.kind] ?? g.kind}</span>
                <span className="ml-auto font-bold tabular-nums">{g.count}</span>
              </summary>
              <ul className="m-0 max-h-60 list-none overflow-y-auto border-t border-[color:var(--mj-line)] px-3 py-2 text-[14px] leading-5">
                {g.items.map((it) => (
                  <li key={it.id} className="flex gap-2 py-0.5">
                    <Link href={`/equipment/${it.id}`} className={cn("font-mono", TEXT_LINK)}>
                      {it.assetTag ?? `#${it.id}`}
                    </Link>
                    <span className="min-w-0 truncate">{it.name}</span>
                  </li>
                ))}
                {g.count > g.items.length ? (
                  <li className="py-0.5 text-[var(--mj-ink-muted)]">… a dalších {g.count - g.items.length}</li>
                ) : null}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Odpověď nedorazila celá (výpadek, proxy) — změny se mohly provést, náhled to ukáže. */
const UNKNOWN_OUTCOME =
  "Odpověď serveru nedorazila — nevíme, jestli se úklid provedl. Náhled se načítá znovu, podle něj poznáte, co se zařadilo.";

function useApply<T>(step: "rooms" | "holders", reload: () => void) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "success" | "error" | "warning"; text: string } | null>(null);

  const apply = (pairs: T[], doneLabel: (n: number) => string) => {
    setBusy(true);
    setResult(null);
    fetch(`/api/equipment/data-prep/${step}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pairs }),
    })
      .then((res) => readApiResponse<ApplyResult>(res, UNKNOWN_OUTCOME))
      .then((r) => {
        setConfirmOpen(false);
        if (!r.ok) {
          setResult({ tone: "error", text: r.error });
          // Jistá chyba serveru (inventura, neplatný výběr) nic nezměnila — zaškrtnutí zůstanou.
          if (r.error === UNKNOWN_OUTCOME) reload();
          return;
        }
        const skipped = r.data.skipped.length;
        setResult({
          tone: skipped ? "warning" : "success",
          text: `${doneLabel(r.data.applied)}${skipped ? ` ${skipped} řádků se mezitím změnilo a přeskočilo se — náhled je načtený znovu.` : ""}`,
        });
        reload();
      })
      .catch(() => {
        setConfirmOpen(false);
        setResult({ tone: "error", text: UNKNOWN_OUTCOME });
        reload();
      })
      .finally(() => setBusy(false));
  };

  return { confirmOpen, setConfirmOpen, busy, result, apply };
}

function RoomsStep() {
  const [preview, setPreview] = useState<RoomsPreview | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = () => {
    setLoading(true);
    setError("");
    fetch("/api/equipment/data-prep/rooms")
      .then((res) => readApiResponse<RoomsPreview>(res, "Náhled se nepodařilo načíst."))
      .then((r) => {
        if (!r.ok) {
          setError(r.error);
          return;
        }
        setPreview(r.data);
        setChecked(new Set(r.data.auto.map((p) => p.itemId)));
      })
      .catch(() => setError("Spojení se serverem selhalo. Zkuste to znovu."))
      .finally(() => setLoading(false));
  };
  const { confirmOpen, setConfirmOpen, busy, result, apply } = useApply<{ itemId: number; roomId: number }>("rooms", load);

  const rows = preview ? [...preview.auto, ...preview.suggest] : [];
  const selected = rows.filter((r) => checked.has(r.itemId));
  const toggle = (id: number) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Card aria-labelledby="prep-rooms" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="prep-rooms" className={SECTION_HEADING}>
            1. Místnosti podle textu umístění
          </h2>
          <p className={cn(MUTED_TEXT, "mt-1 max-w-prose")}>
            Položky z původní evidence mají místnost jen v textu („Název (kód)“). Automaticky se zařadí ty, kde sedí kód
            i název; návrhy potvrďte zaškrtnutím. Původní text zůstane a v historii bude „Z původní evidence“.
          </p>
        </div>
        <Button onClick={load} disabled={loading}>
          {loading ? "Načítám…" : preview ? "Načíst znovu" : "Načíst náhled"}
        </Button>
      </div>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {result ? <Banner tone={result.tone}>{result.text}</Banner> : null}
      {preview?.inventoryInProgress ? (
        <Banner tone="warning">Probíhá inventura — provést úklid půjde až po jejím uzavření.</Banner>
      ) : null}
      {preview ? (
        <>
          <p className={cn(BODY_TEXT, "tabular-nums")}>
            Automaticky <strong>{preview.auto.length}</strong> · návrhy <strong>{preview.suggest.length}</strong> · už
            v místnosti {preview.skipped.alreadyPlaced} · vyřazené (nezařazují se) {preview.skipped.retired}
          </p>
          {rows.length > 0 ? (
            <Table dense wrapClassName="max-h-[28rem] overflow-auto" className="min-w-[40rem]">
                <THead>
                  <tr>
                    <TH>
                      <span className="sr-only">Vybrat</span>
                    </TH>
                    <TH>Inv. č.</TH>
                    <TH>Název</TH>
                    <TH>Text umístění</TH>
                    <TH>Místnost</TH>
                    <TH>Shoda</TH>
                  </tr>
                </THead>
                <TBody>
                  {rows.map((r) => (
                    <TR key={r.itemId}>
                      <TD>
                        <input
                          type="checkbox"
                          className={CHECKBOX}
                          checked={checked.has(r.itemId)}
                          onChange={() => toggle(r.itemId)}
                          aria-label={`Zařadit ${r.assetTag ?? r.itemName}`}
                        />
                      </TD>
                      <TD className="font-mono">{r.assetTag ?? `#${r.itemId}`}</TD>
                      <TD>{r.itemName}</TD>
                      <TD className="text-[var(--mj-ink-muted)]">{r.location}</TD>
                      <TD>
                        {r.roomCode} – {r.roomName}
                      </TD>
                      <TD className={r.reason === "code_name" || r.reason === "code_alias" ? undefined : "font-bold text-[var(--mj-warning)]"}>
                        {ROOM_REASON[r.reason]}
                      </TD>
                    </TR>
                  ))}
                </TBody>
            </Table>
          ) : (
            <Banner tone="info">Není co zařadit — všechno s rozpoznanou místností už v místnosti je.</Banner>
          )}
          {rows.length > 0 ? (
            <div>
              <Button disabled={selected.length === 0 || preview.inventoryInProgress || busy} onClick={() => setConfirmOpen(true)}>
                Zařadit vybrané ({selected.length})
              </Button>
            </div>
          ) : null}
          <Groups
            groups={preview.groups}
            note="Tyhle položky aplikace z textu nezařadí. Projdete je při obchůzce se štítky (místnost nastavíte skenem nebo hromadným přesunem); Praha a vozíky se zařadí, až v Místnostech založíte jejich místa, tady znovu načtete náhled a potvrdíte je."
          />
          <EquipmentDialog
            open={confirmOpen}
            title={`Zařadit ${selected.length} položek do místností?`}
            confirmLabel={busy ? "Zařazuji…" : "Zařadit"}
            busy={busy}
            onConfirm={() =>
              apply(
                selected.map((r) => ({ itemId: r.itemId, roomId: r.roomId })),
                (n) => `Zařazeno ${n} položek do místností.`
              )
            }
            onCancel={() => setConfirmOpen(false)}
          >
            Původní text umístění zůstane, v historii položek bude „Z původní evidence“ (bez protokolu přesunu). Nikomu nic
            neodejde. Položky, které se mezitím změnily, se přeskočí.
          </EquipmentDialog>
        </>
      ) : null}
    </Card>
  );
}

function HoldersStep() {
  const [preview, setPreview] = useState<HoldersPreview | null>(null);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = () => {
    setLoading(true);
    setError("");
    fetch("/api/equipment/data-prep/holders")
      .then((res) => readApiResponse<HoldersPreview>(res, "Náhled se nepodařilo načíst."))
      .then((r) => {
        if (!r.ok) {
          setError(r.error);
          return;
        }
        setPreview(r.data);
        setChecked(new Set(r.data.rows.filter((row) => row.kind === "full" && !row.warning).map((row) => row.itemId)));
      })
      .catch(() => setError("Spojení se serverem selhalo. Zkuste to znovu."))
      .finally(() => setLoading(false));
  };
  const { confirmOpen, setConfirmOpen, busy, result, apply } = useApply<{ itemId: number; userId: number }>("holders", load);

  const rows = preview?.rows ?? [];
  const selected = rows.filter((r) => checked.has(r.itemId));
  const toggle = (id: number) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Card aria-labelledby="prep-holders" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="prep-holders" className={SECTION_HEADING}>
            2. Držitelé z poznámek
          </h2>
          <p className={cn(MUTED_TEXT, "mt-1 max-w-prose")}>
            Poznámka „Pracovník: …“ z původní evidence. Předvybrané jsou jen shody celého jména; shodu podle příjmení
            zkontrolujte a zaškrtněte. Pracoviště a nejednoznačná jména se nepřiřadí. Nikomu nic neodejde.
          </p>
        </div>
        <Button onClick={load} disabled={loading}>
          {loading ? "Načítám…" : preview ? "Načíst znovu" : "Načíst náhled"}
        </Button>
      </div>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {result ? <Banner tone={result.tone}>{result.text}</Banner> : null}
      {preview?.inventoryInProgress ? (
        <Banner tone="warning">Probíhá inventura — provést úklid půjde až po jejím uzavření.</Banner>
      ) : null}
      {preview ? (
        <>
          <p className={cn(BODY_TEXT, "tabular-nums")}>
            Celé jméno <strong>{rows.filter((r) => r.kind === "full").length}</strong> · jen příjmení{" "}
            <strong>{rows.filter((r) => r.kind === "surname").length}</strong> · s upozorněním{" "}
            <strong>{rows.filter((r) => r.warning).length}</strong>
          </p>
          <p className={cn(MUTED_TEXT, "tabular-nums")}>
            Přeskočeno: mimo sklad {preview.skipped.notInStock} · držitele v aplikaci už měly{" "}
            {preview.skipped.alreadyAssigned} — u nich platí aplikace, ne poznámka z původní evidence.
          </p>
          {rows.length > 0 ? (
            <Table dense wrapClassName="max-h-[28rem] overflow-auto" className="min-w-[40rem]">
                <THead>
                  <tr>
                    <TH>
                      <span className="sr-only">Vybrat</span>
                    </TH>
                    <TH>Inv. č.</TH>
                    <TH>Název</TH>
                    <TH>V poznámce</TH>
                    <TH>Držitel</TH>
                    <TH>Shoda</TH>
                  </tr>
                </THead>
                <TBody>
                  {rows.map((r) => (
                    <TR key={r.itemId}>
                      <TD>
                        <input
                          type="checkbox"
                          className={CHECKBOX}
                          checked={checked.has(r.itemId)}
                          onChange={() => toggle(r.itemId)}
                          aria-label={`Přiřadit ${r.assetTag ?? r.itemName}`}
                        />
                      </TD>
                      <TD className="font-mono">{r.assetTag ?? `#${r.itemId}`}</TD>
                      <TD>{r.itemName}</TD>
                      <TD className="text-[var(--mj-ink-muted)]">{r.holderText}</TD>
                      <TD>{r.userName}</TD>
                      <TD>
                        <span className={r.kind === "surname" ? "font-bold text-[var(--mj-warning)]" : ""}>
                          {r.kind === "full" ? "celé jméno" : "jen příjmení"}
                        </span>
                        {r.warning ? (
                          <span className="mt-0.5 flex items-center gap-1 text-[12px] leading-4 font-bold text-[var(--mj-warning)]">
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                            má podobnou položku — možná duplicita
                          </span>
                        ) : null}
                      </TD>
                    </TR>
                  ))}
                </TBody>
            </Table>
          ) : (
            <Banner tone="info">Není koho přiřadit.</Banner>
          )}
          {rows.length > 0 ? (
            <div>
              <Button disabled={selected.length === 0 || preview.inventoryInProgress || busy} onClick={() => setConfirmOpen(true)}>
                Přiřadit vybrané ({selected.length})
              </Button>
            </div>
          ) : null}
          <Groups
            groups={preview.groups}
            note="Pracoviště (tiskárna, sklad…) nejsou držitelé; nejednoznačná jména a lidi bez účtu přiřaďte ručně na kartě položky."
          />
          <EquipmentDialog
            open={confirmOpen}
            title={`Přiřadit ${selected.length} položek držitelům?`}
            confirmLabel={busy ? "Přiřazuji…" : "Přiřadit"}
            busy={busy}
            onConfirm={() =>
              apply(
                selected.map((r) => ({ itemId: r.itemId, userId: r.userId })),
                (n) => `Přiřazeno ${n} položek držitelům.`
              )
            }
            onCancel={() => setConfirmOpen(false)}
          >
            Položky přejdou ze stavu Skladem do Přiřazeno a objeví se držitelům v „Moje vybavení“. Nikomu nic neodejde.
            Položky, které se mezitím změnily, se přeskočí.
          </EquipmentDialog>
        </>
      ) : null}
    </Card>
  );
}

export default function DataPrepClient() {
  return (
    <>
      <SettingsPageHeader
        crumb="Příprava dat"
        title="Příprava dat"
        subtitle="Jednorázový úklid dat z původní evidence před lepením štítků a inventurou. Náhled ukáže, co se změní, provede se jen to, co vyberete. Nic se nemaže a každá změna je v záznamu změn."
        actions={<ButtonLink href="/equipment/settings">Zpět</ButtonLink>}
      />
      <RoomsStep />
      <HoldersStep />
    </>
  );
}
