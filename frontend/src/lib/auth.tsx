"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { clearToken, getToken, setUnauthorizedHandler } from "./api";
import * as endpoints from "./endpoints";
import type { User } from "./types";

type Status = "loading" | "authenticated" | "anonymous";
type RegisterInput = { name: string; email: string; password: string };

type AuthValue = {
  status: Status;
  user: User | null;
  login(email: string, password: string): Promise<void>;
  register(input: RegisterInput): Promise<void>;
  /** Signs out and opens `to` (the login page unless given). */
  logout(to?: string): void;
  /** Where the app pages send a signed-out visitor: the login page, or where logout was told to go. */
  signedOutTo: string;
  /** Replaces the signed-in user, after a profile save. */
  updateUser(user: User): void;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [signedOutTo, setSignedOutTo] = useState("/login");

  const signOut = useCallback(
    (to: string = "/login") => {
      clearToken();
      setUser(null);
      setStatus("anonymous");
      setSignedOutTo(to);
      router.replace(to);
    },
    [router],
  );

  useEffect(() => {
    setUnauthorizedHandler(() => signOut());
    let cancelled = false;
    const check = getToken() ? endpoints.getMe() : Promise.reject(new Error("no token"));
    check.then(
      (me) => {
        if (cancelled) return;
        setUser(me);
        setStatus("authenticated");
      },
      () => {
        if (!cancelled) setStatus("anonymous");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [signOut]);

  const login = useCallback(async (email: string, password: string) => {
    await endpoints.login(email, password);
    setUser(await endpoints.getMe());
    setStatus("authenticated");
  }, []);

  const register = useCallback(
    async (input: RegisterInput) => {
      await endpoints.register(input);
      await login(input.email, input.password);
    },
    [login],
  );

  const value = useMemo(
    () => ({ status, user, login, register, logout: signOut, signedOutTo, updateUser: setUser }),
    [status, user, login, register, signOut, signedOutTo],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
