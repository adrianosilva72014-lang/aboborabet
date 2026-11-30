import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, type Profile } from "./supabase";
import { CONFIG } from "../config";

type Platform = { name: string; support_whatsapp: string; support_email: string; reservation_minutes: number };

type Ctx = {
  session: Session | null;
  profile: Profile | null;
  isAdmin: boolean;
  loading: boolean;
  platform: Platform;
  unread: number;
  refreshProfile: () => Promise<void>;
  refreshUnread: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>(null as unknown as Ctx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [unread, setUnread] = useState(0);
  const [platform, setPlatform] = useState<Platform>({ name: CONFIG.platformName, support_whatsapp: "", support_email: "", reservation_minutes: 30 });

  const loadProfile = useCallback(async (s: Session | null) => {
    if (!s) { setProfile(null); return; }
    const { data } = await supabase.from("profiles").select("*").eq("id", s.user.id).maybeSingle();
    setProfile((data as Profile) ?? null);
  }, []);

  const refreshUnread = useCallback(async () => {
    const { data: s } = await supabase.auth.getSession();
    if (!s.session) { setUnread(0); return; }
    const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
    setUnread(count ?? 0);
  }, []);

  useEffect(() => {
    supabase.from("app_settings").select("value").eq("key", "platform").maybeSingle().then(({ data }) => {
      if (data?.value) setPlatform((p) => ({ ...p, ...(data.value as Platform), name: (data.value as Platform).name || p.name }));
    });
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      await loadProfile(data.session);
      setLoading(false);
      refreshUnread();
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      // evita deadlock do supabase-js: carrega o perfil fora do callback
      setTimeout(() => { loadProfile(s); refreshUnread(); }, 0);
    });
    const t = setInterval(refreshUnread, 60000);
    return () => { sub.subscription.unsubscribe(); clearInterval(t); };
  }, [loadProfile, refreshUnread]);

  useEffect(() => { document.title = platform.name; }, [platform.name]);

  const value: Ctx = {
    session, profile, loading, platform, unread,
    isAdmin: profile?.role === "admin",
    refreshProfile: () => loadProfile(session),
    refreshUnread,
    signOut: async () => { await supabase.auth.signOut(); setProfile(null); },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
