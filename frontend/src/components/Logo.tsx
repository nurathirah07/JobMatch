import Link from "next/link";

export function Logo({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-3 self-start rounded-control text-xl font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text"
    >
      <span aria-hidden="true" className="size-5 rounded-full border-4 border-text bg-surface ring-2 ring-accent" />
      JobMatch
    </Link>
  );
}
