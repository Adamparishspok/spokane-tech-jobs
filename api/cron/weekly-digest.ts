/**
 * GET /api/cron/weekly-digest — Vercel Cron, Mondays.
 *
 * vercel.json fires at 14:00 and 15:00 UTC every Monday, because 7am Pacific
 * is one of those depending on daylight saving, and cron schedules are UTC.
 * This handler sends only on the run that lands at 7am Pacific (or with
 * ?force=1, for a manual send), and `digest_sends` stops a second send in the
 * same week if Vercel retries or someone forces it twice.
 */
import {
  isEmpty,
  loadDigest,
  pacific,
  renderDigest,
  unsubscribeHeaders,
} from "../_lib/digest.js";
import { need, sendBatch, siteUrl } from "../_lib/mail.js";
import { db } from "../_lib/subscribers.js";

export async function GET(request: Request) {
  /* Vercel sends the project's CRON_SECRET as a bearer token; nothing else
     should be able to make the list receive an email. */
  if (request.headers.get("authorization") !== `Bearer ${need("CRON_SECRET")}`)
    return new Response("Unauthorized", { status: 401 });

  const force = new URL(request.url).searchParams.get("force") === "1";
  const now = new Date();
  const here = pacific(now);
  if (!force && !(here.weekday === "Mon" && here.hour === 7))
    return Response.json({ sent: false, reason: "not 7am Monday Pacific" });

  /* CAN-SPAM wants a physical postal address in every commercial email. A
     send without one is not a send this list should make. */
  const postalAddress = process.env.MAIL_POSTAL_ADDRESS;
  if (!postalAddress)
    return Response.json(
      {
        sent: false,
        reason: "MAIL_POSTAL_ADDRESS is not set; refusing to send",
      },
      { status: 500 },
    );

  const sql = db();
  const digest = await loadDigest(sql, now);
  /* A week with nothing new is not worth an email that says so. */
  if (isEmpty(digest))
    return Response.json({ sent: false, reason: "nothing new this week" });
  /* Claim the week before sending, not after. If a batch fails halfway, the
     rest of the list misses one Monday — better than a retry mailing the
     first half twice. */
  const claimed = await sql`
    insert into digest_sends (week) values (${digest.week})
    on conflict (week) do nothing returning week
  `;
  if (!claimed.length)
    return Response.json({
      sent: false,
      reason: `already sent for ${digest.week}`,
    });

  const subscribers = (await sql`
    select email, token from subscribers where status = 'confirmed'
  `) as { email: string; token: string }[];

  const site = siteUrl();
  await sendBatch(
    subscribers.map((s) => {
      const unsubscribeUrl = `${site}/api/unsubscribe?token=${encodeURIComponent(s.token)}`;
      const { subject, html, text } = renderDigest(digest, {
        site,
        unsubscribeUrl,
        postalAddress,
      });
      return {
        to: s.email,
        subject,
        html,
        text,
        headers: unsubscribeHeaders(unsubscribeUrl),
      };
    }),
  );

  await sql`
    update digest_sends set recipients = ${subscribers.length}, sent_at = now()
     where week = ${digest.week}
  `;
  return Response.json({
    sent: true,
    week: digest.week,
    recipients: subscribers.length,
    jobs: digest.jobs.length,
    news: digest.news.length,
    companies: digest.companies.length,
  });
}
