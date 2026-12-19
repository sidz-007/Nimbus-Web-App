import { NextRequest, NextResponse } from "next/server";
import { getNimbusContext } from "@/lib/auth";
import { jsonError } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const context = await getNimbusContext();
  if (!context.ok) return jsonError(context.reason, context.status);
  const vmId = request.nextUrl.searchParams.get("vmId");
  let query = context.supabase.from("events").select("*").order("created_at", { ascending: false }).limit(200);
  if (vmId) query = query.eq("vm_id", vmId);
  const { data, error } = await query;
  if (error) return jsonError(error.message, 500, error.code);
  return NextResponse.json({ events: data ?? [] });
}
