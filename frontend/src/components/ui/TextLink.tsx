import Link from "next/link";
import type { ComponentProps } from "react";

const TEXT_LINK_CLASS =
  "rounded-control font-semibold text-text underline decoration-accent decoration-2 underline-offset-4 transition-colors duration-150 ease-out-soft hover:decoration-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-text";

/** Dark text with a 2px yellow underline that turns dark on hover (DESIGN.md, Text links). */
export function TextLink({ className = "", ...props }: ComponentProps<typeof Link>) {
  return <Link {...props} className={`${TEXT_LINK_CLASS} ${className}`} />;
}
