import { NextRequest, NextResponse } from "next/server";
import { getNimbusContext } from "@/lib/auth";
import { jsonError, requireAdmin } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const context = await getNimbusContext();
  if (!context.ok) return jsonError(context.reason, context.status);
  const adminError = requireAdmin(context.profile.role);
  if (adminError) return adminError;

  const hoursParam = Number(request.nextUrl.searchParams.get("hours") ?? 24);
  const hours = Number.isInteger(hoursParam) ? Math.min(Math.max(hoursParam, 1), 72) : 24;
  const since = new Date(Date.now() - hours * 3_600_000).toISOString();
  const [hosts, history] = await Promise.all([
    context.supabase.from("hosts").select("id, code, vcpu_capacity, ram_capacity_gb").order("code"),
    context.supabase.from("host_usage_history")
      .select("id, host_id, used_vcpu, used_ram_gb, power_state, recorded_at")
      .gte("recorded_at", since)
      .order("recorded_at", { ascending: true })
      .limit(2000),
  ]);
  if (hosts.error) return jsonError(hosts.error.message, 500, hosts.error.code);
  if (history.error) return jsonError(history.error.message, 500, history.error.code);
  return NextResponse.json({ hours, generatedAt: new Date().toISOString(), hosts: hosts.data ?? [], history: history.data ?? [] });
}
