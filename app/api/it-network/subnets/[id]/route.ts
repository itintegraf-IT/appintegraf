import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { canManageItVendorRequests } from "@/lib/it-vendor-request/access";
import {
  deleteSubnet,
  NetworkAllocationError,
  updateSubnet,
} from "@/lib/it-network/registry";
import { z } from "zod";

type Ctx = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  vlan_id: z.number().int().positive().optional(),
  gateway: z.string().max(50).optional().nullable(),
  note: z.string().max(4000).optional().nullable(),
});

async function requireAuth() {
  const session = await auth();
  if (!session?.user?.id) {
    return { error: NextResponse.json({ error: "Neautorizováno" }, { status: 401 }) };
  }
  const userId = parseInt(session.user.id, 10);
  if (!(await canManageItVendorRequests(userId))) {
    return { error: NextResponse.json({ error: "Nemáte oprávnění" }, { status: 403 }) };
  }
  return { userId };
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
  const authResult = await requireAuth();
  if ("error" in authResult && authResult.error) return authResult.error;

  const id = parseInt((await ctx.params).id, 10);
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Neplatná data" }, { status: 400 });
  }

  try {
    const item = await updateSubnet(id, parsed.data);
    return NextResponse.json({ success: true, item });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Chyba";
    if (e instanceof NetworkAllocationError) {
      return NextResponse.json({ error: msg }, { status: 409 });
    }
    console.error("it-network subnets PATCH:", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
  const authResult = await requireAuth();
  if ("error" in authResult && authResult.error) return authResult.error;

  const id = parseInt((await ctx.params).id, 10);
  if (!Number.isFinite(id)) {
    return NextResponse.json({ error: "Neplatné ID" }, { status: 400 });
  }

  try {
    await deleteSubnet(id);
    return NextResponse.json({ success: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Chyba";
    if (e instanceof NetworkAllocationError) {
      return NextResponse.json({ error: msg }, { status: 409 });
    }
    console.error("it-network subnets DELETE:", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
