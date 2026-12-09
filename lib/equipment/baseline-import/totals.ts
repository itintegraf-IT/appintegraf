/**
 * Převzetí stavu majetku — kontrolní součty (čistá funkce, bez DB).
 * Hodnota položky = cena za kus × počet kusů; počítá se v haléřích (`bigint`), nikdy ve float.
 */

import { SMALL_ASSET_GL_ACCOUNT } from "@/lib/equipment/cost-centers";
import { normalizeAssetTagKey } from "@/lib/equipment/price-import";
import { EQUIPMENT_ITEM_STATUS } from "@/lib/equipment-status";
import type { BaselineDbContext, BaselinePlanRow, BaselineRow, BaselineTotals } from "./types";

/** Cena "1234.5" / "1234.50" / "-3" → haléře; prázdná nebo nečitelná = null. */
export function priceCents(value: string | null | undefined): bigint | null {
  if (value == null) return null;
  const m = String(value)
    .trim()
    .match(/^(-?)(\d+)(?:\.(\d*))?$/);
  if (!m) return null;
  const cents = BigInt(m[2]) * BigInt(100) + BigInt((m[3] ?? "").padEnd(2, "0").slice(0, 2));
  return m[1] === "-" ? -cents : cents;
}

/** Haléře → "1234.50" (záporné "-20.20"). */
export function formatCents(cents: bigint): string {
  const negative = cents < BigInt(0);
  const abs = negative ? -cents : cents;
  const whole = abs / BigInt(100);
  const frac = String(abs % BigInt(100)).padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${frac}`;
}

const isSmallAsset = (glAccount: string | null | undefined) => (glAccount ?? "").trim() === SMALL_ASSET_GL_ACCOUNT;

type SimItem = { status: string | null; glAccount: string | null; price: string | null; quantity: number; mentioned: boolean };

/** `simulate: false` = součty nad skutečným stavem DB (po provedení), bez simulace řádků `apply`. */
export type BaselineTotalsOptions = { simulate?: boolean };

/**
 * Kontrolní součty:
 * - reference = řádky `doplnit`/`zalozit` s účtem 501700 a cenou (cena × `Ks`, bez `Ks` 1 kus);
 * - po provedení = aktivní položky s účtem 501700; v náhledu po simulaci řádků ve stavu `apply`,
 *   po provedení (`simulate: false`) skutečný stav DB — nevybrané a nezapsané řádky se nepočítají;
 * - rozdíl z inventury = Σ (nové − původní ks) × cena za kus položky u `kusy` ve stavu `unchanged`
 *   (položka už má nový počet — oprava je zapsaná) a v náhledu i `apply` (jen drobný majetek);
 *   tak součty sedí i po provedení a při opakovaném nahrání;
 * - nové bez ceny = počet řádků `zalozit` bez ceny;
 * - mimo balíček = aktivní drobný majetek po provedení, o kterém balíček nemluví.
 */
export function computeBaselineTotals(
  rows: BaselineRow[],
  plan: BaselinePlanRow[],
  ctx: BaselineDbContext,
  options: BaselineTotalsOptions = {}
): BaselineTotals {
  const simulate = options.simulate !== false;
  let referenceCount = 0;
  let referenceValue = BigInt(0);
  let unpricedNew = 0;
  const mentionedTags = new Set<string>();
  for (const r of rows) {
    if (r.assetTag) mentionedTags.add(normalizeAssetTagKey(r.assetTag));
    if (r.action === "zalozit" && r.unitPrice == null) unpricedNew++;
    if ((r.action === "doplnit" || r.action === "zalozit") && isSmallAsset(r.glAccount)) {
      const price = priceCents(r.unitPrice);
      if (price == null) continue;
      referenceCount++;
      referenceValue += price * BigInt(r.quantity ?? 1);
    }
  }

  const mentionedIds = new Set(plan.map((p) => p.itemId).filter((id): id is number => id != null));
  const sim = new Map<number, SimItem>();
  for (const it of ctx.items) {
    sim.set(it.id, {
      status: it.status,
      glAccount: it.gl_account,
      price: it.purchase_price,
      quantity: it.quantity,
      mentioned: mentionedIds.has(it.id) || (it.asset_tag != null && mentionedTags.has(normalizeAssetTagKey(it.asset_tag))),
    });
  }
  const created: SimItem[] = [];

  for (const p of plan) {
    if (!simulate || p.state !== "apply") continue;
    const target = p.itemId != null ? sim.get(p.itemId) : undefined;
    if (p.action === "zalozit") {
      created.push({
        status: EQUIPMENT_ITEM_STATUS.SKLADEM,
        glAccount: p.glAccount,
        price: p.unitPrice,
        quantity: p.quantity ?? 1,
        mentioned: true,
      });
      continue;
    }
    if (!target) continue;
    if (p.action === "doplnit") {
      if (p.changes.purchase_price) target.price = String(p.changes.purchase_price.to);
      if (p.changes.gl_account) target.glAccount = String(p.changes.gl_account.to);
    } else if (p.action === "kusy" && p.quantity != null) {
      target.quantity = p.quantity;
    } else if (p.action === "vyradit") {
      target.status = EQUIPMENT_ITEM_STATUS.VYRAZENO;
    }
  }

  let inventoryDifference = BigInt(0);
  for (const p of plan) {
    if (p.action !== "kusy" || p.itemId == null) continue;
    // `unchanged` u `kusy` = položka už má nový počet (oprava zapsaná); `apply` jen v simulaci.
    if (!(p.state === "unchanged" || (simulate && p.state === "apply"))) continue;
    const target = sim.get(p.itemId);
    if (!target || !isSmallAsset(target.glAccount) || p.quantity == null || p.oldQuantity == null) continue;
    const price = priceCents(target.price) ?? priceCents(p.unitPrice) ?? BigInt(0);
    inventoryDifference += BigInt(p.quantity - p.oldQuantity) * price;
  }

  let afterCount = 0;
  let afterValue = BigInt(0);
  let outsidePackageCount = 0;
  let outsidePackageValue = BigInt(0);
  for (const it of [...sim.values(), ...created]) {
    if (it.status === EQUIPMENT_ITEM_STATUS.VYRAZENO || !isSmallAsset(it.glAccount)) continue;
    const value = (priceCents(it.price) ?? BigInt(0)) * BigInt(it.quantity);
    afterCount++;
    afterValue += value;
    if (!it.mentioned) {
      outsidePackageCount++;
      outsidePackageValue += value;
    }
  }

  return {
    referenceCount,
    referenceValue: formatCents(referenceValue),
    afterCount,
    afterValue: formatCents(afterValue),
    inventoryDifference: formatCents(inventoryDifference),
    unpricedNew,
    outsidePackageCount,
    outsidePackageValue: formatCents(outsidePackageValue),
  };
}
