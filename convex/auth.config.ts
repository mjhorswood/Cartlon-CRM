import { getAuthConfigProvider } from "@convex-dev/better-auth/auth-config";
import type { AuthConfig } from "convex/server";

// Convex trusts JWTs signed by Better Auth (running in this deployment).
// JWKS holds the static signing key (created by deploy.sh). Convex refuses to
// deploy if an auth config reads an unset variable, so on the very first
// deploy JWKS is the placeholder "none": the key is then read from the
// database instead, until deploy.sh has created it and deployed again.
// Keep this in step with convex/auth.ts.
const jwks = process.env.JWKS && process.env.JWKS !== "none" ? process.env.JWKS : undefined;

export default {
  providers: [getAuthConfigProvider({ jwks })],
} satisfies AuthConfig;
