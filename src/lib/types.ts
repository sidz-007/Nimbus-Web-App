export type UserRole = "admin" | "tenant";
export type VmStatus = "running" | "stopped" | "terminated";
export type PlacementPolicy = "best_fit" | "first_fit";

export interface Profile {
  user_id: string;
  display_name: string;
  role: UserRole;
  tenant_id: string | null;
}

export interface Tenant {
  id: string;
  slug: string;
  name: string;
}

export interface Host {
  id: string;
  code: string;
  physical_cores: number;
  vcpu_capacity: number;
  ram_capacity_gb: number;
  power_state: "on" | "off";
  powered_off_at: string | null;
  used_vcpu: number;
  used_ram_gb: number;
}

export interface OsImage {
  id: string;
  slug: string;
  name: string;
  family: string;
  description: string;
}

export interface VirtualMachine {
  id: string;
  name: string;
  tenant_id: string;
  host_id: string;
  image_id: string;
  vcpu: number;
  ram_gb: number;
  status: VmStatus;
  created_at: string;
  updated_at: string;
  tenant_name?: string;
  host_code?: string;
  image_name?: string;
}

export interface NimbusEvent {
  id: number;
  vm_id: string | null;
  tenant_id: string | null;
  actor_id: string | null;
  event_type: string;
  from_host_id: string | null;
  to_host_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  vm_name?: string;
  tenant_name?: string;
  from_host_code?: string;
  to_host_code?: string;
}

export interface BillingLine {
  vm_id: string;
  vm_name: string;
  tenant_id: string;
  tenant_name: string;
  vcpu: number;
  ram_gb: number;
  running_seconds: number;
  cost_inr: number;
  status: VmStatus;
}

export interface BillingSummary {
  tenant_id: string;
  tenant_name: string;
  running_seconds: number;
  cost_inr: number;
  lines: BillingLine[];
}
