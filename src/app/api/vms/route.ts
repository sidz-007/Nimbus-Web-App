import { NextRequest, NextResponse } from "next/server";
import { getNimbusContext } from "@/lib/auth";
import { jsonError, rpcError } from "@/lib/http";
import type { VirtualMachine } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const context = await getNimbusContext();
  if (!context.ok) return jsonError(context.reason, context.status);
  const { data, error } = await context.supabase.from("vms").select("*").order("created_at", { ascending: false });
  if (error) return jsonError(error.message, 500, error.code);
  return NextResponse.json({ vms: (data ?? []) as unknown as VirtualMachine[] });
}

export async function POST(request: NextRequest) {
  const context = await getNimbusContext();
  if (!context.ok) return jsonError(context.reason, context.status);
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const vcpu = Number(body.vcpu);
  const ramGb = Number(body.ramGb);
  const imageId = typeof body.imageId === "string" ? body.imageId : "";
  const tenantId = typeof body.tenantId === "string" ? body.tenantId : null;
  if (!name || !Number.isInteger(vcpu) || !Number.isInteger(ramGb) || !imageId) {
    return jsonError("Enter a VM name, whole-number vCPU and RAM values, and an OS image.", 422, "invalid_input");
  }
  if (context.profile.role === "admin" && !tenantId) return jsonError("Choose a tenant for this VM.", 422, "invalid_input");

  const { data: image, error: imageError } = await context.supabase
    .from("os_images").select("id").eq("id", imageId).maybeSingle();
  if (imageError || !image) return jsonError("Choose an available OS image.", 422, "invalid_image");

  const { data, error } = await context.supabase.rpc("create_nimbus_vm", {
    p_name: name,
    p_vcpu: vcpu,
    p_ram_gb: ramGb,
    p_image_id: imageId,
    p_tenant_id: context.profile.role === "admin" ? tenantId : null,
  });
  const failure = rpcError(error);
  if (failure) return failure;

  const vmId = data as string;
  const { data: vmRow } = await context.supabase.from("vms").select("*").eq("id", vmId).maybeSingle();
  return NextResponse.json({ ok: true, vm: vmRow as unknown as VirtualMachine | null }, { status: 201 });
}
