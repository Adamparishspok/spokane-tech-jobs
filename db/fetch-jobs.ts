/**
 * Reads open roles off the public job-board feeds of directory companies.
 *
 *   bun run db:fetch-jobs     then review db/research/feed-jobs.json
 *   bun run db:load-jobs      to publish
 *
 * Most employers post through an applicant-tracking system that publishes its
 * board as JSON — Greenhouse, Lever, Ashby, Workday and the rest — so nothing
 * here scrapes a page meant for people. db/research/job-feeds.json says which
 * system each company uses, found from the company's own careers page.
 *
 * A posting is kept only if all of these hold, and every one that is dropped
 * is written to `excluded` with the reason, so the rules can be argued with:
 *
 * - It is located in the region, or it is remote at a company headquartered
 *   here (`remote_ok`).
 * - Its title maps onto one of the board's disciplines. Welders, drivers and
 *   warehouse roles are real jobs, but not what this board lists.
 * - It states a pay range. The schema requires one, and Washington law
 *   requires one on the posting, so a role without it is left out rather
 *   than given a guessed range.
 *
 * Title, pay and dates are the posting's own. discipline, level and workplace
 * are classification, as in real-jobs.json; summary, responsibilities and
 * requirements are lifted from the posting's own text, not written here.
 */
import { readFileSync, writeFileSync } from "node:fs";

type Feed = {
  company: string;
  provider: string;
  board?: string;
  boards?: string[];
  endpoint?: string;
  search?: string;
  /** Site names a board uses for its offices here, e.g. a clinic's name. */
  local_names?: string[];
  remote_ok: boolean;
};

/** One posting as a feed gives it, before any of the rules above. */
type Raw = {
  title: string;
  location: string;
  remote: boolean | null;
  hybrid: boolean | null;
  html: string;
  url: string;
  posted_at: string | null;
  employment: string | null;
  /** Pay the feed states as structured data, when it has any. */
  pay?: { low: number; high: number; hourly: boolean } | null;
};

const { feeds } = JSON.parse(
  readFileSync(new URL("./research/job-feeds.json", import.meta.url), "utf8"),
) as { feeds: Feed[] };

const UA = { "User-Agent": "spokanetechjobs.com job feed reader" };
/* A 429 means slow down, so back off and ask again rather than give up. */
async function get(url: string, init?: RequestInit) {
  for (let wait = 2000; ; wait *= 2) {
    const res = await fetch(url, {
      ...init,
      headers: { ...UA, ...(init?.headers ?? {}) },
    });
    if (res.status === 429 && wait <= 32000) {
      await Bun.sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return res;
  }
}
const getJson = async (url: string, init?: RequestInit) =>
  (await get(url, init)).json() as Promise<any>;
const getText = async (url: string) => (await get(url)).text();

/** A few at a time: these are other people's servers. */
async function pooled<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>) {
  const out: R[] = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    }),
  );
  return out;
}

/** The schema.org JobPosting a detail page embeds, which most ATSs do. */
function jobPosting(page: string): any | null {
  for (const m of page.matchAll(
    /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const d = JSON.parse(m[1]);
      for (const x of [d, ...(Array.isArray(d) ? d : (d["@graph"] ?? []))])
        if (x?.["@type"] === "JobPosting") return x;
    } catch {
      /* A malformed block; try the next one. */
    }
  }
  return null;
}

const READ: Record<string, (f: Feed) => Promise<Raw[]>> = {
  async greenhouse(f) {
    const d = await getJson(
      `https://boards-api.greenhouse.io/v1/boards/${f.board}/jobs?content=true`,
    );
    return d.jobs.map((j: any) => ({
      title: j.title,
      location: j.location?.name ?? "",
      remote: null,
      hybrid: null,
      html: decode(j.content ?? ""),
      url: j.absolute_url,
      posted_at: j.first_published ?? j.updated_at ?? null,
      employment: null,
    }));
  },

  async lever(f) {
    const d = await getJson(
      `https://api.lever.co/v0/postings/${f.board}?mode=json`,
    );
    return d.map((j: any) => ({
      title: j.text,
      location: [j.categories?.location, ...(j.categories?.allLocations ?? [])]
        .filter(Boolean)
        .join("; "),
      remote: j.workplaceType ? j.workplaceType === "remote" : null,
      hybrid: j.workplaceType ? j.workplaceType === "hybrid" : null,
      html: [
        j.description,
        ...(j.lists ?? []).map(
          (l: any) => `<h3>${l.text}</h3><ul>${l.content}</ul>`,
        ),
        j.additional,
      ].join(""),
      url: j.hostedUrl,
      posted_at: j.createdAt ? new Date(j.createdAt).toISOString() : null,
      employment: j.categories?.commitment ?? null,
      pay: j.salaryRange
        ? {
            low: j.salaryRange.min,
            high: j.salaryRange.max,
            hourly: /hour/i.test(j.salaryRange.interval ?? ""),
          }
        : null,
    }));
  },

  async ashby(f) {
    const d = await getJson(
      `https://api.ashbyhq.com/posting-api/job-board/${f.board}?includeCompensation=true`,
    );
    return d.jobs
      .filter((j: any) => j.isListed)
      .map((j: any) => {
        const base = j.compensation?.summaryComponents?.find(
          (c: any) => c.compensationType === "Salary",
        );
        return {
          title: j.title,
          location: [
            j.location,
            ...(j.secondaryLocations ?? []).map((s: any) => s.location),
          ]
            .filter(Boolean)
            .join("; "),
          remote: j.workplaceType ? j.workplaceType === "Remote" : j.isRemote,
          hybrid: j.workplaceType ? j.workplaceType === "Hybrid" : null,
          html: j.descriptionHtml ?? "",
          url: j.jobUrl,
          posted_at: j.publishedAt ?? null,
          employment: j.employmentType ?? null,
          pay:
            base?.minValue && base?.maxValue
              ? {
                  low: base.minValue,
                  high: base.maxValue,
                  hourly: /hour/i.test(base.interval ?? ""),
                }
              : null,
        };
      });
  },

  async workday(f) {
    const list: any[] = [];
    /* Workday reports the total on the first page only; later pages say 0. */
    let total = Infinity;
    for (let offset = 0; offset < total; offset += 20) {
      const d = await getJson(`${f.endpoint}/jobs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          limit: 20,
          offset,
          searchText: f.search ?? "",
          appliedFacets: {},
        }),
      });
      if (offset === 0) total = d.total;
      list.push(...d.jobPostings);
      if (!d.jobPostings.length) break;
    }
    /* The list only says "3 Locations" for a multi-site role, so the region
       test needs the detail, and so does everything else. */
    return pooled(list, 6, async (j) => {
      const d = (await getJson(`${f.endpoint}${j.externalPath}`))
        .jobPostingInfo;
      const where = [d.location, ...(d.additionalLocations ?? [])].join("; ");
      return {
        title: d.title,
        location: where,
        remote: /remote/i.test(d.remoteType ?? "") || null,
        hybrid: /hybrid/i.test(d.remoteType ?? "") || null,
        html: d.jobDescription ?? "",
        url: d.externalUrl,
        posted_at: d.startDate ?? null,
        employment: d.timeType ?? null,
      };
    });
  },

  async bamboohr(f) {
    const base = `https://${f.board}.bamboohr.com/careers`;
    const d = await getJson(`${base}/list`);
    return pooled(d.result, 4, async (j: any) => {
      const o = (await getJson(`${base}/${j.id}/detail`)).result.jobOpening;
      /* Boards fill one of two location fields, never reliably the same one. */
      const loc = j.atsLocation?.city ? j.atsLocation : (j.location ?? {});
      return {
        title: o.jobOpeningName,
        location: [loc.city, loc.state].filter(Boolean).join(", "),
        /* BambooHR's locationType: 0 on-site, 1 remote, 2 hybrid. */
        remote: j.locationType === "1" || j.isRemote === true,
        hybrid: j.locationType === "2",
        html: [
          o.description,
          o.compensation && `<p>Compensation: ${o.compensation}</p>`,
        ]
          .filter(Boolean)
          .join(""),
        url: o.jobOpeningShareUrl,
        posted_at: o.datePosted ?? null,
        employment: o.employmentStatusLabel ?? null,
      };
    });
  },

  async smartrecruiters(f) {
    const out: Raw[] = [];
    for (const board of f.boards ?? []) {
      const d = await getJson(
        `https://api.smartrecruiters.com/v1/companies/${board}/postings?limit=100`,
      );
      out.push(
        ...(await pooled(d.content, 4, async (j: any) => {
          const p = await getJson(
            `https://api.smartrecruiters.com/v1/companies/${board}/postings/${j.id}`,
          );
          const s = p.jobAd?.sections ?? {};
          return {
            title: p.name,
            location: p.location?.fullLocation ?? "",
            remote: p.location?.remote ?? null,
            hybrid: p.location?.hybrid ?? null,
            html: [
              "companyDescription",
              "jobDescription",
              "qualifications",
              "additionalInformation",
            ]
              .map((k) => s[k] && `<h3>${s[k].title}</h3>${s[k].text}`)
              .filter(Boolean)
              .join(""),
            url: p.postingUrl ?? p.applyUrl,
            posted_at: p.releasedDate ?? null,
            employment: p.typeOfEmployment?.label ?? null,
          };
        })),
      );
    }
    return out;
  },

  async workable(f) {
    const d = await getJson(
      `https://apply.workable.com/api/v1/widget/accounts/${f.board}?details=true`,
    );
    return d.jobs.map((j: any) => ({
      title: j.title,
      location: [j.city, j.state].filter(Boolean).join(", "),
      remote: j.telecommuting ?? null,
      hybrid: null,
      html: j.description ?? "",
      url: j.url,
      posted_at: j.published_on ?? null,
      employment: j.employment_type ?? null,
    }));
  },

  async rippling(f) {
    const d = await getJson(
      `https://ats.rippling.com/api/v2/board/${f.board}/jobs?page=0&pageSize=100`,
    );
    /* The list repeats a posting once per location. */
    const ids = [...new Set(d.items.map((j: any) => j.id as string))];
    return pooled(ids, 4, async (id) => {
      const p = await getJson(
        `https://ats.rippling.com/api/v2/board/${f.board}/jobs/${id}`,
      );
      const locs = p.workLocations ?? [];
      const range = p.payRangeDetails?.[0];
      return {
        title: p.name,
        location: locs.map((l: any) => l.name ?? l).join("; "),
        remote: locs.length
          ? locs.every((l: any) => /remote/i.test(l.workplaceType ?? ""))
          : null,
        hybrid: locs.some((l: any) => /hybrid/i.test(l.workplaceType ?? "")),
        html: [p.description?.company, p.description?.role]
          .filter(Boolean)
          .join(""),
        url: p.url,
        posted_at: p.createdOn ?? null,
        employment: p.employmentType?.label ?? null,
        pay:
          range?.rangeStart && range?.rangeEnd
            ? {
                low: range.rangeStart,
                high: range.rangeEnd,
                hourly: /hour/i.test(range.frequency ?? ""),
              }
            : null,
      };
    });
  },

  async paylocity(f) {
    const page = await getText(
      `https://recruiting.paylocity.com/recruiting/jobs/All/${f.board}`,
    );
    const data = JSON.parse(
      /window\.pageData = (\{[\s\S]*?\});\s*\n/.exec(page)?.[1] ??
        '{"Jobs":[]}',
    );
    /* One at a time: Paylocity rate-limits detail pages hard. */
    return pooled(
      data.Jobs.filter((j: any) => !j.IsInternal),
      1,
      async (j: any) => {
        await Bun.sleep(750);
        const url = `https://recruiting.paylocity.com/Recruiting/Jobs/Details/${j.JobId}`;
        const ld = jobPosting(await getText(url));
        const at = j.JobLocation ?? {};
        return {
          title: j.JobTitle,
          location: [at.City, at.State].filter(Boolean).join(", "),
          remote: j.IsRemote ?? null,
          hybrid: null,
          html: ld?.description ?? "",
          url,
          posted_at: j.PublishedDate ?? null,
          employment: ld?.employmentType ?? null,
        };
      },
    );
  },
};

/* ---------- the rules ---------- */

/* Cities that are in the region whatever state the feed forgets to name. */
const SURE =
  /\b(spokane|liberty lake|coeur d.? ?alene|post falls|sandpoint|sagle|pullman|wenatchee|walla walla|bonners ferry|airway heights|cheney|deer park|rathdrum|hayden|millwood|colville|moses lake|ellensburg|kennewick|pasco|clarkston|lewiston)\b/i;
/* Names that are also towns elsewhere, so they need the state with them. */
const WITH_STATE =
  /\b(moscow|richland|yakima|mead)\b[^;]*\b(id|idaho|wa|washington)\b|\b(idaho|washington)\b\s*-\s*(moscow|richland|yakima|mead)\b/i;
const REMOTE = /\bremote\b|work from home|\bwfh\b|anywhere/i;

const inRegion = (where: string) => SURE.test(where) || WITH_STATE.test(where);

/** Title → discipline. Order matters: the first match wins. */
const DISCIPLINES: [RegExp, string][] = [
  [/\b(ux|ui|designer|design lead|creative director|graphic)\b/i, "Design"],
  [
    /\b(data (scientist|science|engineer|analyst)|analytics|machine learning|\bml\b|artificial intelligence|\bai\b engineer|bi developer|business intelligence|statistic|research analyst|economist)/i,
    "Data",
  ],
  [
    /\bproduct (manager|owner|lead|director|marketing)|\bhead of product/i,
    "Product",
  ],
  [
    /\b(software|firmware|hardware|electrical|mechanical|systems|devops|site reliability|sre|security|network|cloud|embedded|test|qa|quality assurance|application|automation|controls|power|protection|integration|solutions|platform|backend|front.?end|full.?stack|web) (engineer|developer|architect|programmer|technician)|\bengineer(ing)?\b|\bdeveloper\b|\bprogrammer\b|\barchitect\b/i,
    "Engineering",
  ],
  [
    /\b(qa|quality assurance|test) (specialist|analyst|lead)|product security|cybersecurity/i,
    "Engineering",
  ],
  [
    /\b(sales|account (executive|manager)|client executive|business development|\bbdr\b|\bsdr\b|partnership)/i,
    "Sales",
  ],
  [
    /\b(support|help ?desk|service desk|customer success|technical account|implementation)/i,
    "Support",
  ],
  [
    /\b(it (manager|specialist|administrator|technician|analyst|director)|system administrator|sysadmin|project manager|program manager|scrum|technical writer|it operations|it business analyst)\b|internal technolog/i,
    "Operations",
  ],
];
const discipline = (title: string) =>
  DISCIPLINES.find(([re]) => re.test(title))?.[1] ?? null;

const level = (title: string) =>
  /\b(intern|internship|co-?op)\b/i.test(title)
    ? "Junior"
    : /\b(director|vp|vice president|head of|chief|lead)\b/i.test(title) ||
        /* A product or project manager manages work, not people. */
        /\bmanager\b/i.test(
          title.replace(/\b(product|project|program|account) manager/gi, ""),
        )
      ? "Lead"
      : /\b(staff|principal|distinguished|architect)\b/i.test(title)
        ? "Staff"
        : /\b(senior|sr\.?|iii|iv)\b/i.test(title)
          ? "Senior"
          : /\b(junior|jr\.?|associate|entry|apprentice|i)\b/i.test(title)
            ? "Junior"
            : "Mid";

const employment = (title: string, stated: string | null) =>
  /\b(intern|internship|co-?op)\b/i.test(title)
    ? "Internship"
    : /\bapprentice/i.test(title)
      ? "Apprentice"
      : /contract|temporary|temp\b/i.test(stated ?? "")
        ? "Contract"
        : "Full-time";

function decode(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) =>
      String.fromCodePoint(parseInt(h, 16)),
    )
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");
}
const text = (html: string) =>
  decode(html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();

/**
 * The pay range the posting states. Only a range written next to a word that
 * says it is pay — "pay range", "salary", "compensation", "wage" — and not one
 * that follows "commission" or "bonus", which is a different number.
 */
function payOf(body: string) {
  const money = String.raw`\$\s?(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s*([kK])?`;
  const re = new RegExp(
    String.raw`(pay|salary|compensation|wage|base|hourly rate|rate of pay|range)[^$.]{0,80}?${money}\s*(?:-|–|—|to)\s*${money}([^.]{0,40})`,
    "gi",
  );
  for (const m of body.matchAll(re)) {
    const lead = body.slice(Math.max(0, m.index! - 60), m.index! + m[0].length);
    if (/commission|bonus|on.target|\bote\b/i.test(lead)) continue;
    /* "$110,000k" is a typo for $110,000, not $110M: a K only multiplies a
       number written short. */
    const num = (n: string, k?: string) => {
      const v = Number(n.replace(/,/g, ""));
      return k && v < 1000 ? v * 1000 : v;
    };
    let low = num(m[2], m[3]);
    const high = num(m[4], m[5]);
    /* "$52 - $83K": the K was written once and means both. */
    if (low < 1000 && high >= 1000 && low * 1000 <= high) low *= 1000;
    if (high > low * 4) continue;
    if (!(low > 0 && high >= low)) continue;
    const hourly = /hour|\/hr|hr\b/i.test(m[6]) || high < 300;
    return { low: Math.round(low), high: Math.round(high), hourly };
  }
  return null;
}

/** List items under the first heading that matches, as the posting wrote them. */
function listUnder(html: string, heading: RegExp) {
  const parts = html.split(/<(?:h\d|strong|b)\b[^>]*>/i);
  for (const p of parts.slice(1)) {
    const head = text(p.split(/<\/(?:h\d|strong|b)>/i)[0]);
    if (head.length > 80 || !heading.test(head)) continue;
    const items = [...p.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
      .map((m) => text(m[1]))
      .filter((t) => t.length > 3 && t.length < 400);
    if (items.length) return items.slice(0, 8);
  }
  return [];
}

/* Sentences every posting carries that say nothing about the role. */
const BOILERPLATE =
  /\b(pay|salary|compensation|benefits?|401|equal opportunity|eeo|accommodation|employee-owners|quality of life|starting pay|apply|applicants|background check|designs, manufactures|we anticipate filling|enjoy|perks)\b/i;
const ABOUT_ROLE =
  /\b(hiring (a|an)\b|seeking|looking for|you will|you'll|this role|this position|responsible for|join our|as an? [^,]{3,60}, you)/i;

/** The posting's own sentences about the role, not about the company. */
function summaryOf(html: string, title: string) {
  /* A heading, a paragraph or a list item ends a sentence too, so "Job
     Summary" does not glue itself onto the line after it. */
  const blocks = html.replace(/<\/(p|h\d|li|div)>|<br\s*\/?>/gi, "\n");
  const sentences = text(blocks.replace(/\n/g, " ¶ "))
    .replace(/https?:\/\/\S+/g, "")
    .split(/(?<=[.!?])\s+|\s*¶\s*/)
    .map((s) => s.trim());
  /* What follows a "Job Summary" heading is the posting's own summary. */
  const head = sentences.findIndex((s) =>
    /^(job |position |role )?(summary|overview)$/i.test(s),
  );
  const useful = (head >= 0 ? sentences.slice(head + 1) : sentences).filter(
    (s) => s.length >= 40 && !BOILERPLATE.test(s),
  );
  const at =
    head >= 0
      ? 0
      : Math.max(
          0,
          useful.findIndex((s) => ABOUT_ROLE.test(s)),
        );
  let line = useful[at] ?? "";
  if (line && line.length < 180 && useful[at + 1]) line += " " + useful[at + 1];
  if (line.length > 320) line = line.slice(0, 317).replace(/\s\S*$/, "") + "…";
  return line || title;
}

/** "Washington - Pullman" or "Pullman, Washington" → "Pullman, WA". */
function placeOf(where: string) {
  const here = where
    .split(";")
    .map((s) => s.trim())
    .find(inRegion);
  if (!here) return null;
  const ST: Record<string, string> = { washington: "WA", idaho: "ID" };
  const flipped = /^(washington|idaho)\s*-\s*(.+)$/i.exec(here);
  const [city, state] = flipped
    ? [flipped[2], flipped[1]]
    : [here.split(",")[0], here.split(",")[1] ?? ""];
  const st = ST[state.trim().toLowerCase()] ?? state.trim();
  return st ? `${city.trim()}, ${st}` : city.trim();
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

/* ---------- run ---------- */

const jobs: any[] = [];
const excluded: {
  company: string;
  title: string;
  url: string;
  reason: string;
}[] = [];
const failed: { company: string; error: string }[] = [];
const seen = new Set<string>();

for (const f of feeds) {
  const read = READ[f.provider];
  let raws: Raw[] = [];
  try {
    raws = await read(f);
  } catch (e) {
    failed.push({ company: f.company, error: String(e) });
    console.log(`  fail  ${f.company} — ${e}`);
    continue;
  }
  let kept = 0;
  for (const r of raws) {
    if (seen.has(r.url)) continue;
    seen.add(r.url);
    const drop = (reason: string) =>
      excluded.push({ company: f.company, title: r.title, url: r.url, reason });
    const body = text(r.html);
    const where = r.location;
    const remote = r.remote ?? (REMOTE.test(where) && !inRegion(where));
    const local =
      inRegion(where) ||
      (f.local_names ?? []).some((n) => where.includes(n)) ||
      /* A small company's own board that names no place at all is hiring
         at its one office, which is here. */
      (!where.trim() && f.remote_ok);
    if (!local && !(remote && f.remote_ok)) {
      drop(`not in the region (${where || "no location"})`);
      continue;
    }
    const d = /\bweld(ing)? inspector|\bcwi\b/i.test(r.title)
      ? null
      : discipline(r.title);
    if (!d) {
      drop("not a role this board lists");
      continue;
    }
    const pay = r.pay ?? payOf(body);
    if (!pay) {
      drop("no pay range on the posting");
      continue;
    }
    /* One role posted once per site is still one role. */
    const same = `${f.company}|${r.title.trim()}|${pay.low}|${pay.high}`;
    if (seen.has(same)) continue;
    seen.add(same);
    /* Workplace: what the feed says, then what the posting says, and a
       posting that names an office in the region and says neither is
       on-site there — the same reading real-jobs.json gives SEL's. */
    const workplace =
      r.hybrid || /\bhybrid\b/i.test(body)
        ? "Hybrid"
        : remote
          ? "Remote-first"
          : "On-site";
    const place = placeOf(where);
    let summary = summaryOf(r.html, r.title);
    if (place) summary += ` Based in ${place}.`;
    jobs.push({
      id: `${f.company}-${slug(r.title)}-${slug(r.url.split("/").pop() ?? "").slice(-12)}`,
      company: f.company,
      title: r.title.trim(),
      discipline: d,
      level: level(r.title),
      employment: employment(r.title, r.employment),
      workplace,
      pay_low: pay.low,
      pay_high: pay.high,
      hourly: pay.hourly,
      summary,
      responsibilities: listUnder(
        r.html,
        /responsib|what you.ll do|duties|the role|day.to.day|you will/i,
      ),
      requirements: listUnder(
        r.html,
        /requir|qualif|what you.ll bring|skills|experience|who you are|you have/i,
      ),
      apply_url: r.url,
      posted_at: r.posted_at ? new Date(r.posted_at).toISOString() : null,
      closes_at: null,
      sources: [r.url],
      location: where,
    });
    kept++;
  }
  console.log(
    `  ${String(kept).padStart(4)}  ${f.company} (${raws.length} on the board)`,
  );
}

const out = {
  _about: `Open roles read off directory companies' own job-board feeds by db/fetch-jobs.ts on ${new Date().toISOString().slice(0, 10)}. title, pay and posted date are the posting's own; summary, responsibilities and requirements are its own text. discipline, level and workplace are classification. Regenerated on every run — edit db/fetch-jobs.ts or job-feeds.json, not this file.`,
  jobs,
  excluded,
  failed,
};
writeFileSync(
  new URL("./research/feed-jobs.json", import.meta.url),
  JSON.stringify(out, null, 2) + "\n",
);
console.log(
  `\n  ${jobs.length} kept, ${excluded.length} left out, ${failed.length} feeds failed → db/research/feed-jobs.json`,
);
