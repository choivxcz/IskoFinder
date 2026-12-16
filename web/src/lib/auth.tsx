"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "./api";
import type { User } from "./types";

interface AuthCtx { user: User | null; ready: boolean; refresh: () => Promise<void>; login: (email: string, password: string) => Promise<User | { mfaToken: string }>; finishLogin: (mfaToken: string, code: string) => Promise<User>; signedIn: (u: User) => void; logout: () => Promise<void> }
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const refresh = useCallback(async () => {
    try { setUser(await api<User>("/auth/me")); } catch { setUser(null); } finally { setReady(true); }
  }, []);
  useEffect(() => {
    api<User>("/auth/me").then(setUser, () => setUser(null)).finally(() => setReady(true));
  }, []);
  const login = useCallback(async (email: string, password: string) => {
    const r = await api<{ user: User } | { mfaToken: string }>("/auth/login", { method: "POST", body: { email, password } });
    if ("mfaToken" in r) return { mfaToken: r.mfaToken };  // staff: an authenticator code finishes the sign-in
    setUser(r.user);
    return r.user;
  }, []);
  const finishLogin = useCallback(async (mfaToken: string, code: string) => {
    const r = await api<{ user: User }>("/auth/2fa/login", { method: "POST", body: { mfa_token: mfaToken, code } });
    setUser(r.user);
    return r.user;
  }, []);
  const logout = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
  }, []);
  return <Ctx.Provider value={{ user, ready, refresh, login, finishLogin, signedIn: setUser, logout }}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
