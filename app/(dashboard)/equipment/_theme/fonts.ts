import localFont from "next/font/local";

/**
 * Písma modulu Majetek podle design systému Integraf: Raleway 700/800 (nadpisy), Lato 400/700/900 (text).
 *
 * Soubory woff2 jsou v repozitáři (licence OFL, viz ./fonts/OFL.txt), build tedy nestahuje nic z internetu.
 *
 * Každá rodina je rozdělená na dvě podmnožiny se svým `unicode-range` (latin, latin-ext), stejně jako je
 * dodává Google Fonts. next/font/local neumí `unicode-range` pro jednotlivé položky `src`, proto má každá
 * podmnožina vlastní instanci a v `majetek-theme.css` se skládají za sebou:
 *   --mj-font-body: var(--mj-font-lato), var(--mj-font-lato-ext), "Segoe UI", …
 * Prohlížeč pak stáhne jen podmnožinu, jejíž znaky stránka opravdu obsahuje (čeština potřebuje obě).
 *
 * Latinská podmnožina nemá náhradní metrické písmo (`adjustFontFallback: false`): to by bez `unicode-range`
 * pokrylo i znaky jako „ř“ dřív, než by se k nim dostala podmnožina latin-ext. Náhradní metrické písmo
 * (Arial upravený na metriky písma) dostane až podmnožina latin-ext, která je v řetězci poslední.
 *
 * Rozsahy `unicode-range` jsou zapsané přímo v každém volání: next/font přijímá jen doslovné hodnoty
 * (konstanty ani proměnné v argumentu `localFont()` nepovolí).
 */

const raleway = localFont({
  src: [
    { path: "./fonts/Raleway-700-latin.woff2", weight: "700", style: "normal" },
    { path: "./fonts/Raleway-800-latin.woff2", weight: "800", style: "normal" },
  ],
  variable: "--mj-font-raleway",
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      // stejné rozsahy, jaké pro podmnožinu uvádí Google Fonts
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});

const ralewayExt = localFont({
  src: [
    { path: "./fonts/Raleway-700-latin-ext.woff2", weight: "700", style: "normal" },
    { path: "./fonts/Raleway-800-latin-ext.woff2", weight: "800", style: "normal" },
  ],
  variable: "--mj-font-raleway-ext",
  display: "swap",
  declarations: [
    {
      prop: "unicode-range",
      // stejné rozsahy, jaké pro podmnožinu uvádí Google Fonts
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

const lato = localFont({
  src: [
    { path: "./fonts/Lato-400-latin.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Lato-700-latin.woff2", weight: "700", style: "normal" },
    { path: "./fonts/Lato-900-latin.woff2", weight: "900", style: "normal" },
  ],
  variable: "--mj-font-lato",
  display: "swap",
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      // stejné rozsahy, jaké pro podmnožinu uvádí Google Fonts
      value:
        "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
    },
  ],
});

const latoExt = localFont({
  src: [
    { path: "./fonts/Lato-400-latin-ext.woff2", weight: "400", style: "normal" },
    { path: "./fonts/Lato-700-latin-ext.woff2", weight: "700", style: "normal" },
    { path: "./fonts/Lato-900-latin-ext.woff2", weight: "900", style: "normal" },
  ],
  variable: "--mj-font-lato-ext",
  display: "swap",
  declarations: [
    {
      prop: "unicode-range",
      // stejné rozsahy, jaké pro podmnožinu uvádí Google Fonts
      value:
        "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
    },
  ],
});

/** Třídy, které na obalu modulu nastaví proměnné písem (--mj-font-raleway, --mj-font-lato a jejich -ext). */
export const majetekFontClass: string = [raleway, ralewayExt, lato, latoExt]
  .map((font) => font.variable)
  .join(" ");
