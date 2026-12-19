-- NimbusLab v1: simulated infrastructure only; no real virtual machines are created.
create extension if not exists pgcrypto;

create table if not exists public.tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Student',
  role text not null check (role in ('admin', 'tenant')),
  tenant_id uuid references public.tenants(id),
  created_at timestamptz not null default now(),
  constraint profiles_role_tenant_check check (
    (role = 'admin' and tenant_id is null) or
    (role = 'tenant' and tenant_id is not null)
  )
);

create table if not exists public.hosts (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  physical_cores integer not null check (physical_cores > 0),
  vcpu_capacity integer not null check (vcpu_capacity > 0),
  ram_capacity_gb integer not null check (ram_capacity_gb > 0),
  power_state text not null default 'on' check (power_state in ('on', 'off')),
  powered_off_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.os_images (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  family text not null,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.system_settings (
  id smallint primary key default 1 check (id = 1),
  placement_policy text not null default 'best_fit' check (placement_policy in ('best_fit', 'first_fit')),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);

create table if not exists public.vms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 48),
  tenant_id uuid not null references public.tenants(id),
  host_id uuid not null references public.hosts(id),
  image_id uuid not null references public.os_images(id),
  vcpu integer not null check (vcpu between 1 and 24),
  ram_gb integer not null check (ram_gb between 1 and 32),
  status text not null default 'running' check (status in ('running', 'stopped', 'terminated')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists vms_active_tenant_name_uq
  on public.vms (tenant_id, lower(name))
  where status <> 'terminated';
create index if not exists vms_host_status_idx on public.vms (host_id, status);
create index if not exists vms_tenant_created_idx on public.vms (tenant_id, created_at desc);

create table if not exists public.events (
  id bigint generated always as identity primary key,
  vm_id uuid references public.vms(id),
  tenant_id uuid references public.tenants(id),
  actor_id uuid references auth.users(id),
  event_type text not null check (event_type in (
    'created', 'started', 'stopped', 'terminated', 'migrated',
    'placement_policy_changed', 'host_powered_on', 'host_powered_off', 'consolidation_move'
  )),
  from_host_id uuid references public.hosts(id),
  to_host_id uuid references public.hosts(id),
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists events_tenant_created_idx on public.events (tenant_id, created_at desc);
create index if not exists events_vm_created_idx on public.events (vm_id, created_at);

create table if not exists public.host_usage_history (
  id bigint generated always as identity primary key,
  host_id uuid not null references public.hosts(id),
  event_id bigint references public.events(id),
  used_vcpu integer not null default 0,
  used_ram_gb integer not null default 0,
  power_state text not null check (power_state in ('on', 'off')),
  recorded_at timestamptz not null default now()
);
create index if not exists host_usage_time_idx on public.host_usage_history (host_id, recorded_at desc);

insert into public.tenants (id, slug, name) values
  ('10000000-0000-0000-0000-000000000001', 'robotics-club', 'Robotics Club'),
  ('10000000-0000-0000-0000-000000000002', 'coding-club', 'Coding Club')
on conflict (slug) do update set name = excluded.name;

insert into public.hosts (id, code, physical_cores, vcpu_capacity, ram_capacity_gb) values
  ('20000000-0000-0000-0000-000000000001', 'H-01', 16, 24, 32),
  ('20000000-0000-0000-0000-000000000002', 'H-02', 16, 24, 32),
  ('20000000-0000-0000-0000-000000000003', 'H-03', 16, 24, 32),
  ('20000000-0000-0000-0000-000000000004', 'H-04', 16, 24, 32)
on conflict (code) do update set
  physical_cores = excluded.physical_cores,
  vcpu_capacity = excluded.vcpu_capacity,
  ram_capacity_gb = excluded.ram_capacity_gb;

insert into public.os_images (id, slug, name, family, description) values
  ('30000000-0000-0000-0000-000000000001', 'ubuntu-lts', 'Ubuntu LTS', 'Linux', 'General purpose lab image'),
  ('30000000-0000-0000-0000-000000000002', 'debian', 'Debian', 'Linux', 'Minimal stable Linux image'),
  ('30000000-0000-0000-0000-000000000003', 'rocky-linux', 'Rocky Linux', 'Linux', 'Enterprise-compatible lab image'),
  ('30000000-0000-0000-0000-000000000004', 'alpine', 'Alpine Linux', 'Linux', 'Lightweight container lab image')
on conflict (slug) do update set
  name = excluded.name,
  family = excluded.family,
  description = excluded.description;

insert into public.system_settings (id, placement_policy)
values (1, 'best_fit')
on conflict (id) do nothing;

create or replace function public.is_nimbus_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = auth.uid() and p.role = 'admin'
  );
$$;

create or replace function public.current_nimbus_tenant_id()
returns uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select p.tenant_id
  from public.profiles p
  where p.user_id = auth.uid() and p.role = 'tenant'
  limit 1;
$$;

create or replace function public.capture_host_usage(p_host_id uuid, p_event_id bigint default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  used_cpu integer;
  used_ram integer;
  host_power text;
begin
  select
    coalesce(sum(v.vcpu) filter (where v.status = 'running'), 0)::integer,
    coalesce(sum(v.ram_gb) filter (where v.status = 'running'), 0)::integer
  into used_cpu, used_ram
  from public.vms v
  where v.host_id = p_host_id;

  select h.power_state into host_power from public.hosts h where h.id = p_host_id;
  if host_power is null then return; end if;

  insert into public.host_usage_history (host_id, event_id, used_vcpu, used_ram_gb, power_state)
  values (p_host_id, p_event_id, used_cpu, used_ram, host_power);
end;
$$;

do $$
declare
  seeded_host record;
begin
  for seeded_host in select h.id from public.hosts h loop
    perform public.capture_host_usage(seeded_host.id, null);
  end loop;
end;
$$;

create or replace function public.create_nimbus_vm(
  p_name text,
  p_vcpu integer,
  p_ram_gb integer,
  p_image_id uuid,
  p_tenant_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
  caller_role text;
  caller_tenant uuid;
  target_tenant uuid;
  policy text;
  chosen_host record;
  vm_id uuid;
  event_id bigint;
  host_reasons text;
begin
  select p.role, p.tenant_id into caller_role, caller_tenant
  from public.profiles p where p.user_id = caller_id;
  if caller_role is null then
    raise exception using errcode = '42501', message = 'No NimbusLab profile is assigned to this account.';
  end if;

  if caller_role = 'admin' then
    target_tenant := p_tenant_id;
    if target_tenant is null then
      raise exception using errcode = '22023', message = 'Choose a tenant for this VM.';
    end if;
  else
    target_tenant := caller_tenant;
    if p_tenant_id is not null and p_tenant_id <> caller_tenant then
      raise exception using errcode = '42501', message = 'You can create VMs only for your tenant.';
    end if;
  end if;

  if p_name is null or char_length(trim(p_name)) < 1 or char_length(trim(p_name)) > 48 then
    raise exception using errcode = '22023', message = 'VM name must contain 1 to 48 characters.';
  end if;
  if p_vcpu is null or p_vcpu < 1 or p_vcpu > 24 then
    raise exception using errcode = '22023', message = 'vCPU must be between 1 and 24.';
  end if;
  if p_ram_gb is null or p_ram_gb < 1 or p_ram_gb > 32 then
    raise exception using errcode = '22023', message = 'RAM must be between 1 and 32 GB.';
  end if;
  if not exists (select 1 from public.tenants t where t.id = target_tenant) then
    raise exception using errcode = '22023', message = 'The selected tenant does not exist.';
  end if;
  if not exists (select 1 from public.os_images i where i.id = p_image_id) then
    raise exception using errcode = '22023', message = 'Choose an available OS image.';
  end if;

  perform h.id from public.hosts h order by h.code for update;
  select s.placement_policy into policy from public.system_settings s where s.id = 1;
  policy := coalesce(policy, 'best_fit');

  select
    h.id,
    h.code,
    h.vcpu_capacity,
    h.ram_capacity_gb,
    coalesce(sum(v.vcpu) filter (where v.status = 'running'), 0)::integer as used_vcpu,
    coalesce(sum(v.ram_gb) filter (where v.status = 'running'), 0)::integer as used_ram
  into chosen_host
  from public.hosts h
  left join public.vms v on v.host_id = h.id
  where h.power_state = 'on'
  group by h.id
  having h.vcpu_capacity - coalesce(sum(v.vcpu) filter (where v.status = 'running'), 0) >= p_vcpu
     and h.ram_capacity_gb - coalesce(sum(v.ram_gb) filter (where v.status = 'running'), 0) >= p_ram_gb
  order by
    case when policy = 'first_fit' then h.code end asc nulls last,
    case when policy = 'best_fit' then
      (h.vcpu_capacity - coalesce(sum(v.vcpu) filter (where v.status = 'running'), 0) - p_vcpu)::numeric / h.vcpu_capacity
      + (h.ram_capacity_gb - coalesce(sum(v.ram_gb) filter (where v.status = 'running'), 0) - p_ram_gb)::numeric / h.ram_capacity_gb
    end asc nulls last,
    h.code asc
  limit 1;

  if chosen_host.id is null then
    select string_agg(
      format('%s has %s vCPU and %s GB RAM free', h.code,
        greatest(h.vcpu_capacity - coalesce(usage.used_vcpu, 0), 0),
        greatest(h.ram_capacity_gb - coalesce(usage.used_ram, 0), 0)),
      '; ' order by h.code)
    into host_reasons
    from public.hosts h
    left join (
      select v.host_id, sum(v.vcpu)::integer as used_vcpu, sum(v.ram_gb)::integer as used_ram
      from public.vms v where v.status = 'running' group by v.host_id
    ) usage on usage.host_id = h.id
    where h.power_state = 'on';
    raise exception using errcode = 'P0001',
      message = format('No host can fit this VM (%s vCPU, %s GB RAM). %s.', p_vcpu, p_ram_gb, coalesce(host_reasons, 'All hosts are powered off'));
  end if;

  insert into public.vms (name, tenant_id, host_id, image_id, vcpu, ram_gb, status)
  values (trim(p_name), target_tenant, chosen_host.id, p_image_id, p_vcpu, p_ram_gb, 'running')
  returning id into vm_id;

  insert into public.events (vm_id, tenant_id, actor_id, event_type, to_host_id, details)
  values (vm_id, target_tenant, caller_id, 'created', chosen_host.id,
    jsonb_build_object('name', trim(p_name), 'vcpu', p_vcpu, 'ram_gb', p_ram_gb, 'image_id', p_image_id));
  insert into public.events (vm_id, tenant_id, actor_id, event_type, to_host_id, details)
  values (vm_id, target_tenant, caller_id, 'started', chosen_host.id, jsonb_build_object('reason', 'created running'));
  returning id into event_id;
  perform public.capture_host_usage(chosen_host.id, event_id);
  return vm_id;
end;
$$;

create or replace function public.set_nimbus_vm_state(p_vm_id uuid, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
  caller_role text;
  caller_tenant uuid;
  vm_row public.vms%rowtype;
  host_row public.hosts%rowtype;
  used_cpu integer;
  used_ram integer;
  event_id bigint;
  event_type text;
begin
  select p.role, p.tenant_id into caller_role, caller_tenant
  from public.profiles p where p.user_id = caller_id;
  if caller_role is null then
    raise exception using errcode = '42501', message = 'No NimbusLab profile is assigned to this account.';
  end if;

  perform h.id from public.hosts h order by h.code for update;
  select * into vm_row from public.vms v where v.id = p_vm_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'VM not found.'; end if;
  if caller_role <> 'admin' and vm_row.tenant_id <> caller_tenant then
    raise exception using errcode = '42501', message = 'This VM belongs to another tenant.';
  end if;
  if p_action not in ('start', 'stop', 'terminate') then
    raise exception using errcode = '22023', message = 'Choose start, stop, or terminate.';
  end if;

  select * into host_row from public.hosts h where h.id = vm_row.host_id for update;
  if p_action = 'start' then
    if vm_row.status <> 'stopped' then
      raise exception using errcode = 'P0001', message = format('Start rejected: VM is currently %s.', vm_row.status);
    end if;
    if host_row.power_state <> 'on' then
      raise exception using errcode = 'P0001', message = format('Restart rejected: host %s is powered off. Ask an admin to power it on.', host_row.code);
    end if;
    select coalesce(sum(v.vcpu), 0)::integer, coalesce(sum(v.ram_gb), 0)::integer
    into used_cpu, used_ram
    from public.vms v where v.host_id = vm_row.host_id and v.status = 'running';
    if host_row.vcpu_capacity - used_cpu < vm_row.vcpu or host_row.ram_capacity_gb - used_ram < vm_row.ram_gb then
      raise exception using errcode = 'P0001',
        message = format('Restart rejected: host %s has %s vCPU and %s GB RAM free; VM needs %s vCPU and %s GB RAM.',
          host_row.code, greatest(host_row.vcpu_capacity - used_cpu, 0), greatest(host_row.ram_capacity_gb - used_ram, 0),
          vm_row.vcpu, vm_row.ram_gb);
    end if;
    update public.vms set status = 'running', updated_at = now() where id = p_vm_id;
    event_type := 'started';
  elsif p_action = 'stop' then
    if vm_row.status <> 'running' then
      raise exception using errcode = 'P0001', message = format('Stop rejected: VM is currently %s.', vm_row.status);
    end if;
    update public.vms set status = 'stopped', updated_at = now() where id = p_vm_id;
    event_type := 'stopped';
  else
    if vm_row.status = 'terminated' then
      raise exception using errcode = 'P0001', message = 'Terminate rejected: VM is already terminated.';
    end if;
    update public.vms set status = 'terminated', updated_at = now() where id = p_vm_id;
    event_type := 'terminated';
  end if;

  insert into public.events (vm_id, tenant_id, actor_id, event_type, from_host_id, to_host_id)
  values (p_vm_id, vm_row.tenant_id, caller_id, event_type,
    case when p_action in ('stop', 'terminate') then vm_row.host_id else null end,
    case when p_action = 'start' then vm_row.host_id else null end)
  returning id into event_id;
  perform public.capture_host_usage(vm_row.host_id, event_id);
  return jsonb_build_object('ok', true, 'vm_id', p_vm_id, 'status',
    case when p_action = 'start' then 'running'
      when p_action = 'stop' then 'stopped'
      else 'terminated' end);
end;
$$;

create or replace function public.migrate_nimbus_vm(p_vm_id uuid, p_target_host_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
  vm_row public.vms%rowtype;
  target public.hosts%rowtype;
  used_cpu integer;
  used_ram integer;
  event_id bigint;
begin
  if not public.is_nimbus_admin() then
    raise exception using errcode = '42501', message = 'Only an admin can migrate VMs.';
  end if;
  perform h.id from public.hosts h order by h.code for update;
  select * into vm_row from public.vms v where v.id = p_vm_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'VM not found.'; end if;
  if vm_row.status <> 'running' then raise exception using errcode = 'P0001', message = 'Only a running VM can be live-migrated.'; end if;
  if vm_row.host_id = p_target_host_id then raise exception using errcode = 'P0001', message = 'VM is already on that host.'; end if;

  select * into target from public.hosts h where h.id = p_target_host_id;
  if not found then raise exception using errcode = 'P0002', message = 'Target host not found.'; end if;
  if target.power_state <> 'on' then raise exception using errcode = 'P0001', message = format('Migration rejected: target host %s is powered off.', target.code); end if;

  select coalesce(sum(v.vcpu), 0)::integer, coalesce(sum(v.ram_gb), 0)::integer
  into used_cpu, used_ram
  from public.vms v where v.host_id = target.id and v.status = 'running';
  if target.vcpu_capacity - used_cpu < vm_row.vcpu or target.ram_capacity_gb - used_ram < vm_row.ram_gb then
    raise exception using errcode = 'P0001',
      message = format('Migration rejected: host %s has %s vCPU and %s GB RAM free; VM needs %s vCPU and %s GB RAM.',
        target.code, greatest(target.vcpu_capacity - used_cpu, 0), greatest(target.ram_capacity_gb - used_ram, 0),
        vm_row.vcpu, vm_row.ram_gb);
  end if;

  update public.vms set host_id = target.id, updated_at = now() where id = p_vm_id;
  insert into public.events (vm_id, tenant_id, actor_id, event_type, from_host_id, to_host_id)
  values (p_vm_id, vm_row.tenant_id, caller_id, 'migrated', vm_row.host_id, target.id)
  returning id into event_id;
  perform public.capture_host_usage(vm_row.host_id, event_id);
  perform public.capture_host_usage(target.id, event_id);
  return jsonb_build_object('ok', true, 'vm_id', p_vm_id, 'from_host_id', vm_row.host_id, 'to_host_id', target.id);
end;
$$;

create or replace function public.set_nimbus_placement_policy(p_policy text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
begin
  if not public.is_nimbus_admin() then raise exception using errcode = '42501', message = 'Only an admin can change placement policy.'; end if;
  if p_policy not in ('best_fit', 'first_fit') then raise exception using errcode = '22023', message = 'Policy must be best_fit or first_fit.'; end if;
  insert into public.system_settings (id, placement_policy, updated_by, updated_at)
  values (1, p_policy, caller_id, now())
  on conflict (id) do update set placement_policy = excluded.placement_policy, updated_by = excluded.updated_by, updated_at = now();
  insert into public.events (actor_id, event_type, details) values (caller_id, 'placement_policy_changed', jsonb_build_object('policy', p_policy));
  return jsonb_build_object('ok', true, 'placement_policy', p_policy);
end;
$$;

create or replace function public.set_nimbus_host_power(p_host_id uuid, p_power_state text)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  caller_id uuid := auth.uid();
  host_row public.hosts%rowtype;
  event_id bigint;
begin
  if not public.is_nimbus_admin() then raise exception using errcode = '42501', message = 'Only an admin can change host power state.'; end if;
  if p_power_state not in ('on', 'off') then raise exception using errcode = '22023', message = 'Power state must be on or off.'; end if;
  select * into host_row from public.hosts h where h.id = p_host_id for update;
  if not found then raise exception using errcode = 'P0002', message = 'Host not found.'; end if;
  if host_row.power_state = p_power_state then return jsonb_build_object('ok', true, 'power_state', p_power_state); end if;
  if p_power_state = 'off' and exists (
    select 1 from public.vms v where v.host_id = p_host_id and v.status <> 'terminated'
  ) then
    raise exception using errcode = 'P0001', message = format('Host %s still has active or stopped VMs assigned.', host_row.code);
  end if;
  update public.hosts set power_state = p_power_state,
    powered_off_at = case when p_power_state = 'off' then now() else null end
  where id = p_host_id;
  insert into public.events (actor_id, event_type, details)
  values (caller_id, case when p_power_state = 'off' then 'host_powered_off' else 'host_powered_on' end,
    jsonb_build_object('host_id', p_host_id, 'code', host_row.code))
  returning id into event_id;
  perform public.capture_host_usage(p_host_id, event_id);
  return jsonb_build_object('ok', true, 'host_id', p_host_id, 'power_state', p_power_state);
end;
$$;

create or replace function public.consolidate_nimbus_hosts()
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  vm_row record;
  target_host_id uuid;
  required_cpu integer;
  required_ram integer;
  moved_count integer := 0;
  powered_off_count integer := 0;
  event_id bigint;
  old_host_id uuid;
  host_row record;
begin
  if not public.is_nimbus_admin() then raise exception using errcode = '42501', message = 'Only an admin can consolidate hosts.'; end if;
  perform h.id from public.hosts h order by h.code for update;

  create temporary table nimbus_consolidation_plan (
    vm_id uuid primary key,
    target_host_id uuid not null
  ) on commit drop;

  for vm_row in
    select v.id, v.host_id, v.vcpu, v.ram_gb, v.status
    from public.vms v
    where v.status in ('running', 'stopped')
    order by (v.status = 'running') desc,
      greatest(v.vcpu::numeric / 24, v.ram_gb::numeric / 32) desc,
      v.id
  loop
    required_cpu := case when vm_row.status = 'running' then vm_row.vcpu else 0 end;
    required_ram := case when vm_row.status = 'running' then vm_row.ram_gb else 0 end;

    select h.id into target_host_id
    from public.hosts h
    left join (
      select p.target_host_id,
        count(*)::integer as assigned_count,
        coalesce(sum(v.vcpu) filter (where v.status = 'running'), 0)::integer as used_cpu,
        coalesce(sum(v.ram_gb) filter (where v.status = 'running'), 0)::integer as used_ram
      from nimbus_consolidation_plan p
      join public.vms v on v.id = p.vm_id
      group by p.target_host_id
    ) u on u.target_host_id = h.id
    where h.vcpu_capacity - coalesce(u.used_cpu, 0) >= required_cpu
      and h.ram_capacity_gb - coalesce(u.used_ram, 0) >= required_ram
    order by
      case when coalesce(u.assigned_count, 0) > 0 then 0 else 1 end,
      case when vm_row.status = 'running' then
        (h.vcpu_capacity - coalesce(u.used_cpu, 0) - required_cpu)::numeric / h.vcpu_capacity
        + (h.ram_capacity_gb - coalesce(u.used_ram, 0) - required_ram)::numeric / h.ram_capacity_gb
      else 0 end,
      h.code
    limit 1;
    if target_host_id is null then
      raise exception using errcode = 'P0001', message = 'Consolidation was cancelled because the active VMs do not fit in the host pool.';
    end if;
    insert into nimbus_consolidation_plan (vm_id, target_host_id) values (vm_row.id, target_host_id);
  end loop;

  for vm_row in
    select v.id, v.tenant_id, v.host_id, p.target_host_id
    from public.vms v join nimbus_consolidation_plan p on p.vm_id = v.id
    where v.host_id <> p.target_host_id
  loop
    old_host_id := vm_row.host_id;
    update public.vms set host_id = vm_row.target_host_id, updated_at = now() where id = vm_row.id;
    insert into public.events (vm_id, tenant_id, actor_id, event_type, from_host_id, to_host_id, details)
    values (vm_row.id, vm_row.tenant_id, auth.uid(), 'consolidation_move', old_host_id, vm_row.target_host_id, '{}'::jsonb)
    returning id into event_id;
    moved_count := moved_count + 1;
  end loop;

  for host_row in select h.id, h.code, h.power_state from public.hosts h loop
    if exists (select 1 from nimbus_consolidation_plan p where p.target_host_id = host_row.id) then
      update public.hosts set power_state = 'on', powered_off_at = null where id = host_row.id;
    else
      if host_row.power_state <> 'off' then
        powered_off_count := powered_off_count + 1;
        insert into public.events (actor_id, event_type, details)
        values (auth.uid(), 'host_powered_off', jsonb_build_object('host_id', host_row.id, 'code', host_row.code, 'reason', 'consolidation'));
      end if;
      update public.hosts set power_state = 'off', powered_off_at = coalesce(powered_off_at, now()) where id = host_row.id;
    end if;
  end loop;

  for host_row in select h.id from public.hosts h loop
    perform public.capture_host_usage(host_row.id, null);
  end loop;

  return jsonb_build_object(
    'ok', true,
    'moved_vms', moved_count,
    'powered_off_hosts', powered_off_count,
    'estimated_kwh_saved_per_hour', powered_off_count * 0.25
  );
end;
$$;

alter table public.tenants enable row level security;
alter table public.profiles enable row level security;
alter table public.hosts enable row level security;
alter table public.os_images enable row level security;
alter table public.system_settings enable row level security;
alter table public.vms enable row level security;
alter table public.events enable row level security;
alter table public.host_usage_history enable row level security;

drop policy if exists profiles_read_self_or_admin on public.profiles;
create policy profiles_read_self_or_admin on public.profiles
  for select to authenticated using (user_id = auth.uid() or public.is_nimbus_admin());

drop policy if exists tenants_read_members on public.tenants;
create policy tenants_read_members on public.tenants
  for select to authenticated using (public.is_nimbus_admin() or id = public.current_nimbus_tenant_id());

drop policy if exists hosts_admin_read on public.hosts;
create policy hosts_admin_read on public.hosts
  for select to authenticated using (public.is_nimbus_admin());

drop policy if exists images_authenticated_read on public.os_images;
create policy images_authenticated_read on public.os_images
  for select to authenticated using (auth.uid() is not null);

drop policy if exists settings_authenticated_read on public.system_settings;
create policy settings_authenticated_read on public.system_settings
  for select to authenticated using (auth.uid() is not null);

drop policy if exists vms_tenant_read on public.vms;
create policy vms_tenant_read on public.vms
  for select to authenticated using (public.is_nimbus_admin() or tenant_id = public.current_nimbus_tenant_id());

drop policy if exists events_tenant_read on public.events;
create policy events_tenant_read on public.events
  for select to authenticated using (public.is_nimbus_admin() or tenant_id = public.current_nimbus_tenant_id());

drop policy if exists usage_admin_read on public.host_usage_history;
create policy usage_admin_read on public.host_usage_history
  for select to authenticated using (public.is_nimbus_admin());

grant select on public.tenants, public.profiles, public.hosts, public.os_images,
  public.system_settings, public.vms, public.events, public.host_usage_history to authenticated;

revoke all on function public.capture_host_usage(uuid, bigint) from public, anon, authenticated;
revoke all on function public.create_nimbus_vm(text, integer, integer, uuid, uuid) from public, anon;
revoke all on function public.set_nimbus_vm_state(uuid, text) from public, anon;
revoke all on function public.migrate_nimbus_vm(uuid, uuid) from public, anon;
revoke all on function public.set_nimbus_placement_policy(text) from public, anon;
revoke all on function public.set_nimbus_host_power(uuid, text) from public, anon;
revoke all on function public.consolidate_nimbus_hosts() from public, anon;

grant execute on function public.is_nimbus_admin() to authenticated;
grant execute on function public.current_nimbus_tenant_id() to authenticated;
grant execute on function public.create_nimbus_vm(text, integer, integer, uuid, uuid) to authenticated;
grant execute on function public.set_nimbus_vm_state(uuid, text) to authenticated;
grant execute on function public.migrate_nimbus_vm(uuid, uuid) to authenticated;
grant execute on function public.set_nimbus_placement_policy(text) to authenticated;
grant execute on function public.set_nimbus_host_power(uuid, text) to authenticated;
grant execute on function public.consolidate_nimbus_hosts() to authenticated;

-- Demo accounts are created in Supabase Auth. Insert their profiles here using the UUIDs
-- from Authentication > Users. Tenant IDs are the two fixed values seeded above.
