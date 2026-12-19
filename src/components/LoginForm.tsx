"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export default function LoginForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError) throw authError;
      router.replace("/dashboard");
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} style={{ display: "grid", gap: 14 }}>
      <div className="field">
        <label htmlFor="email">College or demo email</label>
        <input id="email" className="input" type="email" autoComplete="username" required
          value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.edu" />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" className="input" type="password" autoComplete="current-password" required
          value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Your password" />
      </div>
      {error && <div className="notice error">{error}</div>}
      <button className="button primary" type="submit" disabled={busy} style={{ marginTop: 3 }}>
        {busy ? <LoaderCircle size={14} className="animate-spin" /> : <>Sign in <ArrowRight size={14} /></>}
      </button>
    </form>
  );
}
