import type { ReactElement } from "react";
import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import { Alert } from "./Alert";
import { Badge } from "./Badge";
import { Button, ButtonLink } from "./Button";
import { Card } from "./Card";
import { Chip, ChipValue } from "./Chip";
import { CONTROL_TEXT, countElementsWithId, Field, FieldError, Input, Label, Textarea } from "./Field";
import { KeyValue } from "./KeyValue";
import { handleTablistKeyDown, nextTabIndex, SubNav, Tabs } from "./Tabs";

/**
 * Základní prvky sady modulu Majetek (vlna 0 redesignu).
 *
 * Vitest běží v prostředí node bez jsdom, prvky se proto renderují přes renderToStaticMarkup
 * a kontrolují se značky a atributy. Interakce (klávesnice) testuje Playwright v e2e/majetek-ui.spec.ts.
 */

const html = (el: ReactElement) => renderToStaticMarkup(el);

/** Najde první otevírací značku: podle názvu (`<input`) nebo podle atributu (`id="x"`). */
function tagWith(markup: string, attr: string): string {
  const escaped = attr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = attr.startsWith("<") ? `${escaped}(\\s[^>]*)?>` : `<[a-z]+[^>]*${escaped}[^>]*>`;
  const m = markup.match(new RegExp(pattern));
  if (!m) throw new Error(`Značka s ${attr} nenalezena v: ${markup}`);
  return m[0];
}

function attrOf(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
}

/** Všechny hodnoty atributů class v markupu. */
function classLists(markup: string): string[] {
  return [...markup.matchAll(/\sclass="([^"]*)"/g)].map((m) => m[1]);
}

describe("Button", () => {
  it("primární varianta používá barvu hlavní akce s náhradou var(--mj-primary)", () => {
    const out = html(<Button variant="primary">Uložit položku</Button>);
    expect(out).toContain("var(--mj-primary)");
    // v terénu (data-module-variant="teren") se --mj-action přepne na modrou --mj-field-action
    expect(out).toContain("var(--mj-action");
    expect(out).toContain("var(--mj-on-primary)");
  });

  it("sekundární varianta (výchozí) červenou nepoužívá", () => {
    const out = html(<Button>Zrušit</Button>);
    expect(out).not.toContain("--mj-primary");
    expect(out).not.toContain("--mj-action");
    expect(out).toContain("var(--mj-line-strong)");
  });

  it("výchozí type je button, explicitní type se zachová", () => {
    expect(attrOf(tagWith(html(<Button>A</Button>), "<button"), "type")).toBe("button");
    expect(attrOf(tagWith(html(<Button type="submit">A</Button>), "<button"), "type")).toBe("submit");
  });

  it("předává atributy elementu (disabled, aria-label, onClick se nevyrenderuje)", () => {
    const out = html(
      <Button disabled aria-label="Zavřít" data-testid="x">
        ×
      </Button>,
    );
    const tag = tagWith(out, "<button");
    expect(tag).toContain("disabled");
    expect(attrOf(tag, "aria-label")).toBe("Zavřít");
    expect(attrOf(tag, "data-testid")).toBe("x");
  });

  it("varianty ghost a danger a velikost sm mají vlastní třídy", () => {
    expect(html(<Button variant="ghost">A</Button>)).toContain("bg-transparent");
    expect(html(<Button variant="danger">A</Button>)).toContain("var(--mj-danger)");
    expect(html(<Button size="sm">A</Button>)).toContain("h-7");
    // ig-btn--sm mění jen výšku, odsazení a velikost písma; řádkování 20 px zůstává z ig-btn
    expect(html(<Button size="sm">A</Button>)).toMatch(/\sleading-5(\s|")/);
    expect(html(<Button>A</Button>)).toContain("h-9");
  });

  it("className se přidá ke třídám prvku", () => {
    expect(html(<Button className="w-full">A</Button>)).toContain("w-full");
  });
});

describe("ButtonLink", () => {
  it("vyrenderuje odkaz se vzhledem tlačítka", () => {
    const out = html(
      <ButtonLink href="/equipment/add" variant="primary">
        Přidat vybavení
      </ButtonLink>,
    );
    const tag = tagWith(out, "<a");
    expect(attrOf(tag, "href")).toBe("/equipment/add");
    expect(tag).toContain("var(--mj-primary)");
    expect(tag).not.toContain('type="');
  });
});

describe("Field, Label, Input, Textarea, FieldError", () => {
  it("s chybou nastaví vstupu aria-invalid a aria-describedby na id chyby", () => {
    const out = html(
      <Field label="Název" htmlFor="f-name" error="Povinné pole">
        <Input id="f-name" name="name" />
      </Field>,
    );
    const input = tagWith(out, "<input");
    expect(attrOf(input, "aria-invalid")).toBe("true");
    const describedBy = attrOf(input, "aria-describedby");
    expect(describedBy).toBeTruthy();
    const errorTag = tagWith(out, `id="${describedBy}"`);
    expect(out).toContain("Povinné pole");
    expect(errorTag).toContain("var(--mj-danger)");
    // popisek je navázaný na vstup
    expect(attrOf(tagWith(out, "<label"), "for")).toBe("f-name");
    // jméno pole zůstává (odeslání formuláře se nemění)
    expect(attrOf(input, "name")).toBe("name");
  });

  it("nápověda i chyba jsou v aria-describedby", () => {
    const out = html(
      <Field label="Počet kusů" htmlFor="f-qty" hint="Víc než 1 jen u souhrnných položek." error="Zadejte číslo">
        <Input id="f-qty" />
      </Field>,
    );
    const ids = attrOf(tagWith(out, "<input"), "aria-describedby")!.split(" ");
    expect(ids).toHaveLength(2);
    for (const id of ids) expect(out).toContain(`id="${id}"`);
  });

  it("bez chyby vstup aria-invalid nemá; vstup bez id dostane id z htmlFor", () => {
    const out = html(
      <Field label="Dodavatel" htmlFor="f-sup">
        <Input name="supplier" />
      </Field>,
    );
    const input = tagWith(out, "<input");
    expect(attrOf(input, "aria-invalid")).toBeUndefined();
    expect(attrOf(input, "aria-describedby")).toBeUndefined();
    expect(attrOf(input, "id")).toBe("f-sup");
  });

  it("vstup s jiným id než htmlFor se z kontextu nepropojí", () => {
    const out = html(
      <Field label="Cena" htmlFor="f-price" error="Chyba">
        <Input id="f-price" />
        <Input id="f-currency" />
      </Field>,
    );
    const other = tagWith(out, 'id="f-currency"');
    expect(attrOf(other, "aria-invalid")).toBeUndefined();
    expect(attrOf(other, "aria-describedby")).toBeUndefined();
  });

  it("vlastní aria-describedby vstupu se zachová a doplní", () => {
    const out = html(
      <Field label="Název" htmlFor="f-n" error="Povinné pole">
        <Input id="f-n" aria-describedby="extra" />
      </Field>,
    );
    expect(attrOf(tagWith(out, "<input"), "aria-describedby")!.split(" ")).toContain("extra");
  });

  it("Textarea se propojí stejně jako Input", () => {
    const out = html(
      <Field label="Poznámka" htmlFor="f-note" error="Příliš dlouhé">
        <Textarea id="f-note" name="notes" />
      </Field>,
    );
    const ta = tagWith(out, "<textarea");
    expect(attrOf(ta, "aria-invalid")).toBe("true");
    expect(attrOf(ta, "aria-describedby")).toBeTruthy();
    expect(attrOf(ta, "name")).toBe("notes");
  });

  it("povinné pole má značku v popisku a aria-required, ale ne nativní required", () => {
    const out = html(
      <Field label="Název" htmlFor="f-r" required>
        <Input id="f-r" />
      </Field>,
    );
    expect(out).toContain("*");
    const input = tagWith(out, "<input");
    expect(attrOf(input, "aria-required")).toBe("true");
    expect(input).not.toMatch(/\srequired(=|\s|>)/);
  });

  it("samostatný Input s invalid má aria-invalid a červený okraj", () => {
    const tag = tagWith(html(<Input invalid name="q" />), "<input");
    expect(attrOf(tag, "aria-invalid")).toBe("true");
    expect(tag).toContain("var(--mj-danger)");
  });

  it("Label a FieldError fungují i samostatně", () => {
    const label = html(
      <Label htmlFor="x" required>
        Místnost
      </Label>,
    );
    expect(attrOf(tagWith(label, "<label"), "for")).toBe("x");
    const err = html(<FieldError id="x-error">Vyberte místnost</FieldError>);
    expect(err).toContain('id="x-error"');
    expect(err).toContain("<svg");
  });
});

describe("Badge", () => {
  it("tone danger obsahuje ikonu (barva není jediný nositel významu)", () => {
    expect(html(<Badge tone="danger">Chybí</Badge>)).toContain("<svg");
  });

  it("ostatní tóny mají tečku a barvy z tokenů *-soft", () => {
    const out = html(<Badge tone="success">Nalezeno</Badge>);
    expect(out).toContain("var(--mj-success-soft)");
    expect(out).toContain("var(--mj-success)");
    expect(out).toContain("Nalezeno");
  });

  it("solid (terén) má plné pozadí stavové barvy", () => {
    const out = html(
      <Badge tone="success" solid>
        Nalezeno
      </Badge>,
    );
    expect(out).toContain("bg-[var(--mj-success)]");
    expect(out).not.toContain("--mj-success-soft");
  });

  it("solid danger („Chybí“ v terénu) je primární červená s bílým textem jako tb-badge--miss", () => {
    const out = html(
      <Badge tone="danger" solid>
        Chybí
      </Badge>,
    );
    expect(out).toContain("bg-[var(--mj-primary)]");
    expect(out).toContain("text-[var(--mj-on-primary)]");
    expect(out).not.toContain("--mj-danger");
    expect(out).toContain("<svg");
  });
});

describe("Chip", () => {
  it("je tlačítko type=button a aktivní stav nese aria-pressed", () => {
    const tag = tagWith(html(<Chip active>Skupina</Chip>), "<button");
    expect(attrOf(tag, "type")).toBe("button");
    expect(attrOf(tag, "aria-pressed")).toBe("true");
    // R11: aria-pressed jen při explicitním active (bez active viz „Chip: aria-pressed jen při explicitním active“)
    expect(attrOf(tagWith(html(<Chip active={false}>Skupina</Chip>), "<button"), "aria-pressed")).toBe("false");
  });

  it("jako spouštěč nabídky (aria-haspopup) aria-pressed nemá", () => {
    const tag = tagWith(
      html(
        <Chip active aria-haspopup="listbox" aria-expanded={false}>
          Skupina
        </Chip>,
      ),
      "<button",
    );
    expect(attrOf(tag, "aria-pressed")).toBeUndefined();
    expect(attrOf(tag, "aria-haspopup")).toBe("listbox");
  });

  it("ChipValue zobrazí zvolenou hodnotu", () => {
    const out = html(
      <Chip active>
        Skupina<ChipValue>Nářadí</ChipValue>
      </Chip>,
    );
    expect(out).toContain("Nářadí");
  });
});

describe("Tabs a SubNav", () => {
  it("odkazy: aktivní položka má aria-current=page, ostatní ne", () => {
    const out = html(
      <Tabs
        ariaLabel="Přehled"
        items={[
          { href: "/equipment", label: "Vybavení", active: true },
          { href: "/equipment?tab=requests", label: "Požadavky", active: false, count: 3 },
        ]}
      />,
    );
    expect(out).toMatch(/<nav[^>]*aria-label="Přehled"/);
    const active = tagWith(out, 'href="/equipment"');
    expect(attrOf(active, "aria-current")).toBe("page");
    const other = tagWith(out, 'href="/equipment?tab=requests"');
    expect(attrOf(other, "aria-current")).toBeUndefined();
    expect(out).toContain(">3<");
  });

  it("hodnoty: role tablist, aria-selected a roving tabindex", () => {
    const out = html(
      <Tabs
        ariaLabel="Zobrazení"
        onSelect={() => {}}
        items={[
          { value: "list", label: "Seznam", active: true },
          { value: "cards", label: "Karty", active: false },
        ]}
      />,
    );
    expect(out).toMatch(/role="tablist"[^>]*aria-label="Zobrazení"|aria-label="Zobrazení"[^>]*role="tablist"/);
    const tabs = [...out.matchAll(/<button[^>]*>/g)].map((m) => m[0]);
    expect(tabs).toHaveLength(2);
    expect(attrOf(tabs[0], "role")).toBe("tab");
    expect(attrOf(tabs[0], "aria-selected")).toBe("true");
    expect(attrOf(tabs[0], "tabindex")).toBe("0");
    expect(attrOf(tabs[1], "aria-selected")).toBe("false");
    expect(attrOf(tabs[1], "tabindex")).toBe("-1");
    expect(attrOf(tabs[1], "type")).toBe("button");
  });

  it("vybraná záložka je podtržená barvou hlavní akce (v terénu modrá)", () => {
    const out = html(<Tabs ariaLabel="T" items={[{ href: "/a", label: "A", active: true }]} />);
    expect(tagWith(out, 'href="/a"')).toContain("var(--mj-action,var(--mj-primary))");
  });

  it("SubNav: odkazy s aria-current=page ve stylu podnavigace", () => {
    const out = html(
      <SubNav
        ariaLabel="Evidence"
        items={[
          { href: "/equipment", label: "Přehled", active: true },
          { href: "/equipment/rooms", label: "Místnosti", active: false },
        ]}
      />,
    );
    expect(out).toMatch(/<nav[^>]*aria-label="Evidence"/);
    expect(attrOf(tagWith(out, 'href="/equipment"'), "aria-current")).toBe("page");
    expect(attrOf(tagWith(out, 'href="/equipment/rooms"'), "aria-current")).toBeUndefined();
    expect(tagWith(out, 'href="/equipment"')).toContain("var(--mj-surface-sunken)");
  });
});

describe("KeyValue", () => {
  it("vyrenderuje seznam dl/dt/dd v pořadí řádků", () => {
    const out = html(
      <KeyValue
        rows={[
          { label: "Sériové číslo", value: "SN-0001" },
          { label: "Pořizovací cena", value: <span>76 500,00 Kč</span> },
        ]}
      />,
    );
    expect(out).toMatch(/^<dl/);
    expect(out.match(/<dt/g)).toHaveLength(2);
    expect(out.match(/<dd/g)).toHaveLength(2);
    expect(out.indexOf("Sériové číslo")).toBeLessThan(out.indexOf("Pořizovací cena"));
    expect(out).toContain("tabular-nums");
    // ig-kv dd: font-variant-numeric tabular-nums lining-nums
    expect(tagWith(out, "<dd")).toContain("lining-nums");
  });
});

describe("Card", () => {
  it("má nadpis h2, akce a obsah; rohy 8 px a linku místo stínu", () => {
    const out = html(
      <Card title="Přehled" actions={<button type="button">Upravit</button>}>
        <p>obsah</p>
      </Card>,
    );
    expect(out).toMatch(/<h2[^>]*>Přehled<\/h2>/);
    expect(out).toContain("Upravit");
    expect(out).toContain("<p>obsah</p>");
    expect(out).toContain("var(--mj-radius-lg)");
    expect(out).toContain("var(--mj-line)");
  });

  it("bez titulku a akcí nevyrenderuje hlavičku", () => {
    expect(html(<Card>x</Card>)).not.toContain("<h2");
  });
});

describe("Alert", () => {
  it("danger má ikonu a slovo i bez titulku a roli alert", () => {
    const out = html(<Alert tone="danger">Položku se nepodařilo uložit.</Alert>);
    expect(out).toContain("<svg");
    expect(out).toContain("Chyba");
    expect(out).toContain('role="alert"');
  });

  it("danger s titulkem použije titulek jako slovo", () => {
    const out = html(
      <Alert tone="danger" title="Nelze smazat">
        Položka má historii přesunů.
      </Alert>,
    );
    expect(out).toContain("Nelze smazat");
    expect(out).not.toContain(">Chyba<");
  });

  it("ostatní tóny mají ikonu, roli status a barvy z tokenů", () => {
    const out = html(<Alert tone="info">Import proběhne na pozadí.</Alert>);
    expect(out).toContain("<svg");
    expect(out).toContain('role="status"');
    expect(out).toContain("var(--mj-info-soft)");
  });
});

describe("pravidla vzhledu celé sady", () => {
  const all = html(
    <div>
      <Button variant="primary">A</Button>
      <Button>B</Button>
      <Button variant="ghost">C</Button>
      <Button variant="danger" size="sm">
        D
      </Button>
      <ButtonLink href="/x">E</ButtonLink>
      <Field label="F" htmlFor="f" error="Chyba" hint="Nápověda" required>
        <Input id="f" />
      </Field>
      <Textarea invalid />
      <Badge tone="neutral">G</Badge>
      <Badge tone="warning">H</Badge>
      <Badge tone="danger" solid>
        I
      </Badge>
      <Badge tone="info" solid>
        J
      </Badge>
      <Chip active>K</Chip>
      <Tabs ariaLabel="L" items={[{ href: "/l", label: "L", active: true, count: 2 }]} />
      <Tabs ariaLabel="M" items={[{ value: "m", label: "M", active: true }]} onSelect={() => {}} />
      <SubNav ariaLabel="N" items={[{ href: "/n", label: "N", active: true }]} />
      <KeyValue rows={[{ label: "O", value: "P" }]} />
      <Card title="Q" actions={<span>R</span>}>
        S
      </Card>
      <Alert tone="danger">T</Alert>
      <Alert tone="success" title="U">
        V
      </Alert>
      <Alert tone="warning">W</Alert>
    </div>,
  );
  const classes = classLists(all);

  it("kontrola má co kontrolovat", () => {
    expect(classes.length).toBeGreaterThan(20);
  });

  it("žádný prvek nemá stín (shadow je jen pro plovoucí vrstvy)", () => {
    for (const cls of classes) expect(cls, cls).not.toMatch(/shadow/);
  });

  it("žádný prvek nepoužívá dark: (tmavý vzhled jen přes --mj-*, terén zůstane světlý)", () => {
    for (const cls of classes) expect(cls, cls).not.toMatch(/(^|\s)dark:/);
  });

  it("žádný prvek nemá vlastní fokus (focus:ring, outline-none); fokus kreslí téma", () => {
    for (const cls of classes) {
      expect(cls, cls).not.toMatch(/focus:ring|focus-visible:ring|outline-none/);
    }
  });

  it("barvy jsou jen z tokenů --mj-* (žádné pevné hex ani paleta Tailwindu)", () => {
    for (const cls of classes) {
      expect(cls, cls).not.toMatch(/#[0-9a-f]{3,8}/i);
      expect(cls, cls).not.toMatch(
        /(^|\s|:)(bg|text|border|ring|fill|stroke)-(red|blue|gray|slate|zinc|neutral|green|amber|yellow|sky)-\d/,
      );
    }
  });

  it("ikony z lucide-react mají 16 px a tloušťku 2", () => {
    const svgs = [...all.matchAll(/<svg[^>]*>/g)].map((m) => m[0]);
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) {
      expect(attrOf(svg, "width"), svg).toBe("16");
      expect(attrOf(svg, "stroke-width"), svg).toBe("2");
      expect(attrOf(svg, "aria-hidden"), svg).toBe("true");
    }
  });
});

/* ---------- Kolo oprav 1 (review Tasku 2) ---------- */

describe("FieldError a chyba ve Field se ohlásí čtečce (role=alert jako dnes v modulu)", () => {
  it("FieldError má výchozí role=alert", () => {
    expect(attrOf(tagWith(html(<FieldError id="e1">Povinné pole</FieldError>), "<p"), "role")).toBe("alert");
  });

  it("role jde přepsat a ostatní atributy se předají", () => {
    const tag = tagWith(
      html(
        <FieldError id="e2" role="status" data-testid="err" aria-live="polite">
          Chyba
        </FieldError>,
      ),
      "<p",
    );
    expect(attrOf(tag, "role")).toBe("status");
    expect(attrOf(tag, "data-testid")).toBe("err");
    expect(attrOf(tag, "aria-live")).toBe("polite");
    expect(attrOf(tag, "id")).toBe("e2");
  });

  it("chyba vykreslená přes Field má role=alert", () => {
    const out = html(
      <Field label="Název" htmlFor="f-a" error="Povinné pole">
        <Input id="f-a" />
      </Field>,
    );
    expect(attrOf(tagWith(out, 'id="f-a-error"'), "role")).toBe("alert");
  });
});

describe("Alert předává ref, tabIndex, id a atributy; role jde přepsat", () => {
  it("tabIndex, id a data-* se předají na kořenový div", () => {
    const tag = tagWith(
      html(
        <Alert tone="danger" tabIndex={-1} id="banner" data-testid="b">
          Uložení se nezdařilo.
        </Alert>,
      ),
      "<div",
    );
    expect(attrOf(tag, "tabindex")).toBe("-1");
    expect(attrOf(tag, "id")).toBe("banner");
    expect(attrOf(tag, "data-testid")).toBe("b");
    expect(attrOf(tag, "role")).toBe("alert");
  });

  it("role je přepsatelná výchozí hodnota (chyba jako role=status)", () => {
    const tag = tagWith(
      html(
        <Alert tone="danger" role="status">
          Číslo je obsazené.
        </Alert>,
      ),
      "<div",
    );
    expect(attrOf(tag, "role")).toBe("status");
  });

  it("přijímá ref (React 19 ref jako prop) — typově i za běhu bez chyby", () => {
    const ref = createRef<HTMLDivElement>();
    expect(() => html(<Alert tone="info" ref={ref}>x</Alert>)).not.toThrow();
  });
});

describe("Field: vstupy bez id (R12, jednoduché pravidlo bez zabírání místa)", () => {
  it("(a) dva vstupy bez id dostanou oba id={htmlFor} — zdokumentované omezení, hlídá ho dev kontrola", () => {
    const out = html(
      <Field label="Období" htmlFor="f-dup" error="Chyba">
        <Input name="od" />
        <Input name="do" />
      </Field>,
    );
    const inputs = [...out.matchAll(/<input[^>]*>/g)].map((m) => m[0]);
    expect(inputs).toHaveLength(2);
    for (const input of inputs) {
      expect(attrOf(input, "id")).toBe("f-dup");
      expect(attrOf(input, "aria-invalid")).toBe("true");
      expect(attrOf(input, "aria-describedby")).toBe("f-dup-error");
    }
  });

  it("(b) jediný vstup bez id je vždy propojený (Input i Textarea, s chybou, nápovědou a required)", () => {
    for (const control of [<Input key="i" name="n" />, <Textarea key="t" name="n" />]) {
      const out = html(
        <Field label="Název" htmlFor="f-one" hint="Nápověda" error="Povinné pole" required>
          {control}
        </Field>,
      );
      const tag = tagWith(out, 'name="n"');
      expect(attrOf(tag, "id")).toBe("f-one");
      expect(attrOf(tag, "aria-invalid")).toBe("true");
      expect(attrOf(tag, "aria-required")).toBe("true");
      expect(attrOf(tag, "aria-describedby")).toBe("f-one-hint f-one-error");
      expect(attrOf(tagWith(out, "<label"), "for")).toBe("f-one");
    }
  });

  it("SSR render Field nic nevaruje (kontrola duplicit běží až po připojení v prohlížeči)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      html(
        <Field label="Období" htmlFor="f-ssr">
          <Input />
          <Input />
        </Field>,
      );
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("(c) countElementsWithId spočítá prvky s daným id přes querySelectorAll s escapovaným selektorem", () => {
    const selectors: string[] = [];
    const root = {
      querySelectorAll: (selector: string) => {
        selectors.push(selector);
        return { length: selector === '[id="f-a"]' ? 2 : 0 };
      },
    };
    expect(countElementsWithId(root, "f-a")).toBe(2);
    expect(countElementsWithId(root, "f-b")).toBe(0);
    // uvozovky a zpětné lomítko v id nerozbijí selektor
    countElementsWithId(root, 'a"b\\c');
    expect(selectors.at(-1)).toBe('[id="a\\"b\\\\c"]');
    // prázdné id se nepočítá (a selektor se nevolá)
    const before = selectors.length;
    expect(countElementsWithId(root, "")).toBe(0);
    expect(selectors.length).toBe(before);
  });
});

describe("Tabs: fokus z klávesnice se v řadě s overflow neořízne", () => {
  it("řada má odsazení pro fokus (p-1) vyrovnané záporným okrajem (-m-1) a linku v obsahové oblasti", () => {
    for (const out of [
      html(<Tabs ariaLabel="A" items={[{ href: "/a", label: "A", active: true }]} />),
      html(<Tabs ariaLabel="B" items={[{ value: "b", label: "B", active: true }]} onSelect={() => {}} />),
    ]) {
      const row = tagWith(out, 'aria-label="');
      const cls = attrOf(row, "class")!.split(" ");
      expect(cls).toContain("overflow-x-auto");
      expect(cls).toContain("p-1");
      expect(cls).toContain("-m-1");
      expect(cls).toContain("bg-origin-content");
      expect(cls).toContain("bg-clip-content");
    }
  });
});

describe("Tabs: klávesnice v režimu hodnot (šipky, Home, End přesouvají fokus)", () => {
  it("nextTabIndex: šipky s přetečením, Home, End, jiné klávesy nic", () => {
    expect(nextTabIndex("ArrowRight", 0, 3)).toBe(1);
    expect(nextTabIndex("ArrowRight", 2, 3)).toBe(0);
    expect(nextTabIndex("ArrowLeft", 0, 3)).toBe(2);
    expect(nextTabIndex("ArrowLeft", 2, 3)).toBe(1);
    expect(nextTabIndex("Home", 2, 3)).toBe(0);
    expect(nextTabIndex("End", 0, 3)).toBe(2);
    expect(nextTabIndex("Enter", 1, 3)).toBeNull();
    expect(nextTabIndex("a", 1, 3)).toBeNull();
    expect(nextTabIndex("ArrowRight", -1, 3)).toBeNull();
    expect(nextTabIndex("ArrowRight", 0, 0)).toBeNull();
  });

  function fakeTablist(count: number) {
    const tabs = Array.from({ length: count }, (_, i) => ({
      tabIndex: i === 0 ? 0 : -1,
      focus: vi.fn(),
    }));
    const currentTarget = { querySelectorAll: () => tabs };
    return { tabs, currentTarget };
  }

  it("handler přesune fokus a roving tabindex a zruší výchozí akci", () => {
    const { tabs, currentTarget } = fakeTablist(3);
    const preventDefault = vi.fn();
    handleTablistKeyDown({ key: "ArrowRight", target: tabs[0], currentTarget, preventDefault } as never);
    expect(tabs[1].focus).toHaveBeenCalled();
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, 0, -1]);
    expect(preventDefault).toHaveBeenCalled();

    handleTablistKeyDown({ key: "End", target: tabs[1], currentTarget, preventDefault } as never);
    expect(tabs[2].focus).toHaveBeenCalled();
    expect(tabs.map((t) => t.tabIndex)).toEqual([-1, -1, 0]);

    handleTablistKeyDown({ key: "Home", target: tabs[2], currentTarget, preventDefault } as never);
    expect(tabs[0].focus).toHaveBeenCalled();

    handleTablistKeyDown({ key: "ArrowLeft", target: tabs[0], currentTarget, preventDefault } as never);
    expect(tabs[2].focus).toHaveBeenCalledTimes(2);
  });

  it("jiná klávesa (Enter, Tab) nic nepřesouvá a výchozí akci nechá", () => {
    const { tabs, currentTarget } = fakeTablist(2);
    const preventDefault = vi.fn();
    handleTablistKeyDown({ key: "Tab", target: tabs[0], currentTarget, preventDefault } as never);
    handleTablistKeyDown({ key: "Enter", target: tabs[0], currentTarget, preventDefault } as never);
    expect(preventDefault).not.toHaveBeenCalled();
    expect(tabs[1].focus).not.toHaveBeenCalled();
  });
});

describe("Button: aria-busy a velikost lg (terén)", () => {
  it("aria-busy=true má styl jako ig-btn[aria-busy] (průhlednost .7, kurzor progress)", () => {
    const out = html(<Button aria-busy>Ukládám…</Button>);
    expect(attrOf(tagWith(out, "<button"), "aria-busy")).toBe("true");
    expect(out).toContain("aria-busy:opacity-70");
    expect(out).toContain("aria-busy:cursor-progress");
  });

  it("size=lg má výšku 48 px, písmo 16 px a řádkování 20 px", () => {
    const cls = attrOf(tagWith(html(<Button size="lg">Potvrdit</Button>), "<button"), "class")!.split(" ");
    expect(cls).toContain("h-12");
    expect(cls).toContain("text-[16px]");
    expect(cls).toContain("leading-5");
    expect(cls).not.toContain("h-9");
  });
});

describe("Chip: aria-pressed jen při explicitním active", () => {
  it("bez active se aria-pressed nevyrenderuje", () => {
    expect(attrOf(tagWith(html(<Chip>Skupina</Chip>), "<button"), "aria-pressed")).toBeUndefined();
  });

  it("active={false} i active={true} se vyrenderují", () => {
    expect(attrOf(tagWith(html(<Chip active={false}>S</Chip>), "<button"), "aria-pressed")).toBe("false");
    expect(attrOf(tagWith(html(<Chip active>S</Chip>), "<button"), "aria-pressed")).toBe("true");
  });
});

describe("Card a Badge předávají id a atributy; Card má headingLevel", () => {
  it("Card předá id, aria-* a data-*", () => {
    const tag = tagWith(
      html(
        <Card id="c1" aria-labelledby="h" data-testid="card">
          x
        </Card>,
      ),
      "<section",
    );
    expect(attrOf(tag, "id")).toBe("c1");
    expect(attrOf(tag, "aria-labelledby")).toBe("h");
    expect(attrOf(tag, "data-testid")).toBe("card");
  });

  it("Card headingLevel 3 a 4 vyrenderuje h3/h4 s písmem nadpisů; výchozí je h2", () => {
    expect(html(<Card title="A">x</Card>)).toMatch(/<h2[^>]*>A<\/h2>/);
    expect(html(<Card title="B" headingLevel={3}>x</Card>)).toMatch(/<h3[^>]*>B<\/h3>/);
    const h4 = html(
      <Card title="C" headingLevel={4}>
        x
      </Card>,
    );
    expect(h4).toMatch(/<h4[^>]*>C<\/h4>/);
    // h4 nepokrývá pravidlo tématu pro h1–h3, písmo a lining-nums nese nadpis sám
    expect(tagWith(h4, "<h4")).toContain("[font-family:var(--mj-font-heading)]");
    expect(tagWith(h4, "<h4")).toContain("lining-nums");
  });

  it("Badge předá id, aria-* a data-*", () => {
    const tag = tagWith(
      html(
        <Badge tone="info" id="b1" aria-label="Stav: Přiřazeno" data-testid="badge">
          Přiřazeno
        </Badge>,
      ),
      "<span",
    );
    expect(attrOf(tag, "id")).toBe("b1");
    expect(attrOf(tag, "aria-label")).toBe("Stav: Přiřazeno");
    expect(attrOf(tag, "data-testid")).toBe("badge");
  });
});

describe("písmo polí sady: 15 px, na telefonu 16 px (iOS při fokusu nepřiblíží stránku)", () => {
  const classes = (tag: string) => tag.match(/\sclass="([^"]*)"/)![1].split(/\s+/);

  it("Input a Textarea: text-[15px] + leading-[22px] + max-sm:text-[16px] (tailwind-merge nic nezahodí)", () => {
    for (const tag of [tagWith(html(<Input name="a" />), "<input"), tagWith(html(<Textarea name="b" />), "<textarea")]) {
      expect(classes(tag)).toEqual(expect.arrayContaining(["text-[15px]", "leading-[22px]", "max-sm:text-[16px]"]));
    }
    expect(CONTROL_TEXT.split(" ")).toEqual(["text-[15px]", "leading-[22px]", "max-sm:text-[16px]"]);
  });

  it("i v neplatném stavu a s vlastní třídou bez velikosti písma zůstává 16 px na telefonu a výška řádku", () => {
    const tag = tagWith(html(<Input name="a" invalid className="max-w-60" />), "<input");
    expect(classes(tag)).toEqual(expect.arrayContaining(["text-[15px]", "leading-[22px]", "max-sm:text-[16px]", "max-w-60"]));
  });
});
