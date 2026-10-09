/**
 * /api/unsubscribe?token=…
 *
 * GET is the footer link: unsubscribe and land on /unsubscribed/. POST is
 * RFC 8058 one-click, sent by the mail client itself from the
 * List-Unsubscribe-Post header, and wants a plain 200 rather than a page.
 * Neither asks "are you sure" — one click is the promise the footer makes.
 */
import { siteUrl } from "./_lib/mail.js";
import { db } from "./_lib/subscribers.js";

async function unsubscribe(request: Request) {
  const token = new URL(request.url).searchParams.get("token") ?? "";
  if (token)
    await db()`
      update subscribers
         set status = 'unsubscribed', unsubscribed_at = now()
       where token = ${token} and status <> 'unsubscribed'
    `;
}

export async function GET(request: Request) {
  await unsubscribe(request);
  return Response.redirect(`${siteUrl()}/unsubscribed/`, 302);
}

export async function POST(request: Request) {
  await unsubscribe(request);
  return new Response("Unsubscribed.", { status: 200 });
}
