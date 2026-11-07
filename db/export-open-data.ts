/**
 * Writes the directory out as open data, and as pages a crawler can read.
 *
 *   bun run db:export
 *
 * The app is one page that draws itself from the Data API, which is the right
 * shape for a map and the wrong shape for an index: a crawler that runs no
 * JavaScript sees an empty div, and one that does still finds a single URL
 * with no way into a particular company. So the same rows are written out
 * three ways, into `public/` where Vite copies them verbatim:
 *
 * - `companies/<slug>.html` — one static page per company, with the facts, the
 *   sources they came from, and JSON-LD. These are the pages that get indexed.
 * - `data/companies.json` — the directory as data, for anyone who wants it.
 * - `llms.txt` and `llms-full.txt` — the site in plain text for answer
 *   engines: what it is, where the data is, and the whole directory inline.
 *
 * Re-run it whenever the directory changes; the output is committed, so what
 * is indexed is always something a person can see in the diff.
 */
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { neon } from "@neondatabase/serverless";
import { dashless } from "../api/_lib/text";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local.");
  process.exit(1);
}
const sql = neon(url);

const SITE = "https://spokanetechjobs.com";
/* The share card. index.html and the employers page point at the same file;
   until it exists in public/, link previews fall back to text, which is what
   they did before the tag was here. */
const OG_IMAGE = `${SITE}/og.png`;
const OG_IMAGE_ALT =
  "The Spokane Tech Jobs map of tech companies across the Inland Northwest";
const LICENCE = "CC BY 4.0";
const out = new URL("../public/", import.meta.url).pathname;

type Row = Record<string, string | number | null>;

const companies = (await sql`
  select c.id, c.name, c.tagline, c.about, c.headcount, c.founded, c.stage,
         c.workplace, c.address, c.zip, c.lng, c.lat, c.website, c.phone,
         c.logo_url,
         d.name as district, d.city, d.state, i.name as industry
    from companies c
    join districts d on d.id = c.district_id
    join industries i on i.id = c.industry_id
   where c.status = 'published'
   order by c.name
`) as Row[];

const jobs = (await sql`
  select j.id, j.title, j.discipline, j.level, j.employment, j.workplace,
         j.pay_low, j.pay_high, j.hourly, j.summary, j.posted_at, j.expires_at,
         j.apply_url,
         c.id as company_id, c.name as company
    from jobs j
    join companies c on c.id = j.company_id
   where j.status = 'published' and j.expires_at > now()
   order by j.posted_at desc
`) as Row[];

/* The owner's house rule is no em dashes in anything a reader sees, and the
   sourced rows still carry some. Prose from the rows goes through this on its
   way into a page; the facts are untouched, only the punctuation between
   clauses changes. Titles are fixed once, below, so every output (the pages,
   their JSON-LD, jobs.json and llms.txt) shows the same one. */
/** Strings and numbers as text; anything else (null, objects) as nothing. */
const asText = (v: unknown) =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : "";

const plain = (v: unknown) => dashless(asText(v), ", ");

for (const j of jobs) {
  j.title = dashless(String(j.title));
  if (j.summary !== null) j.summary = plain(j.summary);
}

const esc = (v: unknown) =>
  plain(v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/* A fact nobody sourced is left out of the page and is null in the data —
   never filled in with a plausible number. */
const fact = (label: string, value: unknown) =>
  value === null || value === undefined || value === ""
    ? ""
    : `      <div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>\n`;

const page = (
  title: string,
  description: string,
  body: string,
  canonical: string,
  nav: string,
) =>
  `<!doctype html>
<html lang="en">
  <head>
    <!-- Google Analytics (GA4 through the Google tag). Production host only,
         so local dev, e2e runs and Vercel previews never count as visits. -->
    <script>
      if (location.hostname === "spokanetechjobs.com") {
        window.dataLayer = window.dataLayer || [];
        window.gtag = function () { dataLayer.push(arguments); };
        gtag("js", new Date());
        const s = document.createElement("script");
        s.async = true;
        s.src = "https://www.googletagmanager.com/gtm.js?id=GTM-K4F4FT4D";
        document.head.append(s);
      }
    </script>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    <link rel="canonical" href="${canonical}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Spokane Tech Jobs" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:image" content="${OG_IMAGE}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(OG_IMAGE_ALT)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:image" content="${OG_IMAGE}" />
    <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large" />
    <link rel="preload" href="/fonts/instrument-sans-latin.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="preload" href="/fonts/instrument-serif-latin.woff2" as="font" type="font/woff2" crossorigin />
    <link rel="stylesheet" href="/fonts/fonts.css" />
    <!-- The same stylesheet as terms, privacy and 404, so the colours are the
         app's tokens in both themes rather than a third copy in raw hex. Only
         what those pages do not already style is added here. -->
    <link rel="stylesheet" href="/static.css" />
    <style>
      h1 { margin-top: 1.5rem; }
      .lede { color: var(--ink-3); margin: 0 0 2rem; }
      dl { display: grid; gap: .75rem; margin: 0; }
      dt { font-size: .8125rem; color: var(--ink-3); }
      dd { margin: 0; color: var(--ink); }
      ul { padding-left: 1.1rem; }
      li + li { margin-top: .5rem; }
      .role-meta { color: var(--ink-3); font-size: .875rem; }
      .logo { border-radius: 50%; border: 1px solid var(--line-2); background: #fff; object-fit: contain; padding: 4px; margin-top: 2rem; }
    </style>
  </head>
  <body>
    <div class="wrap">
      <header class="top"><a class="mark" href="${SITE}/">Spokane Tech Jobs</a><nav>${nav}</nav></header>
      <main>
${body}
      </main>
      <footer>
        <p>
          Open data, ${LICENCE}. The directory is also available as
          <a href="${SITE}/data/companies.json">JSON</a> and as
          <a href="${SITE}/llms-full.txt">plain text</a>.
        </p>
      </footer>
    </div>
  </body>
</html>
`;

/* ---- one page per company ---------------------------------------------- */

rmSync(`${out}companies`, { recursive: true, force: true });
mkdirSync(`${out}companies`, { recursive: true });

/* Google for Jobs reads `JobPosting`, and only from fields this board
   actually holds. Anything the row does not carry is left out rather than
   filled in: no pay range means no `baseSalary`, and an employment type with
   no schema.org equivalent (Apprentice) means no `employmentType`. */
const EMPLOYMENT: Record<string, string> = {
  "Full-time": "FULL_TIME",
  Contract: "CONTRACTOR",
  Internship: "INTERN",
};

const iso = (v: unknown) =>
  typeof v === "string" || typeof v === "number" || v instanceof Date
    ? new Date(v).toISOString()
    : undefined;

/** The board's pay format, as payRange in src/domain.ts writes it. */
const pay = (j: Row) => {
  if (j.pay_low === null || j.pay_high === null) return "Pay not posted";
  const lo = Number(j.pay_low);
  const hi = Number(j.pay_high);
  if (j.hourly) {
    const hr = (n: number) => `$${Number.isInteger(n) ? n : n.toFixed(2)}`;
    return lo === hi ? `${hr(lo)}/hr` : `${hr(lo)}–${hr(hi)}/hr`;
  }
  const k = (n: number) => `$${Math.round(n / 1000)}k`;
  return `${k(lo)}–${k(hi)}`;
};

const orgId = (c: Row) => `${SITE}/companies/${c.id}.html#organization`;

const address = (c: Row) => ({
  "@type": "PostalAddress",
  streetAddress: c.address || undefined,
  addressLocality: c.city,
  addressRegion: c.state,
  postalCode: c.zip || undefined,
  addressCountry: "US",
});

const posting = (c: Row, j: Row) => ({
  "@type": "JobPosting",
  "@id": `${SITE}/companies/${c.id}.html#job-${j.id}`,
  url: `${SITE}/companies/${c.id}.html#job-${j.id}`,
  title: j.title,
  /* Google requires a description. The summary is the posting's own words;
     a row without one is described by its classification, which is what the
     page shows for it too. */
  description:
    plain(j.summary) ||
    `${j.title}: ${j.level} ${j.discipline}, ${j.employment}, ${j.workplace}.`,
  identifier: {
    "@type": "PropertyValue",
    name: "Spokane Tech Jobs",
    value: j.id,
  },
  datePosted: iso(j.posted_at),
  validThrough: iso(j.expires_at),
  employmentType: EMPLOYMENT[String(j.employment)],
  hiringOrganization: { "@id": orgId(c) },
  jobLocation: { "@type": "Place", address: address(c) },
  jobLocationType: j.workplace === "Remote-first" ? "TELECOMMUTE" : undefined,
  baseSalary:
    j.pay_low !== null && j.pay_high !== null
      ? {
          "@type": "MonetaryAmount",
          currency: "USD",
          value: {
            "@type": "QuantitativeValue",
            minValue: Number(j.pay_low),
            maxValue: Number(j.pay_high),
            unitText: j.hourly ? "HOUR" : "YEAR",
          },
        }
      : undefined,
  directApply: false,
});

const role = (j: Row) =>
  `      <li id="job-${esc(j.id)}">
        ${j.apply_url ? `<a href="${esc(j.apply_url)}" rel="nofollow">${esc(j.title)}</a>` : esc(j.title)}
        <div class="role-meta">${esc(j.level)} ${esc(j.discipline)}, ${esc(j.employment)}, ${esc(j.workplace)}. ${esc(pay(j))}.</div>
      </li>`;

/* The tagline plus a full stop is still the tagline. */
const same = (a: unknown, b: unknown) => {
  const n = (v: unknown) => asText(v).trim().replace(/\.$/, "");
  return n(a) === n(b);
};

for (const c of companies) {
  const jd = jobs.filter((j) => j.company_id === c.id);
  const org = {
    "@type": "Organization",
    "@id": orgId(c),
    name: c.name,
    description: plain(c.about || c.tagline),
    url: c.website
      ? `https://${String(c.website).replace(/^https?:\/\//, "")}`
      : undefined,
    telephone: c.phone ?? undefined,
    foundingDate: c.founded ? String(c.founded) : undefined,
    numberOfEmployees: c.headcount ?? undefined,
    address: address(c),
    geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lng },
    logo: c.logo_url ? `${SITE}${c.logo_url}` : undefined,
  };
  const ld = {
    "@context": "https://schema.org",
    "@graph": [org, ...jd.map((j) => posting(c, j))],
  };
  const body = `    ${c.logo_url ? `<img class="logo" src="${SITE}${c.logo_url}" alt="" width="48" height="48" />` : ""}
    <h1>${esc(c.name)}</h1>
    <p class="lede">${esc(c.tagline)}</p>
    ${c.about && !same(c.about, c.tagline) ? `<p>${esc(c.about)}</p>` : ""}
    <h2>Details</h2>
    <dl>
${fact("Industry", c.industry)}${fact("District", c.district)}${fact("Address", [c.address, `${c.city}, ${c.state} ${c.zip ?? ""}`.trim()].filter(Boolean).join(", "))}${fact("Team", c.headcount && `${c.headcount} people`)}${fact("Founded", c.founded)}${fact("Workplace", c.workplace)}${fact("Phone", c.phone)}${fact("Website", c.website)}    </dl>
    <h2>Open roles</h2>
    ${
      jd.length
        ? `<ul>\n${jd.map(role).join("\n")}\n    </ul>`
        : `<p>No roles listed on Spokane Tech Jobs right now.</p>`
    }
    <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;
  writeFileSync(
    `${out}companies/${c.id}.html`,
    page(
      `${c.name} | Spokane Tech Jobs`,
      plain(c.tagline),
      body,
      `${SITE}/companies/${c.id}.html`,
      `<a href="${SITE}/companies/">All companies</a> · <a href="${SITE}/">Map</a>`,
    ),
  );
}

/* ---- the index of them -------------------------------------------------- */

writeFileSync(
  `${out}companies/index.html`,
  page(
    "Companies | Spokane Tech Jobs",
    `Every company in the Spokane Tech Jobs directory: ${companies.map((c) => c.name).join(", ")}.`,
    `    <h1>Companies</h1>
    <p class="lede">Every company in the directory, ${companies.length} of them, each sourced from public records.</p>
    <ul>
${companies.map((c) => `      <li><a href="${SITE}/companies/${c.id}.html">${esc(c.name)}</a>: ${esc(c.tagline)}</li>`).join("\n")}
    </ul>`,
    `${SITE}/companies/`,
    `<a href="${SITE}/">Map</a>`,
  ),
);

/* ---- the data ----------------------------------------------------------- */

mkdirSync(`${out}data`, { recursive: true });
const meta = {
  name: "Spokane Tech Jobs directory",
  url: SITE,
  licence: LICENCE,
  attribution: "Spokane Tech Jobs",
  generated: new Date().toISOString(),
  note: "Every field is sourced or null. A null is a fact nobody has published, not a zero.",
};
writeFileSync(
  `${out}data/companies.json`,
  JSON.stringify({ ...meta, companies }, null, 2),
);
writeFileSync(
  `${out}data/jobs.json`,
  JSON.stringify({ ...meta, jobs }, null, 2),
);

/* ---- llms.txt ----------------------------------------------------------- */

const line = (c: Row) =>
  `- [${c.name}](${SITE}/companies/${c.id}.html): ${plain(c.tagline)}`;

writeFileSync(
  `${out}llms.txt`,
  `# Spokane Tech Jobs

> A directory and job board for the tech ecosystem of Spokane, Eastern
> Washington and North Idaho: the companies, the roles they have open, and the
> people building here, on one map. Every row is sourced from public records; a fact nobody published is
> null rather than guessed.

The data is open, ${LICENCE}. Use it, quote it, reuse it; attribution to
Spokane Tech Jobs is all that is asked.

Employers: adding a company and posting jobs are both free, and listings run
90 days with a one-click refresh. See ${SITE}/employers/

## Companies

${companies.map(line).join("\n")}

## Data

- [companies.json](${SITE}/data/companies.json): the directory as JSON
- [jobs.json](${SITE}/data/jobs.json): open roles as JSON
- [llms-full.txt](${SITE}/llms-full.txt): the whole directory in plain text
- [OpenAPI description](${SITE}/data/openapi.json): schemas for companies.json and jobs.json
- [Open data docs](${SITE}/data/): how to read the files
- [API catalog](${SITE}/.well-known/api-catalog): RFC 9727 linkset

## Pages

- [Map](${SITE}/): the directory as an interactive map
- [Companies](${SITE}/companies/): every company, one page each
`,
);

const full = companies
  .map((c) => {
    const jd = jobs.filter((j) => j.company_id === c.id);
    const facts = [
      ["Industry", c.industry],
      ["District", c.district],
      [
        "Address",
        c.address
          ? `${c.address}, ${c.city}, ${c.state} ${c.zip ?? ""}`.trim()
          : null,
      ],
      ["Team", c.headcount ? `${c.headcount} people` : null],
      ["Founded", c.founded],
      ["Workplace", c.workplace],
      ["Website", c.website],
      ["Phone", c.phone],
    ]
      .filter(([, v]) => v !== null && v !== undefined && v !== "")
      .map(([k, v]) => `${k}: ${v}`)
      .join("\n");
    return `## ${c.name}\n\n${plain(c.about || c.tagline)}\n\n${facts}\n\nOpen roles: ${
      jd.length ? jd.map((j) => j.title).join(", ") : "none listed"
    }\nPage: ${SITE}/companies/${c.id}.html\n`;
  })
  .join("\n");

writeFileSync(
  `${out}llms-full.txt`,
  `# Spokane Tech Jobs: the whole directory

Source: ${SITE}
Licence: ${LICENCE}, attribution to Spokane Tech Jobs
Generated: ${new Date().toISOString().slice(0, 10)}
Companies: ${companies.length}. Open roles: ${jobs.length}.

Every field here is sourced from public records. A field that could not be
sourced is absent rather than estimated.

${full}`,
);

/* ---- sitemap ------------------------------------------------------------ */

const today = new Date().toISOString().slice(0, 10);
writeFileSync(
  `${out}sitemap.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}/</loc><lastmod>${today}</lastmod><priority>1.0</priority></url>
  <url><loc>${SITE}/companies/</loc><lastmod>${today}</lastmod><priority>0.9</priority></url>
  <url><loc>${SITE}/about/</loc><lastmod>${today}</lastmod><priority>0.7</priority></url>
  <url><loc>${SITE}/employers/</loc><lastmod>${today}</lastmod><priority>0.8</priority></url>
  <url><loc>${SITE}/terms/</loc><lastmod>${today}</lastmod><priority>0.2</priority></url>
  <url><loc>${SITE}/privacy/</loc><lastmod>${today}</lastmod><priority>0.2</priority></url>
${companies.map((c) => `  <url><loc>${SITE}/companies/${c.id}.html</loc><lastmod>${today}</lastmod><priority>0.8</priority></url>`).join("\n")}
</urlset>
`,
);

console.log(
  `exported → ${companies.length} companies, ${jobs.length} jobs, sitemap, llms.txt, llms-full.txt, JSON`,
);
