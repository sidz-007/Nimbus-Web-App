import { SYSTEM_CONFIG } from "@/lib/config";
import type { BillingLine, BillingSummary, NimbusEvent, VirtualMachine } from "@/lib/types";

export function calculateBilling(
  vms: VirtualMachine[],
  events: NimbusEvent[],
  tenantNames: Map<string, string>,
  nowMs = Date.now(),
): BillingSummary[] {
  const eventsByVm = new Map<string, NimbusEvent[]>();
  for (const event of events) {
    if (!event.vm_id) continue;
    const group = eventsByVm.get(event.vm_id) ?? [];
    group.push(event);
    eventsByVm.set(event.vm_id, group);
  }

  const lines: BillingLine[] = [];
  for (const vm of vms) {
    const timeline = (eventsByVm.get(vm.id) ?? []).slice().sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id,
    );
    let runningSince: number | null = null;
    let runningSeconds = 0;

    for (const event of timeline) {
      const at = new Date(event.created_at).getTime();
      if (event.event_type === "started" && runningSince === null) runningSince = at;
      if ((event.event_type === "stopped" || event.event_type === "terminated") && runningSince !== null) {
        runningSeconds += Math.max(0, (at - runningSince) / 1000);
        runningSince = null;
      }
    }

    if (runningSince !== null) runningSeconds += Math.max(0, (nowMs - runningSince) / 1000);
    if (timeline.length === 0 && vm.status === "running") {
      runningSeconds = Math.max(0, (nowMs - new Date(vm.created_at).getTime()) / 1000);
    }

    const hourlyRate = vm.vcpu * SYSTEM_CONFIG.billingInrPerVcpuHour
      + vm.ram_gb * SYSTEM_CONFIG.billingInrPerGbRamHour;
    lines.push({
      vm_id: vm.id,
      vm_name: vm.name,
      tenant_id: vm.tenant_id,
      tenant_name: tenantNames.get(vm.tenant_id) ?? "Tenant",
      vcpu: vm.vcpu,
      ram_gb: vm.ram_gb,
      running_seconds: Math.round(runningSeconds),
      cost_inr: Math.round((hourlyRate * runningSeconds / 3600 + Number.EPSILON) * 100) / 100,
      status: vm.status,
    });
  }

  const byTenant = new Map<string, BillingLine[]>();
  for (const line of lines) {
    const group = byTenant.get(line.tenant_id) ?? [];
    group.push(line);
    byTenant.set(line.tenant_id, group);
  }
  return Array.from(byTenant, ([tenant_id, tenantLines]) => ({
    tenant_id,
    tenant_name: tenantLines[0]?.tenant_name ?? tenantNames.get(tenant_id) ?? "Tenant",
    running_seconds: tenantLines.reduce((sum, line) => sum + line.running_seconds, 0),
    cost_inr: Math.round((tenantLines.reduce((sum, line) => sum + line.cost_inr, 0) + Number.EPSILON) * 100) / 100,
    lines: tenantLines.sort((a, b) => a.vm_name.localeCompare(b.vm_name)),
  })).sort((a, b) => a.tenant_name.localeCompare(b.tenant_name));
}
