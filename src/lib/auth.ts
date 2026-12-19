import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

export type NimbusContext =
  | { ok: true; supabase: Awaited<ReturnType<typeof createClient>>; userId: string; profile: Profile }
  | { ok: false; status: 401 | 403 | 503; reason: string };

export async function getNimbusContext(): Promise<NimbusContext> {
  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      status: 503,
      reason: "NimbusLab needs its Supabase URL and publishable key configured.",
    };
  }

  try {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return { ok: false, status: 401, reason: "Sign in to access NimbusLab." };
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("user_id, display_name, role, tenant_id")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return { ok: false, status: 403, reason: "This account has no NimbusLab role. Ask the admin to assign one." };
    }

    return {
      ok: true,
      supabase,
      userId: user.id,
      profile: profile as Profile,
    };
  } catch (error) {
    return {
      ok: false,
      status: 503,
      reason: error instanceof Error ? error.message : "Could not connect to Supabase.",
    };
  }
}
