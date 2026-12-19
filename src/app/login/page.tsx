import Link from "next/link";
import { Boxes, CircleHelp } from "lucide-react";
import LoginForm from "@/components/LoginForm";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export default function LoginPage() {
  const configured = isSupabaseConfigured();
  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="brand-mark"><Boxes size={19} /></span>
          <span>NimbusLab<small>Cloud resource console</small></span>
        </Link>
        <Link href="/" className="button small ghost">Back to overview</Link>
      </header>
      <main className="login-wrap">
        <div className="card login-card">
          <span className="eyebrow">Secure console</span>
          <h1>Welcome back</h1>
          <p>Sign in with the evaluator account assigned to your tenant or the platform administrator.</p>
          {configured ? (
            <LoginForm />
          ) : (
            <div className="notice">
              <strong>Connect Supabase first.</strong><br />
              Copy .env.example to .env.local, add the project URL and publishable key, then follow the setup steps in the README.
              <div style={{ marginTop: 12 }}><Link className="inline-link" href="/setup">Open setup guide</Link></div>
            </div>
          )}
          <div className="small-text" style={{ marginTop: 18 }}>
            <CircleHelp size={12} style={{ display: "inline", marginRight: 5 }} />
            Demo accounts are created in Supabase Auth and assigned a profile by the project owner.
          </div>
        </div>
      </main>
    </div>
  );
}
