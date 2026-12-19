import Link from "next/link";
import { ArrowRight, CircleHelp } from "lucide-react";

export default function SetupPage() {
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/"><span className="brand-mark"><CircleHelp size={18} /></span><span>NimbusLab<small>Setup guide</small></span></Link>
        <Link className="button small" href="/login">Go to sign in <ArrowRight size={12} /></Link>
      </header>
      <main className="page-wrap" style={{ maxWidth: 900 }}>
        <span className="eyebrow">Connect once, keep data in the cloud</span>
        <h1 className="page-title">NimbusLab setup</h1>
        <p className="page-subtitle">Create free accounts only. Do not add a payment card or upgrade a plan.</p>
        <div className="grid" style={{ marginTop: 23, gap: 14 }}>
          <SetupStep number="01" title="Create a Supabase project">
            Choose the Free plan. In Project Settings, copy the project URL and the publishable key. Do not copy a secret or service-role key into browser code.
          </SetupStep>
          <SetupStep number="02" title="Apply the database migration">
            Open SQL Editor in Supabase, paste the contents of supabase/migrations/001_nimbuslab.sql, and run it once. It creates the four hosts, four OS images, two demo tenants, database policies, and lifecycle functions.
          </SetupStep>
          <SetupStep number="03" title="Create three evaluator accounts">
            In Authentication → Users, create one admin account and two tenant accounts. Confirm the users in the dashboard if required. Copy each user UUID.
          </SetupStep>
          <SetupStep number="04" title="Assign roles">
            In SQL Editor, insert one admin profile with a null tenant ID and two tenant profiles using the seeded tenant IDs. Replace each UUID and display name:
            <pre className="setup-code">{"insert into public.profiles (user_id, display_name, role, tenant_id) values\n  ('ADMIN-USER-UUID', 'Platform Admin', 'admin', null),\n  ('TENANT-A-USER-UUID', 'Robotics Evaluator', 'tenant', '10000000-0000-0000-0000-000000000001'),\n  ('TENANT-B-USER-UUID', 'Coding Evaluator', 'tenant', '10000000-0000-0000-0000-000000000002');"}</pre>
          </SetupStep>
          <SetupStep number="05" title="Configure and deploy">
            Copy .env.example to .env.local, set the URL, publishable key, and your full roll number. Run npm install then npm run dev. Push the repository from your own GitHub account, import it in Vercel Hobby, and add the same three environment variables before deploying.
          </SetupStep>
        </div>
        <div className="notice" style={{ marginTop: 18 }}>
          <strong>Evaluator accounts:</strong> enter the admin and one tenant login in the submission form. Keep the second tenant for demonstrating isolation. Never commit passwords or real environment values.
        </div>
        <div className="button-row" style={{ marginTop: 18 }}>
          <Link href="/health" target="_blank" className="button">Open /health</Link>
          <Link href="/login" className="button primary">Sign in</Link>
        </div>
      </main>
    </div>
  );
}

function SetupStep({ number, title, children }: { number: string; title: string; children: React.ReactNode }) {
  return (
    <section className="card card-pad">
      <div className="row-between" style={{ justifyContent: "start", alignItems: "start", gap: 14 }}>
        <span className="eyebrow" style={{ paddingTop: 3 }}>{number}</span>
        <div><h2 style={{ margin: "0 0 7px", fontSize: 14 }}>{title}</h2><div className="small-text">{children}</div></div>
      </div>
    </section>
  );
}
