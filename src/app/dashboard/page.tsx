import Link from "next/link";
import { redirect } from "next/navigation";
import { Boxes, CircleHelp } from "lucide-react";
import DashboardClient from "@/components/DashboardClient";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  if (!isSupabaseConfigured()) {
    return (
      <div className="app-shell">
        <header className="topbar">
          <Link className="brand" href="/">
            <span className="brand-mark"><Boxes size={19} /></span>
            <span>NimbusLab<small>Cloud resource console</small></span>
          </Link>
        </header>
        <main className="page-wrap">
          <div className="card card-pad" style={{ maxWidth: 650, margin: "8vh auto" }}>
            <span className="eyebrow">Setup required</span>
            <h1 className="page-title">Connect the cloud database</h1>
            <p className="page-subtitle">Set the Supabase URL and publishable key in .env.local, then apply the SQL migration in the project README.</p>
            <div className="notice" style={{ marginTop: 18 }}>
              <CircleHelp size={13} style={{ display: "inline", marginRight: 6 }} />
              VMs, host capacity, events, and bills are stored in Supabase Postgres, so the console remains available after a redeploy.
            </div>
            <Link href="/login" className="button" style={{ marginTop: 18 }}>Go to sign in</Link>
          </div>
        </main>
      </div>
    );
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data: profile } = await supabase.from("profiles")
    .select("user_id, display_name, role, tenant_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (!profile) {
    return (
      <div className="app-shell">
        <header className="topbar">
          <Link className="brand" href="/"><span className="brand-mark"><Boxes size={19} /></span><span>NimbusLab<small>Cloud resource console</small></span></Link>
        </header>
        <main className="page-wrap">
          <div className="card card-pad" style={{ maxWidth: 650, margin: "8vh auto" }}>
            <span className="eyebrow">Account not assigned</span>
            <h1 className="page-title">Ask the admin to add your role</h1>
            <p className="page-subtitle">Your Supabase account is valid, but it needs an admin or tenant profile in the profiles table before it can use the console.</p>
          </div>
        </main>
      </div>
    );
  }
  return <DashboardClient initialProfile={profile as Profile} />;
}
