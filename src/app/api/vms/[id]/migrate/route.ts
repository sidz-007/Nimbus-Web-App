import { NextRequest, NextResponse } from "next/server";
import { getNimbusContext } from "@/lib/auth";
import { jsonError, requireAdmin, rpcError } from "@/lib/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: NextRequest, { params }: RouteContext) {
  const context = await getNimbusContext();
  if (!context.ok) return jsonError(context.reason, context.status);
  const adminError = requireAdmin(context.profile.role);
  if (adminError) return adminError;
  const { id } = await params;
  let body: { targetHostId?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }
  if (typeof body.targetHostId !== "string") return jsonError("Choose a target host.", 422);
  const { data, error } = await context.supabase.rpc("migrate_nimbus_vm", {
    p_vm_id: id,
    p_target_host_id: body.targetHostId,
  });
  const failure = rpcError(error);
  if (failure) return failure;
  return NextResponse.json(data);
}
