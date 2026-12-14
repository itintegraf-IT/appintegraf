import { Table, TBody, TD, TH, THead, TR } from "../_components/ui/Table";

/**
 * Reporty a sestavy (Task 16, artboard „Protokol (= Reporty)“): souhrnná čísla a tabulky Podle skupiny /
 * Podle místnosti se součtovým řádkem. Data jsou beze změny z `/api/equipment/reports/summary`; řádek
 * „Celkem“ ukazuje `count` a `totalValue` téže odpovědi (každá položka patří do jedné skupiny a jedné
 * místnosti nebo „(bez místnosti)“, součet řádků se jim tedy rovná).
 */

export type Summary = {
  count: number;
  totalValue: number;
  byCategory: Record<string, { count: number; value: number }>;
  byRoom: Record<string, { count: number; value: number }>;
  warrantySoon: number;
  withoutRoom: number;
};

/** URL souhrnu (JSON) — stejné parametry ve stejném pořadí jako dřív. */
export function reportSummaryUrl(scope: string, scopeId: string): string {
  const q = new URLSearchParams({ scope });
  if (scopeId) q.set("scope_id", scopeId);
  return `/api/equipment/reports/summary?${q}`;
}

/** URL exportu CSV — stejné parametry ve stejném pořadí jako dřív (route a formát CSV beze změny). */
export function reportCsvUrl(scope: string, scopeId: string): string {
  const q = new URLSearchParams({ scope, format: "csv" });
  if (scopeId) q.set("scope_id", scopeId);
  return `/api/equipment/reports/summary?${q}`;
}

const fmt = (n: number) => new Intl.NumberFormat("cs-CZ").format(n);

function Kpi({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-[var(--mj-radius-lg)] border border-[color:var(--mj-line)] bg-[var(--mj-surface-raised)] px-6 pt-4 pb-6 text-[var(--mj-ink)]">
      <p className="m-0 text-[12px] leading-4 font-bold tracking-[0.08em] uppercase text-[var(--mj-ink-muted)]">{label}</p>
      <p className="m-0 text-[32px] leading-10 font-black tabular-nums lining-nums">
        <span className="whitespace-nowrap">{value}</span>
        {unit ? <span className="ml-1 text-[20px] leading-10 font-bold text-[var(--mj-ink-muted)]">{unit}</span> : null}
      </p>
    </div>
  );
}

/** Buňka s názvem řádku (`th scope="row"`) ve vzhledu běžné buňky; dlouhý název se zkrátí s `title`. */
const ROW_HEADER =
  "max-w-0 truncate border-b border-[color:var(--mj-line)] px-4 py-3 text-left align-middle font-normal [tr:last-child>&]:border-b-0";
/** Součtový řádek: silnější linka nahoře, tučně, při posouvání zůstane dole. */
const FOOT = "sticky bottom-0 border-t border-b-0 border-t-[color:var(--mj-ink)] bg-[var(--mj-surface-raised)] font-bold";

function GroupTable({
  title,
  nameHeader,
  rows,
  count,
  totalValue,
  scroll,
}: {
  title: string;
  nameHeader: string;
  rows: [string, { count: number; value: number }][];
  count: number;
  totalValue: number;
  scroll?: boolean;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="m-0 [font-family:var(--mj-font-heading)] text-[17px] leading-6 font-bold lining-nums text-[var(--mj-ink)]">
        {title}
      </h2>
      <Table wrapClassName={scroll ? "max-h-[596px] overflow-y-auto" : undefined} className="table-fixed">
        <THead>
          <tr>
            <TH style={{ width: "58%" }}>{nameHeader}</TH>
            <TH numeric style={{ width: "14%" }}>
              Ks
            </TH>
            <TH numeric style={{ width: "28%" }}>
              Hodnota
            </TH>
          </tr>
        </THead>
        <TBody>
          {rows.map(([k, v]) => (
            <TR key={k}>
              <th scope="row" title={k} className={ROW_HEADER}>
                {k}
              </th>
              <TD numeric>{fmt(v.count)}</TD>
              <TD numeric>{fmt(v.value)} Kč</TD>
            </TR>
          ))}
        </TBody>
        <tfoot>
          <tr>
            <TD className={FOOT}>Celkem</TD>
            <TD numeric className={FOOT}>
              {fmt(count)}
            </TD>
            <TD numeric className={FOOT}>
              {fmt(totalValue)} Kč
            </TD>
          </tr>
        </tfoot>
      </Table>
    </section>
  );
}

export function ReportSummaryView({ summary }: { summary: Summary }) {
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Položek" value={fmt(summary.count)} />
        <Kpi label="Celková hodnota" value={fmt(summary.totalValue)} unit="Kč" />
        <Kpi label="Záruka do 30 dní" value={fmt(summary.warrantySoon)} />
        <Kpi label="Bez místnosti" value={fmt(summary.withoutRoom)} />
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <GroupTable
          title="Podle skupiny"
          nameHeader="Skupina"
          rows={Object.entries(summary.byCategory)}
          count={summary.count}
          totalValue={summary.totalValue}
        />
        <GroupTable
          title="Podle místnosti"
          nameHeader="Místnost"
          rows={Object.entries(summary.byRoom)}
          count={summary.count}
          totalValue={summary.totalValue}
          scroll
        />
      </div>
    </>
  );
}
