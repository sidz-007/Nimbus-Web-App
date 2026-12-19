import { NextRequest, NextResponse } from "next/server";
import { getNimbusContext } from "@/lib/auth";
import { jsonError, rpcError } from "@/lib/http";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string; action: string }> };

export async function POST(_request: NextRequest, { params }: RouteContext) {
  const context = await getNimbusContext();
  if (!context.ok) return jsonError(context.reason, context.status);
  const { id, action } = await params;
  if (!["start", "stop", "terminate"].includes(action)) return jsonError("Unsupported VM action.", 404);
  const { data, error } = await context.supabase.rpc("set_nimbus_vm_state", {
    p_vm_id: id,
    p_action: action,
  });
  const failure = rpcError(error);
  if (failure) return failure;
  return NextResponse.json(data);
}
