import { NextResponse } from "next/server";
import { calculateBilling } from "@/lib/billing";
import { HOST_ID_CODES, SYSTEM_CONFIG } from "@/lib/config";
import { getNimbusContext } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import type { Host, NimbusEvent, OsImage, Tenant, VirtualMachine } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const context = await getNimbusContext();
  if (!context.ok) return jsonError(context.reason, context.status);
  const { supabase, profile } = context;

  const [vmResult, eventResult, imageResult, settingsResult, tenantResult] = await Promise.all([
    supabase.from("vms").select("*").order("created_at", { ascending: false }).limit(500),
    supabase.from("events").select("*").order("created_at", { ascending: false }).limit(500),
    supabase.from("os_images").select("*").order("name"),
    supabase.from("system_settings").select("placement_policy").eq("id", 1).maybeSingle(),
    supabase.from("tenants").select("id, slug, name").order("name"),
  ]);

  for (const result of [vmResult, eventResult, imageResult, settingsResult, tenantResult]) {
    if (result.error) return jsonError(result.error.message, 500, result.error.code);
  }

  const vms = (vmResult.data ?? []) as unknown as VirtualMachine[];
  const events = (eventResult.data ?? []) as unknown as NimbusEvent[];
  const tenants = (tenantResult.data ?? []) as unknown as Tenant[];
  const images = (imageResult.data ?? []) as unknown as OsImage[];
  const tenantNames = new Map(tenants.map((tenant) => [tenant.id, tenant.name]));
  const vmNames = new Map(vms.map((vm) => [vm.id, vm.name]));
  const hostNames = new Map<string, string>(Object.entries(HOST_ID_CODES));

  const enrichedEvents = events.map((event) => ({
    ...event,
    vm_name: event.vm_id ? vmNames.get(event.vm_id) : undefined,
    tenant_name: event.tenant_id ? tenantNames.get(event.tenant_id) : undefined,
  }));

  let hosts: Host[] = [];
  let estimatedKwhSaved = 0;
  if (profile.role === "admin") {
    const hostResult = await supabase.from("hosts")
      .select("id, code, physical_cores, vcpu_capacity, ram_capacity_gb, power_state, powered_off_at")
      .order("code");
    if (hostResult.error) return jsonError(hostResult.error.message, 500, hostResult.error.code);
    hostResult.data?.forEach((host) => hostNames.set(host.id, host.code));

    hosts = (hostResult.data ?? []).map((host) => {
      const assigned = vms.filter((vm) => vm.host_id === host.id && vm.status === "running");
      return {
        ...host,
        used_vcpu: assigned.reduce((sum, vm) => sum + vm.vcpu, 0),
        used_ram_gb: assigned.reduce((sum, vm) => sum + vm.ram_gb, 0),
      };
    }) as Host[];

    const now = Date.now();
    estimatedKwhSaved = hosts.reduce((sum, host) => {
      if (host.power_state !== "off" || !host.powered_off_at) return sum;
      return sum + Math.max(0, (now - new Date(host.powered_off_at).getTime()) / 3_600_000) * SYSTEM_CONFIG.simulatedHostPowerKw;
    }, 0);
  }

  const hostCode = (id: string | null) => id ? hostNames.get(id) : undefined;
  const withNames = vms.map((vm) => ({
    ...vm,
    tenant_name: tenantNames.get(vm.tenant_id) ?? "Tenant",
    host_code: hostCode(vm.host_id) ?? "Host",
    image_name: images.find((image) => image.id === vm.image_id)?.name ?? "OS image",
  }));
  const namedEvents = enrichedEvents.map((event) => ({
    ...event,
    from_host_code: hostCode(event.from_host_id),
    to_host_code: hostCode(event.to_host_id),
  }));
  const billing = calculateBilling(withNames, namedEvents, tenantNames);
  const visibleBilling = profile.role === "admin"
    ? billing
    : billing.filter((summary) => summary.tenant_id === profile.tenant_id);

  return NextResponse.json({
    profile,
    hosts,
    tenants,
    images,
    vms: withNames,
    events: namedEvents.slice(0, 100),
    billing: visibleBilling,
    placementPolicy: settingsResult.data?.placement_policy ?? SYSTEM_CONFIG.defaultPlacementPolicy,
    estimatedKwhSaved: Math.round(estimatedKwhSaved * 1000) / 1000,
    hostPowerKw: SYSTEM_CONFIG.simulatedHostPowerKw,
  });
}
