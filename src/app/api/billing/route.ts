import { NextResponse } from "next/server";
import { calculateBilling } from "@/lib/billing";
import { getNimbusContext } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import type { NimbusEvent, Tenant, VirtualMachine } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const context = await getNimbusContext();
  if (!context.ok) return jsonError(context.reason, context.status);
  const [vmResult, eventResult, tenantResult] = await Promise.all([
    context.supabase.from("vms").select("*"),
    context.supabase.from("events").select("*").order("created_at", { ascending: true }).limit(10000),
    context.supabase.from("tenants").select("id, slug, name"),
  ]);
  for (const result of [vmResult, eventResult, tenantResult]) {
    if (result.error) return jsonError(result.error.message, 500, result.error.code);
  }
  const tenants = (tenantResult.data ?? []) as unknown as Tenant[];
  const tenantNames = new Map(tenants.map((tenant) => [tenant.id, tenant.name]));
  const summaries = calculateBilling(
    (vmResult.data ?? []) as unknown as VirtualMachine[],
    (eventResult.data ?? []) as unknown as NimbusEvent[],
    tenantNames,
  );
  return NextResponse.json({
    bills: context.profile.role === "admin"
      ? summaries
      : summaries.filter((summary) => summary.tenant_id === context.profile.tenant_id),
  });
}
