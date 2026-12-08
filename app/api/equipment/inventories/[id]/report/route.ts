import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { canManageRegister, canReadEquipment } from "@/lib/equipment/access";
import { inventoryReportResponse, parseReportQuery } from "@/lib/equipment/inventory-report/http";
import { findReportInventory, loadGroupReport } from "@/lib/equipment/inventory-report/load";

const NOT_IN_CAMPAIGN = "Soupis je jen pro inventury v rámci inventarizace.";

/**
 * Inventurní soupis / protokol rozdílů za inventuru skupiny (PDF nebo XLSX).
 * Před schválením náhled s vodoznakem, po schválení jen ze snímku řádků.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await canReadEquipment(userId))) {
    return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
  }

  const rawId = (await params).id;
  const id = /^\d+$/.test(rawId) ? parseInt(rawId, 10) : NaN;
  if (Number.isNaN(id) || id <= 0) {
    return NextResponse.json({ error: "Neplatné ID", field: "id" }, { status: 400 });
  }
  const query = parseReportQuery(req.nextUrl.searchParams);
  if (!query.ok) {
    return NextResponse.json({ error: query.error, field: query.field }, { status: 400 });
  }

  try {
    const inventory = await findReportInventory(id);
    if (!inventory) return NextResponse.json({ error: "Inventura nenalezena" }, { status: 404 });
    // Čtení skupiny inventury; inventura bez skupiny jen pro správu evidence.
    const allowed =
      inventory.scope_id != null ? await canReadEquipment(userId, inventory.scope_id) : await canManageRegister(userId);
    if (!allowed) {
      return NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 });
    }
    if (inventory.campaign_id == null) {
      return NextResponse.json({ error: NOT_IN_CAMPAIGN }, { status: 409 });
    }

    const report = await loadGroupReport(id, query.kind);
    if (!report) return NextResponse.json({ error: NOT_IN_CAMPAIGN }, { status: 409 });
    return await inventoryReportResponse(report.model, query.format, {
      campaignName: report.campaignName,
      categoryName: report.categoryName,
    });
  } catch (e) {
    console.error("[equipment] inventory report failed", { inventoryId: id, kind: query.kind, format: query.format }, e);
    return NextResponse.json({ error: "Soupis se nepodařilo vytvořit" }, { status: 500 });
  }
}
