import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { canManageItVendorRequests } from "@/lib/it-vendor-request/access";
import {
  deleteVlan,
  NetworkAllocationError,
  updateVlan,
} from "@/lib/it-network/registry";
import { z } from "zod";

type Ctx = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  vlan_number: z.number().int().min(1).max(4094).optional(),
  name: z.string().trim().min(1).max(150).optional(),
  description: z.string().max(4000).optional().nullable(),
  active: z.boolean().optional(),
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
    const item = await updateVlan(id, parsed.data);
    return NextResponse.json({ success: true, item });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Chyba";
    if (e instanceof NetworkAllocationError) {
      return NextResponse.json({ error: msg }, { status: 409 });
    }
    if (String(msg).toLowerCase().includes("unique")) {
      return NextResponse.json({ error: "VLAN s tímto číslem už existuje" }, { status: 409 });
    }
    console.error("it-network vlans PATCH:", e);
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
    await deleteVlan(id);
    return NextResponse.json({ success: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Chyba";
    if (e instanceof NetworkAllocationError) {
      return NextResponse.json({ error: msg }, { status: 409 });
    }
    console.error("it-network vlans DELETE:", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
