/**
 * GET /api/confirm?token=…  — the link in the confirmation email.
 *
 * Lands on /subscribed/ whatever the token was: a stale or reused link is
 * not worth an error page, and the page says what to do if no email comes.
 */
import { siteUrl } from "./_lib/mail.js";
import { db } from "./_lib/subscribers.js";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (token)
    await db()`
      update subscribers
         set status = 'confirmed', confirmed_at = coalesce(confirmed_at, now())
       where token = ${token} and status = 'pending'
    `;
  return Response.redirect(`${siteUrl()}/subscribed/`, 302);
}
