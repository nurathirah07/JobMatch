"use client";

import type { ReactNode } from "react";

import { Logo } from "@/components/Logo";
import { NavLink } from "@/components/NavLink";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/auth";

const NAV: { href: string; label: string; section?: string }[] = [
  { href: "/resumes", label: "My Resumes" },
  { href: "/match/new", label: "New match", section: "/match" },
  { href: "/tracker", label: "Tracker", section: "/applications" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-8 gap-y-1 px-4 py-1 sm:px-8">
          <Logo href="/resumes" />
          <nav aria-label="Main" className="flex-1">
            <ul className="flex gap-6">
              {NAV.map((item) => (
                <li key={item.href}>
                  <NavLink href={item.href} section={item.section}>
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex items-center gap-4">
            <span className="text-sm text-muted">{user?.name}</span>
            <Button variant="quiet" onClick={logout}>
              Log out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-8">{children}</main>
    </div>
  );
}
