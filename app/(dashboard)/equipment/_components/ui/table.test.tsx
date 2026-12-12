import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Table, TBody, TD, TH, THead, TR } from "./Table";

/** Tabulka sady (vzor `ig-table`): render přes renderToStaticMarkup, kontrola značek a tříd. */

const html = (el: ReactElement) => renderToStaticMarkup(el);

function tag(markup: string, name: string): string {
  const m = markup.match(new RegExp(`<${name}(\\s[^>]*)?>`));
  if (!m) throw new Error(`<${name}> nenalezen v: ${markup}`);
  return m[0];
}

const attr = (t: string, name: string) => t.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

const LONG_NAME =
  "Klimatizační jednotka s velmi dlouhým názvem, který přesahuje osmdesát znaků a nesmí rozbít řádek tabulky";

const sample = (dense?: boolean) =>
  html(
    <Table dense={dense} aria-label="Vybavení">
      <THead>
        <TR>
          <TH>Název</TH>
          <TH numeric>Cena</TH>
        </TR>
      </THead>
      <TBody>
        <TR aria-selected="true">
          <TD truncate>{LONG_NAME}</TD>
          <TD numeric>12 480 000,00 Kč</TD>
        </TR>
      </TBody>
    </Table>,
  );

describe("Table", () => {
  it("obal má linku a rohy 8 px, tabulka plnou šířku; atributy tabulky se předají", () => {
    const out = sample();
    const wrap = tag(out, "div");
    expect(wrap).toContain("overflow-x-auto");
    expect(wrap).toContain("var(--mj-radius-lg)");
    expect(wrap).toContain("var(--mj-line)");
    const table = tag(out, "table");
    expect(table).toContain("w-full");
    expect(attr(table, "aria-label")).toBe("Vybavení");
  });

  it("hlavička: velká písmena 12/16, ztlumený text, pozadí sunken", () => {
    const th = tag(sample(), "th");
    expect(th).toContain("uppercase");
    expect(th).toContain("var(--mj-ink-muted)");
    expect(th).toContain("var(--mj-surface-sunken)");
    expect(th).toContain("text-left");
  });

  it("numeric: zarovnání vpravo a tabular-nums (TH i TD)", () => {
    const out = sample();
    const numTh = out.match(/<th[^>]*>Cena<\/th>/)![0];
    expect(numTh).toContain("text-right");
    const numTd = out.match(/<td[^>]*>12 480 000,00 Kč<\/td>/)![0];
    expect(numTd).toContain("text-right");
    expect(numTd).toContain("tabular-nums");
  });

  it("TD truncate: zkrátí text a dá title s plným textem", () => {
    const td = tag(sample(), "td");
    expect(td).toContain("truncate");
    expect(attr(td, "title")).toBe(LONG_NAME);
  });

  it("TD truncate: title složí text i z vnořených prvků; explicitní title má přednost", () => {
    const nested = tag(
      html(
        <table>
          <tbody>
            <tr>
              <TD truncate>
                <strong>Monitor</strong> {"NEC"} {42}
              </TD>
            </tr>
          </tbody>
        </table>,
      ),
      "td",
    );
    expect(attr(nested, "title")).toBe("Monitor NEC 42");
    const explicit = tag(
      html(
        <table>
          <tbody>
            <tr>
              <TD truncate title="Plný název">
                Zkráceno
              </TD>
            </tr>
          </tbody>
        </table>,
      ),
      "td",
    );
    expect(attr(explicit, "title")).toBe("Plný název");
  });

  it("bez truncate TD title nedostane", () => {
    const out = sample();
    const numTd = out.match(/<td[^>]*>12 480 000,00 Kč<\/td>/)![0];
    expect(attr(numTd, "title")).toBeUndefined();
  });

  it("dense: tabulka nese data-dense a buňky mají hustší odsazení", () => {
    expect(attr(tag(sample(true), "table"), "data-dense")).toBe("true");
    expect(attr(tag(sample(false), "table"), "data-dense")).toBeUndefined();
    expect(tag(sample(true), "td")).toContain("group-data-[dense=true]/table:py-1.5");
    // dense na samotné buňce
    const td = tag(
      html(
        <table>
          <tbody>
            <tr>
              <TD dense>x</TD>
            </tr>
          </tbody>
        </table>,
      ),
      "td",
    );
    expect(td).toContain("py-1.5");
  });

  it("řádek: hover a vybraný řádek přes tokeny", () => {
    const tr = sample().match(/<tr[^>]*aria-selected="true"[^>]*>/)![0];
    expect(tr).toContain("var(--mj-primary-soft)");
    expect(tr).toContain("var(--mj-surface)");
  });

  it("žádné dark:, stín, vlastní fokus ani pevné barvy", () => {
    for (const cls of [...sample(true).matchAll(/\sclass="([^"]*)"/g)].map((m) => m[1])) {
      expect(cls).not.toMatch(/(^|\s)dark:/);
      expect(cls).not.toMatch(/shadow/);
      expect(cls).not.toMatch(/focus:ring|outline-none/);
      expect(cls).not.toMatch(/#[0-9a-f]{3,8}/i);
    }
  });
});
