import { useConvexAuth, useQuery } from "convex/react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import App from "../App";
import { authClient } from "../lib/auth-client";
import { MeContext } from "../lib/me";

const MIN_PASSWORD = 12;

/** Invite tokens arrive in the URL #fragment, which is never sent to servers. */
function readInviteToken(): string | null {
  const m = window.location.hash.match(/invite=([A-Za-z0-9_-]+)/);
  return m ? m[1] : null;
}

function clearHash() {
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
}

export function AuthGate() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.access.me);
  const [inviteToken, setInviteToken] = useState(readInviteToken);

  useEffect(() => {
    const onHash = () => setInviteToken(readInviteToken());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (inviteToken) {
    return (
      <AcceptInvite
        token={inviteToken}
        signedIn={isAuthenticated}
        onDone={() => {
          clearHash();
          setInviteToken(null);
        }}
      />
    );
  }
  if (isLoading || me === undefined || (isAuthenticated && me.status === "signed_out")) {
    return <Centered><p className="muted">Loading…</p></Centered>;
  }
  if (me.status === "signed_out") return <SignIn />;
  if (me.status === "no_access") {
    return (
      <Centered>
        <h1>No access</h1>
        <p>
          {me.email} doesn&apos;t have access to the Carlton CRM. Ask an administrator for an invitation.
        </p>
        <button onClick={() => authClient.signOut()}>Sign out</button>
      </Centered>
    );
  }
  return (
    <MeContext.Provider value={{ email: me.email, name: me.name, role: me.role }}>
      <App />
    </MeContext.Provider>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">Carlton Enterprises</div>
        {children}
      </div>
    </div>
  );
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await authClient.signIn.email({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      setError(
        error.status === 429
          ? "Too many attempts. Please wait a few minutes and try again."
          : "Email or password is incorrect.",
      );
      setPassword("");
    }
  }

  return (
    <Centered>
      <h1>Sign in</h1>
      <form onSubmit={onSubmit} className="auth-form">
        <label>
          Email
          <input type="email" autoComplete="username" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="small muted">Forgotten your password? Ask an administrator to send you a new invitation.</p>
    </Centered>
  );
}

function AcceptInvite({ token, signedIn, onDone }: { token: string; signedIn: boolean; onDone: () => void }) {
  const invite = useQuery(api.members.lookupInvite, { token });
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (invite === undefined) return <Centered><p className="muted">Checking your invitation…</p></Centered>;
  if (invite === null) {
    return (
      <Centered>
        <h1>Invitation not valid</h1>
        <p>This invitation link is invalid, has already been used or has expired. Ask an administrator for a new one.</p>
        <button onClick={onDone}>Go to sign in</button>
      </Centered>
    );
  }
  if (signedIn) {
    return (
      <Centered>
        <h1>You&apos;re already signed in</h1>
        <p>Sign out first to accept the invitation for {invite.email}.</p>
        <button onClick={() => authClient.signOut()}>Sign out</button>
      </Centered>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < MIN_PASSWORD) return setError(`Use at least ${MIN_PASSWORD} characters.`);
    if (password !== confirm) return setError("The passwords don't match.");
    setBusy(true);
    // inviteToken is checked by the server before the account is created.
    const { error } = await authClient.signUp.email({
      email: invite!.email,
      password,
      name: name.trim(),
      inviteToken: token,
    } as Parameters<typeof authClient.signUp.email>[0]);
    setBusy(false);
    if (error) {
      setError(
        error.status === 429
          ? "Too many attempts. Please wait a few minutes and try again."
          : error.status === 403
            ? "This invitation is invalid or has expired. Ask for a new one."
            : "Couldn't create your account. If you already have one, sign in instead.",
      );
      return;
    }
    onDone();
  }

  return (
    <Centered>
      <h1>Welcome</h1>
      <p>
        You&apos;ve been invited to the Carlton CRM as <strong>{invite.role}</strong>. Set up your account for{" "}
        <strong>{invite.email}</strong>.
      </p>
      <form onSubmit={onSubmit} className="auth-form">
        <label>
          Your name
          <input required autoComplete="name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label>
          Choose a password
          <input type="password" autoComplete="new-password" required minLength={MIN_PASSWORD} value={password} onChange={(e) => setPassword(e.target.value)} />
          <span className="small muted">At least {MIN_PASSWORD} characters. A short phrase works well.</span>
        </label>
        <label>
          Confirm password
          <input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="primary" disabled={busy}>
          {busy ? "Creating account…" : "Create account"}
        </button>
      </form>
    </Centered>
  );
}
