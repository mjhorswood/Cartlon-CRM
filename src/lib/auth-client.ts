import { convexClient } from "@convex-dev/better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/**
 * Better Auth endpoints are on this site's own domain (/api/auth), which
 * nginx forwards to Convex, so the session cookie is first-party and httpOnly.
 */
export const authClient = createAuthClient({
  baseURL: window.location.origin,
  plugins: [convexClient()],
});
