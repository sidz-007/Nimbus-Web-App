"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity, ArrowRightLeft, Boxes, Check, CircleDollarSign,
  Clock3, Cpu, HardDrive, LoaderCircle, LogOut, Plus, Power, RefreshCw, Server,
  ShieldCheck, Sparkles, X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { SYSTEM_CONFIG } from "@/lib/config";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import type {
  BillingSummary, Host, NimbusEvent, OsImage, PlacementPolicy, Profile,
  Tenant, VirtualMachine,
} from "@/lib/types";

interface DashboardPayload {
  profile: Profile;
  hosts: Host[];
  tenants: Tenant[];
  images: OsImage[];
  vms: VirtualMachine[];
  events: NimbusEvent[];
  billing: BillingSummary[];
  placementPolicy: PlacementPolicy;
  estimatedKwhSaved: number;
  hostPowerKw: number;
}

interface HeatmapPayload {
  generatedAt: string;
  hosts: Array<{ id: string; code: string; vcpu_capacity: number; ram_capacity_gb: number }>;
  history: Array<{ host_id: string; used_vcpu: number; used_ram_gb: number; power_state: "on" | "off"; recorded_at: string }>;
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);
}

function formatAge(value: string) {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return Math.floor(seconds / 60) + "m ago";
  if (seconds < 86400) return Math.floor(seconds / 3600) + "h ago";
  return Math.floor(seconds / 86400) + "d ago";
}

function formatHours(seconds: number) {
  const hours = seconds / 3600;
  if (hours < 1) return Math.round(seconds / 60) + " min";
  return hours.toFixed(2) + " h";
}

function eventLabel(event: NimbusEvent) {
  const labels: Record<string, string> = {
    created: "VM created",
    started: "VM started",
    stopped: "VM stopped",
    terminated: "VM terminated",
    migrated: "Live migration",
    consolidation_move: "Consolidation move",
    placement_policy_changed: "Placement policy changed",
    host_powered_on: "Host powered on",
    host_powered_off: "Host powered off",
  };
  return labels[event.event_type] ?? event.event_type.replaceAll("_", " ");
}

export default function DashboardClient({ initialProfile }: { initialProfile: Profile }) {
  const router = useRouter();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [workingId, setWorkingId] = useState("");
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", vcpu: "2", ramGb: "4", imageId: "", tenantId: "" });

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) {
        if (response.status === 401) router.replace("/login");
        throw new Error(payload.reason ?? payload.error ?? "Could not load the console.");
      }
      const dashboard = payload as DashboardPayload;
      setData(dashboard);
      setForm((current) => current.imageId || !dashboard.images.length
        ? current
        : { ...current, imageId: dashboard.images[0].id });
      if (initialProfile.role === "admin") {
        const heatResponse = await fetch("/api/admin/heatmap?hours=24", { cache: "no-store" });
        if (heatResponse.ok) setHeatmap(await heatResponse.json() as HeatmapPayload);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load the console.");
    } finally {
      setLoading(false);
    }
  }, [initialProfile.role, router]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void refresh(); }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const currentTenantName = useMemo(() => {
    if (!data || !data.profile.tenant_id) return "";
    return data.tenants.find((tenant) => tenant.id === data.profile.tenant_id)?.name ?? "Tenant";
  }, [data]);

  async function requestJson(url: string, method: string, body?: unknown) {
    const response = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let payload: Record<string, unknown> = {};
    try { payload = await response.json() as Record<string, unknown>; } catch { /* API may have no JSON body */ }
    if (!response.ok) throw new Error(String(payload.reason ?? payload.error ?? "The operation failed."));
    return payload;
  }

  async function perform(id: string, label: string, operation: () => Promise<unknown>) {
    setWorkingId(id);
    setError("");
    try {
      await operation();
      setToast(label);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The operation failed.");
    } finally {
      setWorkingId("");
    }
  }

  async function createVm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = form.name.trim();
    if (!name) return setError("Give the VM a name.");
    await perform("create", "VM created and placed on a host.", async () => {
      await requestJson("/api/vms", "POST", {
        name, vcpu: Number(form.vcpu), ramGb: Number(form.ramGb), imageId: form.imageId,
        tenantId: data?.profile.role === "admin" ? form.tenantId : undefined,
      });
      setModalOpen(false);
      setForm((current) => ({ ...current, name: "" }));
    });
  }

  async function actOnVm(vm: VirtualMachine, action: "start" | "stop" | "terminate") {
    if (action === "terminate" && !window.confirm("Terminate " + vm.name + "? This keeps its event and bill history.")) return;
    await perform(vm.id, "VM " + action + " request completed.", () => requestJson("/api/vms/" + vm.id + "/" + action, "POST"));
  }

  async function migrateVm(vmId: string, targetHostId: string) {
    if (!targetHostId) return;
    await perform(vmId, "Live migration completed.", () => requestJson("/api/vms/" + vmId + "/migrate", "POST", { targetHostId }));
  }

  async function changePolicy(policy: PlacementPolicy) {
    if (policy === data?.placementPolicy) return;
    await perform("policy", "Placement policy updated.", () => requestJson("/api/admin/policy", "PATCH", { policy }));
  }

  async function powerHost(host: Host) {
    const powerState = host.power_state === "on" ? "off" : "on";
    await perform(host.id, "Host powered " + powerState + ".", () => requestJson("/api/admin/hosts/" + host.id + "/power", "POST", { powerState }));
  }

  async function consolidate() {
    if (!window.confirm("Pack running and stopped VMs onto fewer hosts? Every move will be written to the event log.")) return;
    await perform("consolidate", "Host consolidation finished.", () => requestJson("/api/admin/consolidate", "POST"));
  }

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
  }

  const profile = data?.profile ?? initialProfile;
  const isAdmin = profile.role === "admin";
  const totalVms = data?.vms.length ?? 0;
  const runningVms = data?.vms.filter((vm) => vm.status === "running").length ?? 0;
  const runningVcpu = data?.vms.filter((vm) => vm.status === "running").reduce((sum, vm) => sum + vm.vcpu, 0) ?? 0;
  const runningRam = data?.vms.filter((vm) => vm.status === "running").reduce((sum, vm) => sum + vm.ram_gb, 0) ?? 0;
  const visibleBilling = data?.billing ?? [];
  const totalBilled = visibleBilling.reduce((sum, tenant) => sum + tenant.cost_inr, 0);
  const orderedVms = (data?.vms ?? []).slice().sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark"><Boxes size={19} /></span>
          <span>NimbusLab<small>Cloud resource console</small></span>
        </Link>
        <div className="topbar-right">
          <span className="live-pill"><i className="dot" /> Persistent cloud state</span>
          <span className="topbar-email">{profile.display_name} · {isAdmin ? "Platform admin" : currentTenantName}</span>
          <button className="button small ghost" onClick={signOut}><LogOut size={13} /> Sign out</button>
        </div>
      </header>

      <main className="page-wrap">
        <div className="row-between" style={{ alignItems: "end", flexWrap: "wrap" }}>
          <div>
            <span className="eyebrow">{isAdmin ? "Control plane" : "Tenant workspace"} · Unit 1–3</span>
            <h1 className="page-title">{isAdmin ? "Infrastructure overview" : "Your virtual machines"}</h1>
            <p className="page-subtitle">{isAdmin ? "Monitor the shared pool, placement policy, and tenant usage." : "Provision and manage your lab VMs. Your workspace is isolated from other tenants."}</p>
          </div>
          <div className="button-row">
            <button className="button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={13} /> Refresh</button>
            <button className="button primary" onClick={() => { setError(""); setModalOpen(true); }}><Plus size={14} /> Create VM</button>
          </div>
        </div>

        {error && <div className="notice error" style={{ marginTop: 18 }}>{error}</div>}

        <section className="grid metric-grid" style={{ marginTop: 27 }}>
          <MetricCard label={isAdmin ? "Virtual machines" : "Your VMs"} value={totalVms} note={runningVms + " running"} detail="Current workspace inventory" badge={runningVms + " running"} icon={<Server size={14} />} />
          <MetricCard label="Allocated vCPU" value={isAdmin ? runningVcpu + " / " + (SYSTEM_CONFIG.hostCount * SYSTEM_CONFIG.vcpuPerHost) : runningVcpu} note={isAdmin ? "Across the 4-host pool" : "Currently running"} detail={isAdmin ? "Shared capacity across tenants" : "Across your active VMs"} badge={isAdmin ? "Pool capacity" : "Running"} icon={<Cpu size={14} />} />
          <MetricCard label="Allocated RAM" value={isAdmin ? runningRam + " / " + (SYSTEM_CONFIG.hostCount * SYSTEM_CONFIG.ramGbPerHost) + " GB" : runningRam + " GB"} note="RAM is not overcommitted" detail="Measured against host capacity" badge="Within limits" icon={<HardDrive size={14} />} />
          <MetricCard label={isAdmin ? "Tenant billing" : "Accrued bill"} value={formatMoney(totalBilled)} note="Computed from Running intervals" detail="Measured from the event log" badge="Measured" icon={<CircleDollarSign size={14} />} />
        </section>

        {isAdmin && data && (
          <>
            <section className="section-heading">
              <div><h2>Host pool</h2><p>Four simulated hosts · CPU overcommit 1.5× · RAM stays within physical capacity</p></div>
              <div className="row-between" style={{ gap: 12, flexWrap: "wrap" }}>
                <div className="policy-toggle" aria-label="Placement policy">
                  <button className={data.placementPolicy === "best_fit" ? "active" : ""} onClick={() => void changePolicy("best_fit")}>Best-Fit</button>
                  <button className={data.placementPolicy === "first_fit" ? "active" : ""} onClick={() => void changePolicy("first_fit")}>First-Fit</button>
                </div>
                <button className="button small" onClick={() => void consolidate()} disabled={Boolean(workingId)}><Sparkles size={12} /> Consolidate</button>
              </div>
            </section>
            <section className="grid two-grid">
              <div className="card card-pad">
                {loading && !data ? <div className="loading-card" /> : (
                  <div className="host-list">
                    {data.hosts.map((host) => (
                      <HostCard key={host.id} host={host} busy={workingId === host.id} onPower={() => void powerHost(host)} />
                    ))}
                  </div>
                )}
              </div>
              <div className="grid" style={{ gap: 14 }}>
                <div className="card card-pad">
                  <div className="row-between"><div><span className="eyebrow">Placement strategy</span><h2 style={{ margin: "7px 0 5px", fontSize: 16 }}>{data.placementPolicy === "best_fit" ? "Pack the closest fit" : "Use the first available host"}</h2></div><ArrowRightLeft size={18} color="var(--blue)" /></div>
                  <p className="small-text" style={{ marginBottom: 0 }}>Best-Fit picks the feasible host with the least normalized CPU and RAM left after placement. First-Fit checks hosts in H-01 to H-04 order. Ties are resolved by host ID.</p>
                </div>
                <div className="card card-pad">
                  <div className="row-between"><div><span className="eyebrow">Simulated energy</span><div style={{ fontSize: 24, fontWeight: 750, marginTop: 8 }}>{(data.estimatedKwhSaved ?? 0).toFixed(2)} <span style={{ fontSize: 12, color: "var(--text-muted)", fontWeight: 550 }}>kWh</span></div></div><Activity size={18} color="var(--mint)" /></div>
                  <p className="small-text" style={{ marginBottom: 0 }}>Estimate uses {data.hostPowerKw} kW per powered-off host. Current saving rate: {((data.hosts.filter((host) => host.power_state === "off").length) * data.hostPowerKw).toFixed(2)} kWh per hour.</p>
                </div>
              </div>
            </section>
            <section className="section-heading"><div><h2>Host utilization · last 24 hours</h2><p>Event-driven snapshots; color shows the higher CPU or RAM utilization.</p></div><span className="small-text">Low · medium · high</span></section>
            <div className="card card-pad">
              {heatmap ? <HostHeatmap payload={heatmap} /> : <div className="empty">No utilization snapshots yet. Create, stop, start, or migrate a VM to begin the timeline.</div>}
            </div>
          </>
        )}

        <section className="section-heading">
          <div><h2>VM inventory</h2><p>{isAdmin ? "All tenants · " : currentTenantName + " · "}{totalVms} total virtual machines</p></div>
          {isAdmin && <span className="small-text"><ShieldCheck size={12} style={{ display: "inline", marginRight: 5 }} />Tenant isolation enforced by database policies</span>}
        </section>
        <section className="card table-wrap">
          {loading && !data ? <div className="card-pad"><div className="loading-card" /></div> : !orderedVms.length ? (
            <div className="empty">No virtual machines yet. Create one to see how the pool places it.</div>
          ) : (
            <table>
              <thead><tr><th>VM</th>{isAdmin && <th>Tenant</th>}<th>Host</th><th>Resources</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead>
              <tbody>
                {orderedVms.map((vm) => (
                  <tr key={vm.id}>
                    <td><span className="vm-name">{vm.name}</span><span className="subtext">{vm.image_name}</span></td>
                    {isAdmin && <td>{vm.tenant_name}</td>}
                    <td>{vm.host_code ?? "Host"}</td>
                    <td>{vm.vcpu} vCPU · {vm.ram_gb} GB</td>
                    <td><span className={"status-pill " + vm.status}>{vm.status}</span></td>
                    <td>{formatAge(vm.created_at)}</td>
                    <td><div className="button-row">
                      {vm.status === "running" && <button className="button small" disabled={Boolean(workingId)} onClick={() => void actOnVm(vm, "stop")}>Stop</button>}
                      {vm.status === "stopped" && <button className="button small" disabled={Boolean(workingId)} onClick={() => void actOnVm(vm, "start")}>Start</button>}
                      {vm.status !== "terminated" && <button className="button small danger" disabled={Boolean(workingId)} onClick={() => void actOnVm(vm, "terminate")}>Terminate</button>}
                      {isAdmin && vm.status === "running" && data && <MigrationControl vm={vm} hosts={data.hosts} busy={Boolean(workingId)} onMigrate={migrateVm} />}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="grid two-grid" style={{ marginTop: 26 }}>
          <div>
            <div className="section-heading" style={{ marginTop: 0 }}><div><h2>{isAdmin ? "Tenant bills" : "Your bill"}</h2><p>₹3 per vCPU-hour + ₹0.50 per GB-hour of RAM while Running.</p></div></div>
            <div className="card card-pad">
              {!visibleBilling.length ? <div className="empty">Running periods will appear here after you create a VM.</div> : visibleBilling.map((summary) => (
                <div key={summary.tenant_id} style={{ paddingBottom: 14, marginBottom: 14, borderBottom: "1px solid var(--line)" }}>
                  <div className="row-between" style={{ marginBottom: 8 }}><strong style={{ fontSize: 12 }}>{isAdmin ? summary.tenant_name : "Accrued total"}</strong><span style={{ fontWeight: 750 }}>{formatMoney(summary.cost_inr)}</span></div>
                  {summary.lines.map((line) => (
                    <div className="bill-row" key={line.vm_id}>
                      <span>{line.vm_name} <span className="subtext" style={{ display: "inline" }}>· {formatHours(line.running_seconds)} running</span></span>
                      <strong>{formatMoney(line.cost_inr)}</strong>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="section-heading" style={{ marginTop: 0 }}><div><h2>Event log</h2><p>Persistent audit trail for lifecycle, placement, and migrations.</p></div><Clock3 size={16} color="var(--text-muted)" /></div>
            <div className="card card-pad">
              {!data?.events.length ? <div className="empty">No events recorded yet.</div> : data.events.slice(0, 9).map((event) => (
                <div className="event-line" key={event.id}>
                  <span className="event-dot" />
                  <div><div className="event-type">{eventLabel(event)}{event.vm_name ? " · " + event.vm_name : ""}</div>
                    <div className="event-detail">{isAdmin && event.tenant_name ? event.tenant_name + " · " : ""}{event.from_host_code && event.to_host_code ? event.from_host_code + " → " + event.to_host_code : event.to_host_code ? "Placed on " + event.to_host_code : ""}</div></div>
                  <span className="event-time">{formatAge(event.created_at)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="footer row-between" style={{ marginTop: 28, flexWrap: "wrap" }}>
          <span>NimbusLab · Simulated IaaS pool · No real compute charges</span>
          <span>GET <Link className="inline-link" href="/health" target="_blank">/health</Link> · <Link className="inline-link" href="/setup" target="_blank">Setup guide</Link></span>
        </div>
      </main>

      {modalOpen && data && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setModalOpen(false); }}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="create-title">
            <div className="modal-head">
              <div><span className="eyebrow">On-demand self-service</span><h2 id="create-title">Create a virtual machine</h2><p>New VMs start in Running state and are metered from their start event.</p></div>
              <button className="button small ghost" aria-label="Close dialog" onClick={() => setModalOpen(false)}><X size={14} /></button>
            </div>
            <form onSubmit={createVm} style={{ display: "grid", gap: 14 }}>
              <div className="form-grid">
                <div className="field full"><label htmlFor="vm-name">VM name</label><input id="vm-name" className="input" maxLength={48} required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. robotics-lab-01" /></div>
                {isAdmin && <div className="field full"><label htmlFor="tenant-id">Tenant</label><select id="tenant-id" className="select" required value={form.tenantId || data.tenants[0]?.id || ""} onChange={(event) => setForm({ ...form, tenantId: event.target.value })}>{data.tenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}</select></div>}
                <div className="field"><label htmlFor="vcpu">vCPU (1–24)</label><input id="vcpu" className="input" type="number" min="1" max="24" step="1" required value={form.vcpu} onChange={(event) => setForm({ ...form, vcpu: event.target.value })} /></div>
                <div className="field"><label htmlFor="ram">RAM (1–32 GB)</label><input id="ram" className="input" type="number" min="1" max="32" step="1" required value={form.ramGb} onChange={(event) => setForm({ ...form, ramGb: event.target.value })} /></div>
                <div className="field full"><label htmlFor="image">OS image</label><select id="image" className="select" required value={form.imageId} onChange={(event) => setForm({ ...form, imageId: event.target.value })}>{data.images.map((image) => <option key={image.id} value={image.id}>{image.name} · {image.family}</option>)}</select></div>
              </div>
              <div className="notice">Placement uses {data.placementPolicy === "best_fit" ? "Best-Fit" : "First-Fit"}. If no powered-on host has enough CPU and RAM, the console returns the exact available capacity by host.</div>
              {error && <div className="notice error">{error}</div>}
              <div className="button-row" style={{ justifyContent: "end" }}>
                <button className="button" type="button" onClick={() => setModalOpen(false)}>Cancel</button>
                <button className="button primary" type="submit" disabled={Boolean(workingId)}>{workingId === "create" ? <LoaderCircle size={14} className="animate-spin" /> : <><Plus size={14} /> Create and place</>}</button>
              </div>
            </form>
          </div>
        </div>
      )}
      {toast && <div className="toast"><Check size={13} style={{ display: "inline", marginRight: 7, color: "var(--mint)" }} />{toast}</div>}
    </div>
  );
}

function MetricCard({ label, value, note, detail, badge, icon }: { label: string; value: string | number; note: string; detail: string; badge: string; icon: ReactNode }) {
  return (
    <Card className="metric-card @container/card">
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">{value}</CardTitle>
        <CardAction><Badge variant="outline" className="metric-badge">{icon}{badge}</Badge></CardAction>
      </CardHeader>
      <CardFooter className="flex-col items-start">
        <div className="metric-note">{note}</div>
        <div className="metric-detail">{detail}</div>
      </CardFooter>
    </Card>
  );
}

function HostCard({ host, busy, onPower }: { host: Host; busy: boolean; onPower: () => void }) {
  const cpuPct = Math.min(100, (host.used_vcpu / host.vcpu_capacity) * 100);
  const ramPct = Math.min(100, (host.used_ram_gb / host.ram_capacity_gb) * 100);
  return (
    <div className="host-card">
      <div className="host-head">
        <div><div className="host-name"><Server size={13} style={{ display: "inline", marginRight: 6 }} />{host.code}</div><div className="host-spec">{host.physical_cores} physical cores · {host.vcpu_capacity} virtual vCPU · {host.ram_capacity_gb} GB RAM</div></div>
        <div className="button-row">
          <span className={"status-pill " + (host.power_state === "on" ? "running" : "stopped")}>{host.power_state === "on" ? "Powered on" : "Powered off"}</span>
          <button className="button small" disabled={busy} onClick={onPower}><Power size={11} /> {host.power_state === "on" ? "Power off" : "Power on"}</button>
        </div>
      </div>
      <div className="capacity-row"><span>vCPU</span><div className="bar"><span style={{ width: cpuPct + "%" }} /></div><span>{host.used_vcpu} used · {Math.max(0, host.vcpu_capacity - host.used_vcpu)} free</span></div>
      <div className="capacity-row"><span>RAM</span><div className="bar ram"><span style={{ width: ramPct + "%" }} /></div><span>{host.used_ram_gb} GB used · {Math.max(0, host.ram_capacity_gb - host.used_ram_gb)} GB free</span></div>
    </div>
  );
}

function MigrationControl({ vm, hosts, busy, onMigrate }: { vm: VirtualMachine; hosts: Host[]; busy: boolean; onMigrate: (vmId: string, hostId: string) => Promise<void> }) {
  const targets = hosts.filter((host) => host.id !== vm.host_id && host.power_state === "on");
  const [target, setTarget] = useState("");
  if (!targets.length) return null;
  return (
    <div className="button-row" style={{ gap: 4 }}>
      <select className="select" aria-label={"Target host for " + vm.name} style={{ minHeight: 29, width: 95, padding: "0 6px", fontSize: 9 }} value={target} onChange={(event) => setTarget(event.target.value)}>
        <option value="">Move to…</option>{targets.map((host) => <option key={host.id} value={host.id}>{host.code}</option>)}
      </select>
      <button className="button small" disabled={busy || !target} onClick={() => void onMigrate(vm.id, target)}><ArrowRightLeft size={10} /></button>
    </div>
  );
}

function HostHeatmap({ payload }: { payload: HeatmapPayload }) {
  const hours = Array.from({ length: 24 }, (_, index) => index);
  const now = new Date(payload.generatedAt).getTime();
  return (
    <div>
      {payload.hosts.map((host) => {
        const snapshots = payload.history.filter((item) => item.host_id === host.id).slice().sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime());
        const cells = hours.map((index) => {
          const at = now - (23 - index) * 3_600_000;
          const last = snapshots.filter((item) => new Date(item.recorded_at).getTime() <= at).at(-1);
          if (!last) return "heat-cell";
          const utilization = Math.max(last.used_vcpu / host.vcpu_capacity, last.used_ram_gb / host.ram_capacity_gb);
          if (last.power_state === "off") return "heat-cell";
          return "heat-cell " + (utilization >= .75 ? "high" : utilization >= .4 ? "mid" : "low");
        });
        return <div key={host.id} className="heatmap" style={{ marginBottom: 7 }}><span className="heatmap-label">{host.code}</span>{cells.map((className, index) => <span key={index} className={className} title={"Hour " + index + " · " + host.code} />)}</div>;
      })}
      <div className="heat-hours"><span />{hours.map((hour, index) => <span key={hour} style={{ textAlign: "center" }}>{index % 6 === 0 ? 23 - index + "h" : ""}</span>)}</div>
      <div className="small-text" style={{ marginTop: 13 }}>Snapshot history is stored in Postgres alongside placement and lifecycle events. Empty cells mean no sample was recorded for that hour.</div>
    </div>
  );
}
