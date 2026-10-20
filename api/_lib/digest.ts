/**
 * The Monday email: what changed on the board in the past seven days.
 *
 * Split in two on purpose. `loadDigest` reads the database and the news file;
 * `renderDigest` is a pure function of what it read, so the preview script,
 * the cron and a test all draw the same email from the same data, and only one
 * of them ever sends it.
 *
 * Every section is something the site already shows and sources. There is no
 * events feed, so the Community section points at where events are — the
 * Community tab and the Discord — rather than inventing a calendar.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { NeonQueryFunction } from "@neondatabase/serverless";
import { dashless } from "./text.js";

/**
 * Same invite as DISCORD_INVITE in src/app/chrome.tsx. Duplicated because the
 * functions cannot import the app's module graph at runtime; if the invite
 * changes, change both.
 */
export const DISCORD_INVITE = "https://discord.gg/wHrSJNgpnP";

const DAY = 24 * 60 * 60 * 1000;
const TZ = "America/Los_Angeles";

export type DigestJob = {
  title: string;
  company: string;
  companyId: string;
  payLow: number | null;
  payHigh: number | null;
  hourly: boolean;
  workplace: string;
  applyUrl: string | null;
};

export type DigestNews = {
  company: string;
  companyId: string;
  date: string;
  headline: string;
  source: string;
  url: string;
};

export type DigestCompany = { id: string; name: string; tagline: string };

export type Digest = {
  /** The Monday this email is for, YYYY-MM-DD in Pacific time. */
  week: string;
  /** The seven days it covers, as dates in Pacific time. */
  from: string;
  to: string;
  jobs: DigestJob[];
  news: DigestNews[];
  companies: DigestCompany[];
};

/* ---- time ---------------------------------------------------------------- */

/** A wall-clock reading of `at` in Pacific time. */
export function pacific(at: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
      weekday: "short",
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    weekday: parts.weekday,
  };
}

/** The Monday on or before `at`, in Pacific time — the week's key. */
export function weekOf(at: Date) {
  const order = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const { date, weekday } = pacific(at);
  const back = order.indexOf(weekday);
  const d = new Date(`${date}T12:00:00Z`);
  return new Date(d.getTime() - back * DAY).toISOString().slice(0, 10);
}

/* ---- formatting ---------------------------------------------------------- */

/**
 * The board's own pay format — a copy of payRange in src/domain.ts, kept
 * identical by db/digest-check.ts, because an email that says "$120k–$150k"
 * about a job the site calls "$120,000–$150,000" is two prices for one role.
 */
export function payRange(
  job: Pick<DigestJob, "payLow" | "payHigh" | "hourly">,
) {
  if (job.payLow === null || job.payHigh === null) return "Pay not posted";
  const hr = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
  if (job.hourly)
    return job.payLow === job.payHigh
      ? `${hr(job.payLow)}/hr`
      : `${hr(job.payLow)}–${hr(job.payHigh)}/hr`;
  const k = (n: number) => `$${Math.round(n / 1000)}k`;
  return `${k(job.payLow)}–${k(job.payHigh)}`;
}

const shortDate = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

/* ---- data ---------------------------------------------------------------- */

type NewsFile = {
  items: {
    company: string;
    date: string;
    headline: string;
    source: string;
    url: string;
  }[];
};

/**
 * News ships with the app as src/data/news.json. Read from the working
 * directory rather than imported: vercel.json copies the file in beside the
 * functions, and the local scripts run from the repo root.
 */
function readNews(): NewsFile {
  return JSON.parse(
    readFileSync(join(process.cwd(), "src/data/news.json"), "utf8"),
  );
}

export async function loadDigest(
  sql: NeonQueryFunction<false, false>,
  now = new Date(),
): Promise<Digest> {
  const since = new Date(now.getTime() - 7 * DAY);

  const jobs = (await sql`
    select j.title, c.name as company, c.id as company_id, j.pay_low,
           j.pay_high, j.hourly, j.workplace, j.apply_url
      from jobs j
      join companies c on c.id = j.company_id
     where j.status = 'published' and c.status = 'published'
       and j.expires_at > now() and j.posted_at > ${since.toISOString()}
     order by j.posted_at desc
  `) as Record<string, unknown>[];

  /* created_at is set on the first load and never touched by a reload, so it
     is when a company joined the directory. */
  const companies = (await sql`
    select id, name, tagline from companies
     where status = 'published' and created_at > ${since.toISOString()}
     order by created_at desc, name
  `) as DigestCompany[];

  const names = new Map(
    (
      (await sql`select id, name from companies where status = 'published'`) as {
        id: string;
        name: string;
      }[]
    ).map((c) => [c.id, c.name]),
  );

  const from = pacific(since).date;
  const to = pacific(now).date;
  const news = readNews()
    .items.filter((n) => n.date > from && n.date <= to && names.has(n.company))
    .sort((a, b) => b.date.localeCompare(a.date))
    .flatMap((n) => {
      const company = names.get(n.company);
      return company === undefined
        ? []
        : [
            {
              company,
              companyId: n.company,
              date: n.date,
              headline: n.headline,
              source: n.source,
              url: n.url,
            },
          ];
    });

  return {
    week: weekOf(now),
    from,
    to,
    jobs: jobs.map((j) => ({
      title: dashless(String(j.title)),
      company: String(j.company),
      companyId: String(j.company_id),
      payLow: j.pay_low === null ? null : Number(j.pay_low),
      payHigh: j.pay_high === null ? null : Number(j.pay_high),
      hourly: Boolean(j.hourly),
      workplace: String(j.workplace),
      applyUrl: (j.apply_url as string | null) ?? null,
    })),
    news,
    companies: companies.map((c) => ({
      ...c,
      tagline: dashless(c.tagline, ", "),
    })),
  };
}

/* ---- rendering ----------------------------------------------------------- */

export type Rendered = { subject: string; html: string; text: string };

/**
 * How many rows a section shows before "and N more". An email is read on a
 * phone in a minute; a week like the directory's launch, when 160 companies
 * arrived at once, should still be that email, not a catalogue.
 */
const SHOW = { jobs: 25, news: 15, companies: 10 };

export const isEmpty = (d: Digest) =>
  d.jobs.length + d.news.length + d.companies.length === 0;

export function subjectOf(d: Digest) {
  const bits = [
    d.jobs.length && plural(d.jobs.length, "new job"),
    d.news.length && plural(d.news.length, "company story", "company stories"),
    d.companies.length &&
      plural(d.companies.length, "new company", "new companies"),
  ].filter(Boolean);
  return `Spokane Tech Weekly, ${shortDate(d.week)}: ${bits.join(", ") || "the week in local tech"}`;
}

/** Light ground, 600px, tables and inline styles: what every client renders. */
const C = {
  ground: "#f6f6f3",
  panel: "#ffffff",
  ink: "#16191a",
  ink2: "#33393b",
  ink3: "#5f676a",
  line: "#dedcd4",
  brand: "#0b6440",
  soft: "#d7efe1",
};
/* Single quotes inside: these go into style="…" attributes, where a double
   quote would end the attribute. */
const FONT = `-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif`;
const SERIF = `Georgia, 'Times New Roman', serif`;

export function renderDigest(
  d: Digest,
  opts: { site: string; unsubscribeUrl: string; postalAddress: string },
): Rendered {
  const { site, unsubscribeUrl, postalAddress } = opts;
  const companyUrl = (id: string) => `${site}/companies/${id}.html`;
  const range = `${shortDate(d.from)} – ${shortDate(d.to)}`;

  const section = (title: string, rows: string) => `
    <tr><td style="padding:28px 32px 4px;font:600 13px/1.4 ${FONT};letter-spacing:.06em;text-transform:uppercase;color:${C.ink3}">${esc(title)}</td></tr>
    <tr><td style="padding:0 32px">${rows}</td></tr>`;

  const row = (top: string, bottom: string) => `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1px solid ${C.line}"><tr><td style="padding:14px 0">
      <div style="font:600 16px/1.4 ${FONT};color:${C.ink}">${top}</div>
      <div style="font:14px/1.5 ${FONT};color:${C.ink3};margin-top:2px">${bottom}</div>
    </td></tr></table>`;

  const link = (href: string, label: string) =>
    `<a href="${esc(href)}" style="color:${C.brand};text-decoration:none">${esc(label)}</a>`;

  const more = (n: number, shown: number, noun: string, many: string) =>
    n > shown
      ? `<p style="font:14px/1.5 ${FONT};margin:12px 0 0">${link(site, `And ${n - shown} more ${n - shown === 1 ? noun : many} on the map →`)}</p>`
      : "";

  const jobsHtml =
    d.jobs
      .slice(0, SHOW.jobs)
      .map((j) =>
        row(
          link(j.applyUrl ?? companyUrl(j.companyId), j.title),
          `${link(companyUrl(j.companyId), j.company)} · ${esc(payRange(j))} · ${esc(j.workplace)}`,
        ),
      )
      .join("") + more(d.jobs.length, SHOW.jobs, "job", "jobs");
  const newsHtml =
    d.news
      .slice(0, SHOW.news)
      .map((n) =>
        row(
          link(n.url, n.headline),
          `${link(companyUrl(n.companyId), n.company)} · ${esc(n.source)} · ${esc(shortDate(n.date))}`,
        ),
      )
      .join("") + more(d.news.length, SHOW.news, "story", "stories");
  const companiesHtml =
    d.companies
      .slice(0, SHOW.companies)
      .map((c) => row(link(companyUrl(c.id), c.name), esc(c.tagline)))
      .join("") +
    more(d.companies.length, SHOW.companies, "company", "companies");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(subjectOf(d))}</title></head>
<body style="margin:0;padding:0;background:${C.ground}">
<div style="display:none;max-height:0;overflow:hidden">${esc(subjectOf(d).replace(/^Spokane Tech Weekly, [^:]+: /, ""))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.ground}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:${C.panel};border:1px solid ${C.line};border-radius:12px">
  <tr><td style="padding:28px 32px 0">
    <a href="${esc(site)}" style="font:22px/1 ${SERIF};color:${C.ink};text-decoration:none">Spokane Tech Jobs</a>
  </td></tr>
  <tr><td style="padding:18px 32px 0">
    <div style="font:30px/1.15 ${SERIF};color:${C.ink}">The week in local tech</div>
    <div style="font:15px/1.5 ${FONT};color:${C.ink3};margin-top:6px">${esc(range)} · ${esc(
      [
        plural(d.jobs.length, "new job"),
        plural(d.news.length, "story", "stories"),
        plural(d.companies.length, "new company", "new companies"),
      ].join(" · "),
    )}</div>
  </td></tr>
  ${d.jobs.length ? section("New jobs", jobsHtml) : ""}
  ${d.news.length ? section("Company news", newsHtml) : ""}
  ${d.companies.length ? section("New in the directory", companiesHtml) : ""}
  ${section(
    "Community",
    `<p style="font:15px/1.6 ${FONT};color:${C.ink2};margin:12px 0 0">Meetups, coworking and the people building the scene are on the ${link(`${site}/`, "Community tab")}, and the conversation is in the ${link(DISCORD_INVITE, "Spokane Tech Discord")}.</p>`,
  )}
  <tr><td style="padding:28px 32px 32px">
    <a href="${esc(site)}" style="display:inline-block;background:${C.brand};color:#fff;font:600 15px/1 ${FONT};padding:13px 20px;border-radius:8px;text-decoration:none">Browse the map</a>
  </td></tr>
</table>
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px"><tr><td style="padding:20px 32px;font:12px/1.6 ${FONT};color:${C.ink3}">
  You're getting this because you signed up for the weekly email at ${link(site, "spokanetechjobs.com")}.
  ${link(unsubscribeUrl, "Unsubscribe")} in one click.<br>${esc(postalAddress)}
</td></tr></table>
</td></tr></table>
</body></html>`;

  const lines = (title: string, items: string[], shown: number) =>
    items.length
      ? [
          title.toUpperCase(),
          "",
          ...items.slice(0, shown),
          ...(items.length > shown
            ? [`And ${items.length - shown} more: ${site}/`]
            : []),
          "",
        ]
      : [];
  const text = [
    "SPOKANE TECH JOBS: THE WEEK IN LOCAL TECH",
    range,
    "",
    ...lines(
      "New jobs",
      d.jobs.map(
        (j) =>
          `${j.title} at ${j.company}, ${payRange(j)}, ${j.workplace}\n  ${j.applyUrl ?? companyUrl(j.companyId)}`,
      ),
      SHOW.jobs,
    ),
    ...lines(
      "Company news",
      d.news.map(
        (n) =>
          `${n.headline}: ${n.company} (${n.source}, ${shortDate(n.date)})\n  ${n.url}`,
      ),
      SHOW.news,
    ),
    ...lines(
      "New in the directory",
      d.companies.map((c) => `${c.name}: ${c.tagline}\n  ${companyUrl(c.id)}`),
      SHOW.companies,
    ),
    "COMMUNITY",
    "",
    `Meetups, coworking and people: ${site}/ (Community tab)`,
    `The Spokane Tech Discord: ${DISCORD_INVITE}`,
    "",
    "-- ",
    "You're getting this because you signed up for the weekly email at spokanetechjobs.com.",
    `Unsubscribe: ${unsubscribeUrl}`,
    postalAddress,
  ].join("\n");

  return { subject: subjectOf(d), html, text };
}

/** The headers RFC 8058 asks for, so mail clients show a one-click unsubscribe. */
export const unsubscribeHeaders = (unsubscribeUrl: string) => ({
  "List-Unsubscribe": `<${unsubscribeUrl}>`,
  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
});
