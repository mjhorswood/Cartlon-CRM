/**
 * A very small path router: pages get real addresses (/admin/sites/…) that
 * work with the back button, bookmarks and "open in new tab". nginx already
 * serves index.html for any path. The invite link uses the #fragment and is
 * unaffected.
 */
import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from "react";

const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("popstate", fn);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("popstate", fn);
  };
}

export function navigate(to: string, { replace = false } = {}) {
  if (to === window.location.pathname) return;
  if (replace) window.history.replaceState(null, "", to);
  else window.history.pushState(null, "", to);
  window.scrollTo(0, 0);
  listeners.forEach((fn) => fn());
}

export function usePath() {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

/** Match "/admin/sites/:id" against a path; returns the params or null. */
export function match(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split("/").filter(Boolean);
  const a = path.split("/").filter(Boolean);
  if (p.length !== a.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(":")) params[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return params;
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & { to: string; activeClassName?: string; exact?: boolean };

export function Link({ to, activeClassName, exact, className, onClick, ...rest }: LinkProps) {
  const path = usePath();
  const active = exact ? path === to : path === to || path.startsWith(to + "/");
  const classes = [className, active && activeClassName].filter(Boolean).join(" ") || undefined;
  return (
    <a
      {...rest}
      href={to}
      className={classes}
      aria-current={active ? "page" : undefined}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        // Let the browser handle new-tab / new-window clicks.
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(to);
      }}
    />
  );
}
