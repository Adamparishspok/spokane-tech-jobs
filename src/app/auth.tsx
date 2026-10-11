import { PageSwap } from "@kit/lib/motion";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  FieldRow,
  Input,
} from "@kit/ui";
import { Check, Circle, RefreshCw, TriangleAlert } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { hasAuth, signInWithEmail, signUpWithEmail } from "../db/auth";
import { explain } from "../db/client";
import { useDirectory } from "../db/directory";
import { Wordmark } from "../design/brand";
import { Basemap } from "../map/basemap";
import { HOME } from "../map/spokane";

/**
 * Signing in, and the one screen that means the product is broken.
 *
 * The prototype drew this flow with nothing behind it — a password field that
 * validated nothing and a confirmation screen that confirmed nothing. The form
 * below looks similar and is not: Neon's Managed Better Auth issues the
 * session, the password rules are the ones the server actually enforces, and a
 * failed sign-in says why.
 *
 * Two things survived from the prototype, because they were decisions rather
 * than scaffolding:
 *
 * - **The map stays behind it.** The product is a map of Spokane, and saying
 *   so before anybody has an account is worth more than a blank ground.
 * - **It is a dialog, not a wall.** The directory is public. You are asked to
 *   sign in at the point you want to add something or save something, and
 *   cancelling puts you back where you were rather than on a landing page. A
 *   local directory that gates the looking has nothing anybody wants.
 */

export function AuthDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [screen, setScreen] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /* Set by the first submit that was not ready. From then on the field
     messages follow every keystroke, so they clear the moment they are fixed;
     before it, nobody is told off for a field they have not finished. */
  const [tried, setTried] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const { companies, jobs, refresh } = useDirectory();

  /* The rules Better Auth enforces, shown as they are met rather than ticked
     green over an empty field — which is what the prototype's comps drew. */
  const rules = [
    { label: "At least 8 characters", ok: password.length >= 8 },
    { label: "A number", ok: /\d/.test(password) },
    { label: "A letter", ok: /[a-zA-Z]/.test(password) },
  ];
  const emailError = email.includes("@")
    ? null
    : email
      ? "That email is missing an @."
      : "Enter your email address.";
  const passwordError =
    screen === "signin"
      ? password
        ? null
        : "Enter your password."
      : rules.every((r) => r.ok)
        ? null
        : "The password does not meet the rules below yet.";
  const ready = !emailError && !passwordError;
  const showEmailError = tried && emailError;
  const showPasswordError = tried && passwordError;

  const switchTo = (next: "signin" | "signup") => {
    setScreen(next);
    setError(null);
    setTried(false);
    /* The link that was pressed leaves with the old screen: put focus on the
       new heading once it has arrived, not on <body>. */
    requestAnimationFrame(() =>
      setTimeout(() => heading.current?.focus({ preventScroll: true }), 160),
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!ready) {
      setTried(true);
      document
        .getElementById(emailError ? "auth-email" : "auth-password")
        ?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (screen === "signin") await signInWithEmail({ email, password });
      else await signUpWithEmail({ email, password });
      setPassword("");
      /* The session changed, so what the directory is allowed to return
         changed with it — a signed-in reader can see their own pending
         submissions. */
      refresh();
      onOpenChange(false);
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  };

  if (!hasAuth) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[24rem] p-6">
          <DialogTitle className="sr-only">Sign in</DialogTitle>
          <Wordmark />
          <DialogDescription className="mt-4 text-sm leading-relaxed text-ink-2">
            This build has no backend configured, so there is nothing to sign in
            to. The map still works.
          </DialogDescription>
          <p className="mt-2 text-secondary text-ink-3">
            Set <code className="font-mono">VITE_NEON_DATABASE_URL</code> in{" "}
            <code className="font-mono">.env.local</code>.
          </p>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[24rem] p-6">
        <Wordmark />
        {/* Sign in and create account are two screens: the old one goes out
            before the new one comes in. */}
        <PageSwap swapKey={screen} className="grid gap-4">
          <DialogTitle asChild>
            <h2
              ref={heading}
              tabIndex={-1}
              className="mt-4 font-display text-display text-ink outline-none"
            >
              {screen === "signin" ? "Welcome back" : "Get on the map"}
            </h2>
          </DialogTitle>
          <DialogDescription className="mt-1 text-secondary text-ink-3">
            <span className="num">{companies.length}</span> companies and{" "}
            <span className="num">{jobs.length}</span> open roles across the
            Inland Northwest.
          </DialogDescription>

          <form className="mt-5 grid gap-3" onSubmit={submit} noValidate>
            <FieldRow label="Email" htmlFor="auth-email">
              <Input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                aria-invalid={showEmailError ? true : undefined}
                aria-describedby={
                  showEmailError ? "auth-email-error" : undefined
                }
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
              />
              {showEmailError && (
                <p id="auth-email-error" className="text-secondary text-danger">
                  {emailError}
                </p>
              )}
            </FieldRow>

            <FieldRow label="Password" htmlFor="auth-password">
              <Input
                id="auth-password"
                type="password"
                autoComplete={
                  screen === "signin" ? "current-password" : "new-password"
                }
                required
                aria-invalid={showPasswordError ? true : undefined}
                aria-describedby={
                  [
                    showPasswordError && "auth-password-error",
                    screen === "signup" && "auth-password-rules",
                  ]
                    .filter(Boolean)
                    .join(" ") || undefined
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {showPasswordError && (
                <p
                  id="auth-password-error"
                  className="text-secondary text-danger"
                >
                  {passwordError}
                </p>
              )}
            </FieldRow>

            {screen === "signup" && (
              /* Met or not met is said in words and by the mark's shape, not by
               colour alone: a tick when met, an open circle when not. */
              <ul id="auth-password-rules" className="grid gap-1">
                {rules.map((rule) => (
                  <li
                    key={rule.label}
                    className={
                      rule.ok
                        ? "flex items-center gap-1.5 text-meta text-ok-2"
                        : "flex items-center gap-1.5 text-meta text-ink-3"
                    }
                  >
                    {rule.ok ? (
                      <Check className="size-3.5" aria-hidden />
                    ) : (
                      <Circle className="size-3.5" aria-hidden />
                    )}
                    {rule.label}
                    <span className="sr-only">
                      {rule.ok ? ", met" : ", not met yet"}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-card border border-danger/25 bg-danger-soft px-3 py-2 text-secondary text-danger"
              >
                {error}
              </p>
            )}

            <Button
              type="submit"
              variant="accent"
              size="lg"
              block
              /* Enabled even when a field is not ready: pressing it says which
               one and why, where a dead button would say nothing. */
              disabled={busy}
              className="mt-1"
            >
              {busy
                ? "One moment…"
                : screen === "signin"
                  ? "Sign in"
                  : "Create account"}
            </Button>
            {screen === "signup" && (
              <p className="text-center text-meta text-ink-4">
                By creating an account you agree to the{" "}
                <a
                  href="/terms/"
                  target="_blank"
                  className="underline underline-offset-2 hover:text-ink-2"
                >
                  Terms of Use
                </a>{" "}
                and{" "}
                <a
                  href="/privacy/"
                  target="_blank"
                  className="underline underline-offset-2 hover:text-ink-2"
                >
                  Privacy Policy
                </a>
                .
              </p>
            )}
          </form>

          <p className="mt-4 text-center text-secondary text-ink-3">
            {screen === "signin" ? (
              <>
                No account yet?{" "}
                <button
                  type="button"
                  onClick={() => switchTo("signup")}
                  className="font-medium text-brand-2 underline-offset-2 hover:underline"
                >
                  Create one
                </button>
              </>
            ) : (
              <>
                Already have one?{" "}
                <button
                  type="button"
                  onClick={() => switchTo("signin")}
                  className="font-medium text-brand-2 underline-offset-2 hover:underline"
                >
                  Sign in
                </button>
              </>
            )}
          </p>
        </PageSwap>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The database did not answer.
 *
 * This is a different screen from an empty directory and has to say so. The
 * prototype could not have this state at all — a fixture is always reachable —
 * and it is the single most important thing the move to a real backend added
 * to the interface. Without it an outage renders as "no companies match these
 * filters", which is a lie the reader has no way to see through.
 */
export function Unreachable({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  const camera = useMemo(
    () => ({ center: { lng: -117.36, lat: 47.665 }, zoom: HOME.zoom + 0.4 }),
    [],
  );

  return (
    <div className="relative grid h-dvh place-items-center overflow-hidden bg-ground p-6">
      <Stage camera={camera} />
      <div className="glass relative w-full max-w-[24rem] rounded-panel border p-6">
        <Wordmark />
        <div className="mt-5 grid size-10 place-items-center rounded-full bg-warn-soft text-warn">
          <TriangleAlert className="size-5" />
        </div>
        <h1 className="mt-4 font-display text-display text-ink">
          Can't reach the directory
        </h1>
        <p className="mt-1 text-secondary leading-relaxed text-ink-3">
          The map is drawn from coordinates and still works. The companies,
          roles and people come from a database, and it did not answer.
        </p>
        <p className="mt-3 rounded-card border border-line-2 bg-surface-2 px-3 py-2 font-mono text-meta break-words text-ink-3">
          {message}
        </p>
        <Button
          variant="accent"
          size="lg"
          block
          className="mt-5"
          onClick={onRetry}
        >
          <RefreshCw />
          Try again
        </Button>
      </div>
    </div>
  );
}

/** The map behind the card: real, and quiet enough to read over. */
function Stage({
  camera,
}: {
  camera: { center: { lng: number; lat: number }; zoom: number };
}) {
  const host = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) =>
      setSize({
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={host} className="absolute inset-0 bg-map" aria-hidden>
      {size.width > 0 && <Basemap camera={camera} size={size} />}
      {/* A veil rather than an opacity: the map keeps its own contrast and the
          card gets a ground that is the same in both themes. */}
      <div className="absolute inset-0 bg-ground/55" />
    </div>
  );
}
