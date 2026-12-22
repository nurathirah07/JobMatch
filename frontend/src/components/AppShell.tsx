"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { Logo } from "@/components/Logo";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/auth";

const NAV = [{ href: "/resumes", label: "My Resumes" }];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-8 gap-y-1 px-4 py-1 sm:px-8">
          <Logo href="/resumes" />
          <nav aria-label="Main" className="flex-1">
            <ul className="flex gap-6">
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={pathname === item.href ? "page" : undefined}
                    className="relative inline-flex min-h-11 items-center rounded-control text-sm text-muted transition-colors duration-150 ease-out-soft after:absolute after:inset-x-0 after:bottom-0 after:h-1 after:rounded-full after:bg-accent after:opacity-0 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text aria-[current=page]:font-semibold aria-[current=page]:text-text aria-[current=page]:after:opacity-100"
                  >
                    {item.label}
                  </Link>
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
