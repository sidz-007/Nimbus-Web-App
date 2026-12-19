import { NextResponse } from "next/server";
import { getNimbusContext } from "@/lib/auth";
import { jsonError, requireAdmin } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  const context = await getNimbusContext();
  if (!context.ok) return jsonError(context.reason, context.status);
  const adminError = requireAdmin(context.profile.role);
  if (adminError) return adminError;

  const [hostResult, vmResult] = await Promise.all([
    context.supabase.from("hosts").select("*").order("code"),
    context.supabase.from("vms").select("host_id, vcpu, ram_gb, status"),
  ]);
  if (hostResult.error) return jsonError(hostResult.error.message, 500, hostResult.error.code);
  if (vmResult.error) return jsonError(vmResult.error.message, 500, vmResult.error.code);
  const hosts = (hostResult.data ?? []).map((host) => {
    const running = (vmResult.data ?? []).filter((vm) => vm.host_id === host.id && vm.status === "running");
    const usedVcpu = running.reduce((sum, vm) => sum + vm.vcpu, 0);
    const usedRam = running.reduce((sum, vm) => sum + vm.ram_gb, 0);
    return {
      ...host,
      used_vcpu: usedVcpu,
      free_vcpu: Math.max(0, host.vcpu_capacity - usedVcpu),
      used_ram_gb: usedRam,
      free_ram_gb: Math.max(0, host.ram_capacity_gb - usedRam),
    };
  });
  return NextResponse.json({ hosts });
}
