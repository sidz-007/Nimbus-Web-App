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
  let body: { powerState?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }
  if (body.powerState !== "on" && body.powerState !== "off") return jsonError("Power state must be on or off.", 422);
  const { data, error } = await context.supabase.rpc("set_nimbus_host_power", {
    p_host_id: id,
    p_power_state: body.powerState,
  });
  const failure = rpcError(error);
  if (failure) return failure;
  return NextResponse.json(data);
}
