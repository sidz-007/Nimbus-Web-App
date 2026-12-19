import { NextRequest, NextResponse } from "next/server";
import { getNimbusContext } from "@/lib/auth";
import { jsonError, requireAdmin, rpcError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function PATCH(request: NextRequest) {
  const context = await getNimbusContext();
  if (!context.ok) return jsonError(context.reason, context.status);
  const adminError = requireAdmin(context.profile.role);
  if (adminError) return adminError;
  let body: { policy?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }
  if (body.policy !== "best_fit" && body.policy !== "first_fit") {
    return jsonError("Policy must be best_fit or first_fit.", 422);
  }
  const { data, error } = await context.supabase.rpc("set_nimbus_placement_policy", { p_policy: body.policy });
  const failure = rpcError(error);
  if (failure) return failure;
  return NextResponse.json(data);
}
