"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";

/** `section`: a path prefix this link also owns, such as /match for the New match link on a match result. */
type NavLinkProps = { href: string; section?: string; children: ReactNode };

function isUnder(pathname: string, path: string): boolean {
  return pathname === path || pathname.startsWith(`${path}/`);
}

const NAV_LINK_CLASS =
  "relative inline-flex min-h-11 items-center rounded-control text-sm text-muted transition-colors duration-150 ease-out-soft after:absolute after:inset-x-0 after:bottom-0 after:h-1 after:rounded-full after:bg-accent after:opacity-0 hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text aria-[current=page]:font-semibold aria-[current=page]:text-text aria-[current=page]:after:opacity-100";

function NavAnchor({ href, current, children }: NavLinkProps & { current: boolean }) {
  return (
    <Link href={href} aria-current={current ? "page" : undefined} className={NAV_LINK_CLASS}>
      {children}
    </Link>
  );
}

function ActiveNavLink({ href, section, children }: NavLinkProps) {
  const pathname = usePathname();
  const current = isUnder(pathname, href) || (section !== undefined && isUnder(pathname, section));
  return (
    <NavAnchor href={href} current={current}>
      {children}
    </NavAnchor>
  );
}

// The path is URL data: on a route with a dynamic segment such as /resumes/[id],
// Next.js needs it read inside Suspense. The fallback is the same link without
// the current-page mark.
export function NavLink({ href, section, children }: NavLinkProps) {
  return (
    <Suspense
      fallback={
        <NavAnchor href={href} current={false}>
          {children}
        </NavAnchor>
      }
    >
      <ActiveNavLink href={href} section={section}>
        {children}
      </ActiveNavLink>
    </Suspense>
  );
}
