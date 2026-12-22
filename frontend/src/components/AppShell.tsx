"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/auth";

const NAV = [{ href: "/resumes", label: "My Resumes" }];
const LINK_FOCUS = "rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-border">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
          <Link href="/resumes" className={`text-lg font-bold tracking-[-0.03em] ${LINK_FOCUS}`}>
            JobMatch
          </Link>
          <nav aria-label="Main" className="flex-1">
            <ul className="flex gap-4">
              {NAV.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={pathname === item.href ? "page" : undefined}
                    className={`inline-flex min-h-11 items-center text-sm text-muted transition-colors duration-[120ms] ease-out-soft hover:text-text aria-[current=page]:font-medium aria-[current=page]:text-text ${LINK_FOCUS}`}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted">{user?.name}</span>
            <Button variant="secondary" onClick={logout}>
              Log out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
    </div>
  );
}
