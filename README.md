# NimbusLab

## 1. Project overview

**NimbusLab simulates tenant-safe VM provisioning, lifecycle, migration, host utilization, and usage-based billing.**

This is a simulated mini-IaaS console. It creates database records for virtual machines and allocates them across four fictional hosts; it never starts real virtual machines or incurs compute charges.

Features include tenant sign-in, VM creation and lifecycle management, host capacity dashboards, two placement policies, live migration, immutable event history, measured billing, consolidation, and a host utilization heatmap.

## 2. System parameters

The application configuration is in **src/lib/config.ts**. The database migration seeds the same fixed values for the live app.

| Parameter | Value |
| --- | --- |
| Physical hosts | 4 |
| Each host | 16 physical cores, 32 GB RAM |
| CPU overcommit | 1.5×, so 24 vCPU per host |
| RAM overcommit | None |
| Default placement | Best-Fit; administrator can select First-Fit |
| Billing | ₹3 per vCPU-hour + ₹0.50 per GB-hour of RAM, while Running |
| OS catalogue | Ubuntu LTS, Debian, Rocky Linux, Alpine |

The Problem 1 PDF says all students use the same values, so roll-number suffix 15 does not change the configuration.

## 3. Technical architecture

![NimbusLab architecture](public/nimbuslab-architecture.png)

| Layer | Service | Cloud model | Purpose |
| --- | --- | --- | --- |
| Frontend and REST API | Vercel Hobby, Next.js App Router | PaaS | Hosts the dashboard, route handlers, and /health |
| Identity | Supabase Auth | PaaS | Email/password sign-in for admin and tenant evaluators |
| Database | Supabase Postgres Free | DBaaS/PaaS | Stores tenants, host pool, VMs, immutable events, and utilization snapshots |
| Object storage | Not used | — | VMs are simulated records; no VM disks or files are stored |
| Code | Public GitHub repository | — | Own-account commit history and Vercel deployment source |

The route handlers use a cookie-backed Supabase session. Row Level Security limits tenant records; transaction functions enforce host capacity and VM lifecycle rules. The database, not process memory or browser storage, is the source of truth.

## 4. Proof of zero cost

- Vercel Hobby serves the frontend and REST routes; Supabase Free provides sign-in and Postgres; GitHub Free stores the public source repository.
- Use only the Free/Hobby plans on platforms approved by the assignment. Do not start a trial, upgrade, enable pay-as-you-go, or enter a credit/debit card.
- Supabase Free projects can pause after inactivity; visit the deployed app daily during evaluation and check provider usage pages.
- Vercel Hobby has usage caps. If a platform asks for a payment card or a usage limit would require a paid plan, stop and ask faculty for an approved alternative.
- No personal AWS, Google Cloud, DigitalOcean, Railway, or other unapproved paid services are used.

Provider plan references: [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Supabase Free plan](https://supabase.com/pricing).

**Student zero-cost confirmation:** [ ] I verified that no payment card was entered and no paid or pay-as-you-go plan was started.

## 5. Scaling to 800 users

At 800 simultaneous users, the shared Supabase Free database’s connections, query capacity, or egress are likely pressure points; Vercel functions and bandwidth also have caps. Route handlers can run as serverless functions, but this free database is a small demonstration tier, not an 800-user production service. The heatmap and dashboard are read-heavy, so a production design would cache those reads and scale the database tier. This hackathon build must stay on approved free plans and makes no capacity guarantee.

## 6. Setup and API

### System and environment setup

Requirements: Node.js 20.9 or later and npm.

1. Create a free Supabase project. Copy its URL and publishable key from the project settings.
2. In Supabase SQL Editor, run **supabase/migrations/001_nimbuslab.sql**. It creates four hosts, four OS images, two demo tenants, database policies, and lifecycle functions.
3. In Supabase Authentication → Users, create three confirmed email/password accounts: one admin and two tenant accounts. The app intentionally has no public sign-up. Copy each account’s UUID.
4. Run this in Supabase SQL Editor after replacing the UUIDs:

~~~sql
insert into public.profiles (user_id, display_name, role, tenant_id) values
  ('ADMIN-USER-UUID', 'Platform Admin', 'admin', null),
  ('TENANT-A-USER-UUID', 'Robotics Evaluator', 'tenant', '10000000-0000-0000-0000-000000000001'),
  ('TENANT-B-USER-UUID', 'Coding Evaluator', 'tenant', '10000000-0000-0000-0000-000000000002');
~~~

5. Copy **.env.example** to **.env.local**, then fill in:

~~~dotenv
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_REPLACE_ME
ROLL_NO=YOUR_FULL_ROLL_NUMBER
GIT_COMMIT_SHA=local
~~~

ROLL_NO is the full university roll number returned by /health. Keep real values out of GitHub.

6. From this folder, run:

~~~powershell
npm install
npm run dev
~~~

Open http://localhost:3000, sign in, and check http://localhost:3000/health.

### REST API

All responses use JSON. Session-required routes return 401 when signed out. Admin-only actions return 403 to tenant users. Invalid input returns 422; capacity, lifecycle, and placement conflicts return 409 with the reason in both error and reason fields.

| Method and path | Access | Purpose |
| --- | --- | --- |
| GET /health | Public | Evaluator check: roll number, problem number, deployed commit |
| GET /api/dashboard | Signed in | Role-scoped dashboard data |
| GET /api/hosts | Admin | Host capacity and use |
| GET /api/vms | Signed in | Tenant-scoped VM inventory |
| POST /api/vms | Signed in | Create a VM; admin supplies tenantId |
| POST /api/vms/:id/start | VM tenant or admin | Start a stopped VM |
| POST /api/vms/:id/stop | VM tenant or admin | Stop a running VM |
| POST /api/vms/:id/terminate | VM tenant or admin | Terminate a VM and close its current bill interval |
| POST /api/vms/:id/migrate | Admin | Live-migrate to targetHostId |
| GET /api/events?vmId=... | Signed in | Read the caller’s tenant-scoped event log |
| GET /api/billing | Signed in | Tenant bill; admin receives all tenant bills |
| PATCH /api/admin/policy | Admin | Set policy to best_fit or first_fit |
| POST /api/admin/hosts/:id/power | Admin | Set powerState to on or off |
| POST /api/admin/consolidate | Admin | Apply a safe greedy consolidation plan |
| GET /api/admin/heatmap?hours=24 | Admin | Read persisted utilization snapshots |

POST /api/vms accepts name, vcpu, ramGb, imageId, and optional tenantId. Tenant users cannot select another tenant: the database derives their tenant from the signed-in profile.

The public health response is shaped as:

~~~json
{"roll_no":"YOUR_FULL_ROLL_NUMBER","problem":1,"commit":"abcdef0"}
~~~

### Deploy on the free plans

1. Create a public GitHub repository under your own account. From this folder, initialize Git, commit from your own configured Git identity, then push:

~~~powershell
git init
git add .
git commit -m "Build NimbusLab cloud console"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/nimbuslab.git
git push -u origin main
~~~

2. Import that repository in Vercel using Hobby. Do not add a payment method or upgrade.
3. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and ROLL_NO in Vercel project environment variables. Never put real values in GitHub.
4. Deploy and open the frontend and its /health URL. Confirm /health has your full roll number, problem 1, and the commit Vercel built.
5. Keep the app available for the evaluation week. Do not push or redeploy after the deadline; the health commit must be from before it.

### Manual acceptance checklist

- Create VMs that fit and overfill the pool. Confirm Best-Fit/First-Fit placement and a useful rejection reason.
- Stop a VM and verify host capacity and its bill interval; restart it and verify capacity checks. Terminate it and confirm history remains.
- Migrate a running VM to a fitting host; try a full target and confirm rejection without changing the VM.
- Sign in as Tenant A and verify Tenant B’s VMs and bill are not visible; sign in as admin and verify both tenants are visible.
- Consolidate the pool and confirm every move is logged and empty hosts power off. Confirm the heatmap changes after VM events.
- Redeploy once before the deadline and confirm database state persists and /health reports the deployed commit.

## 7. Important links

- Frontend URL: fill in after deployment.
- Backend health URL: frontend URL + /health.
- Public GitHub repository: fill in after pushing from your account.
- Demo video (2–3 minutes): add the view-enabled link before submitting.
- Architecture diagram: **public/nimbuslab-architecture.png**.

## 8. Declaration

**AI tools used:** ChatGPT/Codex assisted with planning and code generation. Update this declaration if other tools are used.

**Individual-work declaration:** submit only if the final work satisfies the course’s individual-work rule and you can explain every part. Add your name, section, roll number, and honest statement before submission.
