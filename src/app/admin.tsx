import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@kit/ui";
import { useCallback, useEffect, useState } from "react";
import { explain } from "../db/client";
import { useDirectory } from "../db/directory";
import {
  adminDecide,
  adminQueue,
  amAdmin,
  type AdminQueue,
} from "../db/mutations";
import { figure as findFigure } from "../ecosystem";

/**
 * The review queue, for whoever is in the `admins` table.
 *
 * Everything in this product that waits on a person lands here: requests to
 * claim a profile or a community figure, requests to claim a company, and tips
 * for the researched tabs. The rules live in the database: admin_queue() and
 * admin_decide() check the admins table themselves, so this screen is a view
 * onto them and nothing more. Hiding the menu item from everybody else is a
 * courtesy, not the lock.
 */

/** Whether the signed-in account may open the queue. */
export function useIsAdmin(viewerId: string | null) {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    if (!viewerId) {
      setAdmin(false);
      return undefined;
    }
    let live = true;
    void amAdmin().then((yes) => live && setAdmin(yes));
    return () => {
      live = false;
    };
  }, [viewerId]);
  return admin;
}

type Kind = "person_claim" | "company_claim" | "suggestion";

const SAYS: Record<string, string> = {
  claimed: "Linked.",
  done: "Marked done.",
  rejected: "Declined.",
  taken: "Somebody else already holds it. Nothing changed.",
  "has-profile":
    "That account already has a profile. Delete one of the two first.",
  "no-pending-claim": "It was already decided.",
  "no-pending-item": "It was already decided.",
  "not-admin": "This account is not an admin.",
};

export function AdminDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { refresh } = useDirectory();
  const [queue, setQueue] = useState<AdminQueue | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [said, setSaid] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setError(null);
    try {
      setQueue(await adminQueue());
    } catch (e) {
      setError(explain(e));
    }
  }, []);

  useEffect(() => {
    if (open) {
      setSaid({});
      void load();
    }
  }, [open, load]);

  const decide = async (kind: Kind, id: string, approve: boolean) => {
    setBusy(id);
    try {
      const result = await adminDecide(kind, id, approve);
      setSaid((s) => ({ ...s, [id]: SAYS[result] ?? result }));
      /* A link or a hand-over changes what the directory shows. */
      if (approve) refresh();
    } catch (e) {
      setSaid((s) => ({ ...s, [id]: explain(e) }));
    } finally {
      setBusy(null);
    }
  };

  const actions = (kind: Kind, id: string, approveLabel: string) =>
    said[id] ? (
      <p role="status" className="text-secondary text-ink-3">
        {said[id]}
      </p>
    ) : (
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="accent"
          disabled={busy === id}
          onClick={() => decide(kind, id, true)}
        >
          {approveLabel}
        </Button>
        <Button
          size="sm"
          disabled={busy === id}
          onClick={() => decide(kind, id, false)}
        >
          Decline
        </Button>
      </div>
    );

  const empty =
    queue &&
    queue.person_claims.length === 0 &&
    queue.company_claims.length === 0 &&
    queue.suggestions.length === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[86dvh] max-w-[38rem] flex-col overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-line px-5 pt-5 pb-4">
          <DialogTitle>Review queue</DialogTitle>
          <DialogDescription>
            Claims and tips waiting on a person. Check each one before you
            approve it.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {error && (
            <p role="alert" className="text-secondary text-danger">
              {error}
            </p>
          )}
          {!queue && !error && (
            <p className="text-secondary text-ink-3">Loading…</p>
          )}
          {empty && (
            <p className="text-secondary text-ink-3">Nothing is waiting.</p>
          )}

          {queue && queue.person_claims.length > 0 && (
            <Section title="Profile claims">
              {queue.person_claims.map((c) => (
                <Item key={c.id}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-semibold text-ink">{c.name}</p>
                    <Badge variant="neutral">
                      {c.figure_id ? "Community figure" : "Listed profile"}
                    </Badge>
                  </div>
                  <Line label="Account">
                    {c.account ?? "unknown"}
                    {c.account_name ? ` (${c.account_name})` : ""}
                    {c.has_profile
                      ? c.figure_id
                        ? ", has a profile that will be linked"
                        : ", already has a profile"
                      : ""}
                  </Line>
                  <Line label="Contact">{c.email}</Line>
                  {c.note && <Line label="Note">{c.note}</Line>}
                  {c.figure_id && !findFigure(c.figure_id) && (
                    <p className="text-meta text-danger">
                      No figure with id {c.figure_id} in this build.
                    </p>
                  )}
                  {actions("person_claim", c.id, "Approve and link")}
                </Item>
              ))}
            </Section>
          )}

          {queue && queue.company_claims.length > 0 && (
            <Section title="Company claims">
              {queue.company_claims.map((c) => (
                <Item key={c.id}>
                  <p className="text-sm font-semibold text-ink">{c.name}</p>
                  <Line label="Account">{c.account ?? "unknown"}</Line>
                  <Line label="Work email">{c.email}</Line>
                  {c.note && <Line label="Note">{c.note}</Line>}
                  {actions("company_claim", c.id, "Approve")}
                </Item>
              ))}
            </Section>
          )}

          {queue && queue.suggestions.length > 0 && (
            <Section title="Suggestions">
              {queue.suggestions.map((s) => (
                <Item key={s.id}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-semibold text-ink">
                      {s.title || "(untitled)"}
                    </p>
                    <Badge variant="neutral">{s.kind}</Badge>
                  </div>
                  {s.url && (
                    <Line label="Link">
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="break-all text-brand-2 underline-offset-2 hover:underline"
                      >
                        {s.url}
                      </a>
                    </Line>
                  )}
                  {s.note && <Line label="Note">{s.note}</Line>}
                  <Line label="From">{s.account ?? "unknown"}</Line>
                  {actions("suggestion", s.id, "Done")}
                </Item>
              ))}
            </Section>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-5">
      <h3 className="text-xs font-medium text-ink-3">{title}</h3>
      <ul className="mt-2 grid gap-2">{children}</ul>
    </section>
  );
}

function Item({ children }: { children: React.ReactNode }) {
  return (
    <li className="grid gap-1.5 rounded-card border border-line-2 p-3">
      {children}
    </li>
  );
}

function Line({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <p className="text-secondary text-ink-2">
      <span className="text-ink-3">{label}: </span>
      {children}
    </p>
  );
}
