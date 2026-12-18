/**
 * Staff sign-in: Better Auth running inside Convex (email + password).
 *
 * - Sign-up is invite-only: the request must carry a valid invite token for
 *   that exact email address, checked here before any account is created.
 * - The browser reaches these endpoints on the CRM's own domain (/api/auth),
 *   which nginx forwards to Convex, so session cookies are httpOnly and
 *   first-party.
 * - Two-factor can be added later with Better Auth's `twoFactor` plugin and
 *   switching on REQUIRE_TWO_FACTOR in convex/access.ts.
 */
import { createClient, type GenericCtx } from "@convex-dev/better-auth";
import { convex } from "@convex-dev/better-auth/plugins";
import { betterAuth } from "better-auth/minimal";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { components, internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import type { DataModel } from "./_generated/dataModel";
import authConfig from "./auth.config";
import { MIN_PASSWORD_LENGTH } from "./lib/validation";

/** The static signing key, or undefined while JWKS is unset or the "none" placeholder (see auth.config.ts). */
function staticJwks() {
  const jwks = process.env.JWKS;
  return jwks && jwks !== "none" ? jwks : undefined;
}

export const authComponent = createClient<DataModel>(components.betterAuth);

/** Read a required setting; fail closed rather than run with a weak default. */
function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing Convex environment variable ${name}. See README "Sign-in setup".`);
  return value;
}

type Ctx = GenericCtx<DataModel> & {
  runQuery?: (...args: any[]) => Promise<any>;
  runMutation?: (...args: any[]) => Promise<any>;
};

export const createAuth = (ctx: GenericCtx<DataModel>) => {
  const c = ctx as Ctx;
  const secret = requiredEnv("BETTER_AUTH_SECRET");
  if (secret.length < 32) throw new Error("BETTER_AUTH_SECRET must be at least 32 characters");
  const siteUrl = requiredEnv("SITE_URL");

  return betterAuth({
    baseURL: siteUrl,
    secret,
    trustedOrigins: [siteUrl],
    database: authComponent.adapter(ctx),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: 128,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24, // 1 day
      updateAge: 60 * 60, // extended while in use
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 300, max: 10 },
        "/sign-up/email": { window: 3600, max: 10 },
        "/change-password": { window: 300, max: 5 },
      },
    },
    advanced: {
      // nginx sets X-Real-IP from the reverse proxy; clients can't spoof it.
      ipAddress: { ipAddressHeaders: ["x-real-ip"] },
      useSecureCookies: siteUrl.startsWith("https://"),
    },
    hooks: {
      // Invite-only sign-up: refuse unless the invite token matches the email.
      before: createAuthMiddleware(async (mctx) => {
        if (mctx.path !== "/sign-up/email") return;
        const body = (mctx.body ?? {}) as { email?: unknown; inviteToken?: unknown };
        if (typeof body.inviteToken !== "string" || typeof body.email !== "string" || !c.runQuery) {
          throw new APIError("FORBIDDEN", { message: "An invitation is required to create an account" });
        }
        const ok = await c.runQuery(internal.members.checkInvite, {
          token: body.inviteToken,
          email: body.email,
        });
        if (!ok) throw new APIError("FORBIDDEN", { message: "This invitation is invalid or has expired" });
      }),
    },
    databaseHooks: {
      user: {
        create: {
          // Turn the invite into a membership with its role.
          after: async (user, hookCtx) => {
            const token = (hookCtx?.body as { inviteToken?: string } | undefined)?.inviteToken;
            if (!c.runMutation || !token) return;
            await c.runMutation(internal.members.acceptInvite, {
              token,
              userId: user.id,
              email: user.email,
              name: user.name,
            });
          },
        },
      },
      session: {
        create: {
          after: async (session) => {
            if (!c.runMutation) return;
            await c.runMutation(internal.audit.recordSignIn, {
              userId: session.userId,
              ipAddress: session.ipAddress ?? undefined,
            });
          },
        },
      },
    },
    plugins: [convex({ authConfig, jwks: staticJwks() })],
  });
};

/**
 * Creates a new signing key and prints its public key set, for the JWKS
 * environment variable. Internal: only runnable with the admin key.
 *   npx convex run auth:rotateKeys | npx convex env set JWKS
 * Rotating signs everyone out.
 */
export const rotateKeys = internalAction({
  args: {},
  handler: async (ctx) => {
    const auth = createAuth(ctx);
    return await auth.api.rotateKeys();
  },
});
