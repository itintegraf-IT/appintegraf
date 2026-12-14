import { Alert } from "../_components/ui/Alert";

/**
 * Seznam hlášek náhledu: chyby a upozornění jako hlášení sady, přeskočené jako neutrální rámeček.
 * Seznam má až 30 položek, proto je i u chyb `role="status"` (zdvořilé ohlášení), ne `alert`: čtečka by jinak
 * při každém načtení náhledu přerušila uživatele celým výčtem. Krátká chyba požadavku nad stránkou zůstává `alert`.
 */
export function Box({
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
    <Alert tone={tone === "red" ? "danger" : "warning"} title={heading} role="status">
      {body}
    </Alert>
  );
}
