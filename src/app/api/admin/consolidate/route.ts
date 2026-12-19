import { NextResponse } from "next/server";
import { getNimbusContext } from "@/lib/auth";
import { jsonError, requireAdmin, rpcError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function POST() {
  const context = await getNimbusContext();
  if (!context.ok) return jsonError(context.reason, context.status);
  const adminError = requireAdmin(context.profile.role);
  if (adminError) return adminError;
  const { data, error } = await context.supabase.rpc("consolidate_nimbus_hosts");
  const failure = rpcError(error);
  if (failure) return failure;
  return NextResponse.json(data);
}
