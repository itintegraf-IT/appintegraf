import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { canManageRegister } from "@/lib/equipment/access";
import { inventoryReportResponse, parseReportQuery } from "@/lib/equipment/inventory-report/http";
import { loadCampaignReport } from "@/lib/equipment/inventory-report/load";

/**
 * Souhrnný inventurní soupis / protokol rozdílů za inventarizaci (všechny skupiny, PDF nebo XLSX).
 * Správa evidence (stejně jako API inventarizace). Náhled, dokud inventarizace není uzavřená.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Neautorizováno" }, { status: 401 });
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await canManageRegister(userId))) {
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
    const report = await loadCampaignReport(id, query.kind);
    if (!report) return NextResponse.json({ error: "Inventarizace nenalezena" }, { status: 404 });
    return await inventoryReportResponse(report.model, query.format, {
      campaignName: report.campaignName,
      categoryName: null,
    });
  } catch (e) {
    console.error("[equipment] campaign report failed", { campaignId: id, kind: query.kind, format: query.format }, e);
    return NextResponse.json({ error: "Soupis se nepodařilo vytvořit" }, { status: 500 });
  }
}
