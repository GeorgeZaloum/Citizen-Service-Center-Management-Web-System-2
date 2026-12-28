import type { ReactNode } from "react";
import { Link } from "react-router-dom";

import { ICONS } from "./icons";

export const Icon = ({ name, size = 24 }: { name: keyof typeof ICONS; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

/** The small arrow that leads on, in the direction of reading. */
export const Go = () => (
  <i className="go">
    <Icon name="back" size={18} />
  </i>
);

/** A way out of the welcome page to one of the project's pages, with the browser's own page transition. */
export function Way({
  to,
  className,
  children,
  label,
}: {
  to: string;
  className?: string;
  children: ReactNode;
  label?: string;
}) {
  return (
    <Link to={to} className={className} aria-label={label} viewTransition>
      {children}
    </Link>
  );
}
