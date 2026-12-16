import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Návod pro uživatele | IML objednávky",
  description:
    "Návod k IML zákaznickému portálu Integraf: pozvánka, heslo, přihlášení, katalog, košík a objednávky.",
};

const SHOTS = [
  {
    src: "/iml-eshop/navod/01-email-pozvanka.png",
    alt: "Náhled e-mailu s pozvánkou do IML portálu",
    caption: "E-mail s pozvánkou a tlačítkem pro nastavení hesla",
  },
  {
    src: "/iml-eshop/navod/02-set-password.png",
    alt: "Formulář nastavení hesla",
    caption: "Stránka nastavení hesla (min. 8 znaků)",
  },
  {
    src: "/iml-eshop/navod/03-login.png",
    alt: "Přihlašovací stránka",
    caption: "Přihlášení e-mailem a heslem",
  },
  {
    src: "/iml-eshop/navod/04-katalog.png",
    alt: "Katalog produktů",
    caption: "Katalog – v navigaci Katalog, Košík, Objednávky, Poptávky",
  },
  {
    src: "/iml-eshop/navod/05-kosik.png",
    alt: "Košík s položkami",
    caption: "Košík – objednávka i odeslání jako poptávka",
  },
  {
    src: "/iml-eshop/navod/06-objednavky.png",
    alt: "Seznam objednávek",
    caption: "Seznam odeslaných objednávek (v navigaci i Poptávky)",
  },
  {
    src: "/iml-eshop/navod/07-poptavky.png",
    alt: "Seznam poptávek",
    caption: "Seznam poptávek – nová / překlopená",
  },
] as const;

function Shot({
  src,
  alt,
  caption,
}: {
  src: string;
  alt: string;
  caption: string;
}) {
  return (
    <figure className="my-6 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      {/* eslint-disable-next-line @next/next/no-img-element -- static guide assets */}
      <img src={src} alt={alt} className="w-full h-auto" />
      <figcaption className="border-t border-gray-100 px-4 py-2 text-xs text-gray-500">
        {caption}
      </figcaption>
    </figure>
  );
}

export default function ImlEshopNavodPage() {
  return (
    <article className="mx-auto max-w-3xl">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#E40101]">
        IML zákaznický portál
      </p>
      <h1 className="mt-2 text-3xl font-extrabold text-[#303d48]">
        Návod pro uživatele
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-gray-600">
        Od e-mailu s pozvánkou přes nastavení hesla a přihlášení až po katalog,
        košík a objednávky. Portál je oddělený od firemního intranetu — vidíte
        jen produkty a objednávky svého zákaznického účtu.
      </p>
      <p className="mt-3 text-sm">
        <Link
          href="/public/iml-eshop/login"
          className="font-semibold text-[#E40101] hover:underline"
        >
          Přejít na přihlášení
        </Link>
      </p>

      <nav className="mt-8 rounded-xl border border-gray-200 bg-white p-4 text-sm">
        <p className="font-semibold text-[#303d48]">Obsah</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-gray-700">
          <li>
            <a href="#uvod" className="hover:text-[#E40101]">
              Co je portál
            </a>
          </li>
          <li>
            <a href="#pozvanka" className="hover:text-[#E40101]">
              Pozvánka e-mailem
            </a>
          </li>
          <li>
            <a href="#heslo" className="hover:text-[#E40101]">
              Nastavení hesla
            </a>
          </li>
          <li>
            <a href="#prihlaseni" className="hover:text-[#E40101]">
              Přihlášení
            </a>
          </li>
          <li>
            <a href="#katalog" className="hover:text-[#E40101]">
              Katalog
            </a>
          </li>
          <li>
            <a href="#kosik" className="hover:text-[#E40101]">
              Košík
            </a>
          </li>
          <li>
            <a href="#objednavky" className="hover:text-[#E40101]">
              Objednávky a poptávky
            </a>
          </li>
          <li>
            <a href="#tipy" className="hover:text-[#E40101]">
              Tipy a limity
            </a>
          </li>
        </ol>
      </nav>

      <section id="uvod" className="mt-10 scroll-mt-24">
        <h2 className="text-xl font-extrabold text-[#303d48]">1. Co je IML zákaznický portál</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-gray-700">
          <li>Firemní B2B katalog produktů (etikety / IML), které máte u Integrafu.</li>
          <li>
            Objednávky i poptávky odesíláte online; po odeslání dostanete potvrzení
            e-mailem.
          </li>
          <li>Nejde o veřejný e-shop — vidíte jen produkty přiřazené vašemu účtu.</li>
        </ul>
      </section>

      <section id="pozvanka" className="mt-10 scroll-mt-24">
        <h2 className="text-xl font-extrabold text-[#303d48]">2. Pozvánka e-mailem</h2>
        <p className="mt-3 text-sm leading-relaxed text-gray-700">
          Přístup zakládá Integraf. Na e-mail přijde zpráva s předmětem podobným{" "}
          <strong>„Přístup do IML objednávek – Integraf“</strong>. V e-mailu je
          tlačítko <strong>Nastavit heslo a přihlásit se</strong> a informace o
          platnosti odkazu (obvykle <strong>48 hodin</strong>).
        </p>
        <p className="mt-2 text-sm text-gray-700">
          Pokud odkaz vypršel, požádejte Integraf o novou pozvánku. Self-service
          registrace v portálu není.
        </p>
        <Shot {...SHOTS[0]} />
      </section>

      <section id="heslo" className="mt-10 scroll-mt-24">
        <h2 className="text-xl font-extrabold text-[#303d48]">3. Nastavení hesla</h2>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-gray-700">
          <li>Otevřete odkaz z e-mailu (stránka Nastavení hesla).</li>
          <li>
            Zadejte nové heslo a potvrzení (minimálně <strong>8 znaků</strong>,
            obě pole musí souhlasit).
          </li>
          <li>Klikněte na <strong>Uložit heslo a pokračovat</strong>.</li>
        </ol>
        <Shot {...SHOTS[1]} />
      </section>

      <section id="prihlaseni" className="mt-10 scroll-mt-24">
        <h2 className="text-xl font-extrabold text-[#303d48]">4. Přihlášení</h2>
        <p className="mt-3 text-sm leading-relaxed text-gray-700">
          Na stránce{" "}
          <Link href="/public/iml-eshop/login" className="font-semibold text-[#E40101] hover:underline">
            Přihlášení
          </Link>{" "}
          zadejte e-mail z pozvánky a heslo, které jste si nastavili. Zapomenuté
          heslo si sami neobnovíte — kontaktujte Integraf o nový odkaz.
        </p>
        <Shot {...SHOTS[2]} />
      </section>

      <section id="katalog" className="mt-10 scroll-mt-24">
        <h2 className="text-xl font-extrabold text-[#303d48]">5. Katalog</h2>
        <p className="mt-3 text-sm leading-relaxed text-gray-700">
          V horní liště jsou záložky <strong>Katalog</strong>, <strong>Košík</strong>,{" "}
          <strong>Objednávky</strong> a <strong>Poptávky</strong>. U produktu
          vyplňte množství (pole je prázdné — klikněte do něj a zadejte počet),
          volitelně smluvní cenu za kus a klikněte na <strong>Do košíku</strong>.
          Položky už v košíku jsou zvýrazněné; u Košíku se zobrazí počet kusů.
        </p>
        <Shot {...SHOTS[3]} />
      </section>

      <section id="kosik" className="mt-10 scroll-mt-24">
        <h2 className="text-xl font-extrabold text-[#303d48]">6. Košík</h2>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-gray-700">
          <li>Upravte množství nebo cenu, případně položku odstraňte (množství 0).</li>
          <li>Odkaz <strong>← Zpět do katalogu</strong> vás vrátí k přidávání produktů.</li>
          <li>Vyberte doručovací adresu (bez adresy nelze odeslat — adresy připravuje Integraf).</li>
          <li>Volitelně doplňte poznámku.</li>
          <li>
            <strong>Odeslat objednávku</strong> = závazná objednávka (potvrzení + PDF),
            nebo <strong>Odeslat jako poptávku</strong> = žádost o nabídku (např. když
            neznáte ceny).
          </li>
        </ol>
        <Shot {...SHOTS[4]} />
      </section>

      <section id="objednavky" className="mt-10 scroll-mt-24">
        <h2 className="text-xl font-extrabold text-[#303d48]">7. Objednávky a poptávky</h2>
        <p className="mt-3 text-sm leading-relaxed text-gray-700">
          Záložka <strong>Objednávky</strong> zobrazí historii závazných objednávek
          (číslo, datum, stav, položky, celková částka). Záložka{" "}
          <strong>Poptávky</strong> zobrazí nezávazné poptávky; po zpracování
          Integrafem může být stav <strong>překlopená</strong>.
        </p>
        <Shot {...SHOTS[5]} />
        <Shot {...SHOTS[6]} />
      </section>

      <section id="tipy" className="mt-10 scroll-mt-24">
        <h2 className="text-xl font-extrabold text-[#303d48]">8. Tipy a limity</h2>
        <div className="mt-4 overflow-hidden rounded-xl border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <tbody>
              {[
                ["Katalog", "Jen produkty vašeho zákazníka."],
                ["Heslo", "Nastavení / reset jen přes odkaz od Integrafu (typicky 48 h)."],
                ["Cena", "Volitelná smluvní cena za kus."],
                [
                  "Objednávka / poptávka",
                  "Objednávka je závazná; poptávka je žádost o nabídku.",
                ],
                ["Adresa", "Musí být předem založená; bez ní nelze odeslat."],
                ["Odhlášení", "Ikona odhlášení vpravo nahoře."],
              ].map(([k, v]) => (
                <tr key={k} className="border-t border-gray-100 first:border-0">
                  <th className="w-28 bg-gray-50 px-4 py-3 text-left font-semibold text-[#303d48]">
                    {k}
                  </th>
                  <td className="px-4 py-3 text-gray-700">{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-10 mb-4 rounded-xl border border-dashed border-gray-300 bg-white p-5 text-sm text-gray-700">
        <p className="font-semibold text-[#303d48]">Potřebujete pomoc?</p>
        <p className="mt-1">
          Obraťte se na svého kontaktního pracovníka ve společnosti Integraf.
          Uveďte e-mail účtu v portálu a popis problému (např. vypršelý odkaz,
          chybějící adresa).
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link
            href="/public/iml-eshop/login"
            className="inline-flex rounded-md bg-[#E40101] px-4 py-2 text-sm font-semibold text-white hover:bg-[#c40101]"
          >
            Přihlásit se
          </Link>
          <Link
            href="/public/iml-eshop"
            className="inline-flex rounded-md border border-gray-200 px-4 py-2 text-sm font-semibold text-[#303d48] hover:bg-gray-50"
          >
            Otevřít katalog
          </Link>
        </div>
      </section>

    </article>
  );
}
