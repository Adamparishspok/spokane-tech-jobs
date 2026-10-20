/**
 * POST /api/subscribe  { email, website }
 *
 * Starts a double opt-in: records the address as pending and mails it a
 * confirmation link. The answer is the same 200 whatever happened — new,
 * already confirmed, honeypot, too soon to resend — so the endpoint cannot be
 * used to find out who is on the list.
 */
import { sendOne, siteUrl } from "./_lib/mail.js";
import { db, looksLikeEmail, newToken } from "./_lib/subscribers.js";

const OK = () =>
  Response.json({ ok: true, message: "Check your inbox to confirm." });

/** One confirmation per address per ten minutes, however often the form is sent. */
const RESEND_AFTER_MINUTES = 10;

export async function POST(request: Request) {
  let body: { email?: unknown; website?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, message: "Send JSON." }, { status: 400 });
  }
  const email = (typeof body.email === "string" ? body.email : "")
    .trim()
    .toLowerCase();
  if (!looksLikeEmail(email))
    return Response.json(
      { ok: false, message: "That doesn't look like an email address." },
      { status: 400 },
    );
  /* A field people never see. Anything that filled it in is not a person. */
  if (body.website != null && body.website !== "") return OK();

  const sql = db();
  const token = newToken();
  /* Insert, or reopen an unsubscribed or unconfirmed row with a fresh token.
     A confirmed row is left alone, and a pending one mailed in the last ten
     minutes is not mailed again — either way nothing comes back to send. */
  const rows = (await sql`
    insert into subscribers (email, token, confirm_sent_at)
    values (${email}, ${token}, now())
    on conflict (email) do update set
      token = excluded.token,
      status = 'pending',
      confirm_sent_at = now(),
      unsubscribed_at = null
    where subscribers.status <> 'confirmed'
      and (subscribers.confirm_sent_at is null
           or subscribers.confirm_sent_at < now() - make_interval(mins => ${RESEND_AFTER_MINUTES}))
    returning token
  `) as { token: string }[];
  if (!rows.length) return OK();

  const site = siteUrl();
  const confirm = `${site}/api/confirm?token=${encodeURIComponent(rows[0].token)}`;
  await sendOne({
    to: email,
    subject: "Confirm your Spokane Tech Weekly email",
    text: [
      "Someone (hopefully you) asked for the weekly Spokane Tech Jobs email at this address.",
      "",
      `Confirm: ${confirm}`,
      "",
      "If it wasn't you, ignore this and nothing more will be sent.",
    ].join("\n"),
    html: `<!doctype html><html><body style="margin:0;background:#f6f6f3;padding:24px 12px;font:16px/1.6 -apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#33393b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="width:100%;max-width:520px;background:#fff;border:1px solid #dedcd4;border-radius:12px"><tr><td style="padding:28px 32px">
<div style="font:22px/1.2 Georgia,serif;color:#16191a">Confirm your weekly email</div>
<p>Someone (hopefully you) asked for the Monday email from Spokane Tech Jobs: new jobs, company news and what's on in the community.</p>
<p><a href="${confirm}" style="display:inline-block;background:#0b6440;color:#fff;font-weight:600;padding:12px 18px;border-radius:8px;text-decoration:none">Yes, send it to me</a></p>
<p style="font-size:13px;color:#5f676a">If it wasn't you, ignore this and nothing more will be sent.</p>
</td></tr></table></td></tr></table></body></html>`,
  });
  return OK();
}
