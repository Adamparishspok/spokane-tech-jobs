/**
 * Fetches each company's logo and stores it in this repository.
 *
 *   bun run db:logos
 *
 * Self-hosted rather than hot-linked, for two reasons. A marker that loads
 * from someone else's CDN disappears the day they rate-limit us, and every
 * reader's browser would be telling that third party which companies they are
 * looking at. Fetching once and committing the file costs a few kilobytes and
 * owes nobody anything.
 *
 * logo.dev first: it serves the company's actual mark at 256px, where every
 * other source serves a favicon. Asked with `fallback=404`, it answers a domain
 * it does not know with a 404 rather than a generated monogram, and then the
 * older sources below get their turn, in order of how good the result is:
 *
 * 1. The company's own page, read for `<link rel="apple-touch-icon">` and
 *    friends, largest declared size first. This is the only one that reliably
 *    yields something bigger than a favicon — an apple-touch-icon is 180px or
 *    better by convention, and a 16px .ico rendered at 32 is a smudge.
 * 2. Google's icon service at 256px, which handles sites whose markup hides
 *    the icon behind a manifest.
 * 3. DuckDuckGo's, which sometimes has one when Google does not.
 *
 * A company whose domain serves none of them keeps `logo_url` null and the app
 * draws its monogram — the same thing it does for a listing nobody has added a
 * website for.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local.");
  process.exit(1);
}
const sql = neon(url);
const logoDev = process.env.LOGO_DEV_TOKEN;
if (!logoDev)
  console.warn("LOGO_DEV_TOKEN is not set; falling back to favicons.");
const out = new URL("../public/logos/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
  "image/vnd.microsoft.icon": "ico",
};

const rows = (await sql`
  select id, name, website from companies where website is not null order by name
`) as { id: string; name: string; website: string }[];

const domainOf = (website: string) =>
  website
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "")
    .replace(/^www\./, "");

/** Icons a page declares, biggest first. */
async function declared(domain: string): Promise<string[]> {
  for (const base of [`https://${domain}`, `https://www.${domain}`]) {
    try {
      const res = await fetch(base, { redirect: "follow" });
      if (!res.ok) continue;
      const html = (await res.text()).slice(0, 200_000);
      const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
      const icons: { href: string; size: number }[] = [];
      for (const tag of links) {
        const rel = /rel=["']?([^"'>]+)/i.exec(tag)?.[1]?.toLowerCase() ?? "";
        if (
          !/(^|\s)(apple-touch-icon|icon|shortcut icon|mask-icon)(\s|$)/.test(
            rel,
          )
        )
          continue;
        const href = /href=["']?([^"'>\s]+)/i.exec(tag)?.[1];
        if (!href) continue;
        const sizes = /sizes=["']?(\d+)x/i.exec(tag)?.[1];
        /* An apple-touch-icon with no declared size is 180 by convention, and
           is still a better bet than a 16px favicon that says it is 16. */
        const size = sizes ? Number(sizes) : rel.includes("apple") ? 180 : 0;
        icons.push({ href: new URL(href, res.url).toString(), size });
      }
      if (icons.length)
        return icons.sort((a, b) => b.size - a.size).map((i) => i.href);
    } catch {
      /* Try www, then the icon services. */
    }
  }
  return [];
}

/**
 * Every candidate, then the best of them.
 *
 * "Best" is the largest file. Byte size is a proxy for pixel size, and a
 * coarse one, but it is right about the thing that matters here: a 16px
 * favicon and a 256px apple-touch-icon are two orders of magnitude apart, and
 * the small one looks like a smudge in a 32px circle.
 */
/* Domains logo.dev answers with somebody else's mark. Checked by eye — a wrong
   logo is worse than a monogram, because it is confidently wrong — and each
   one falls through to the company's own page. */
const LOGO_DEV_WRONG = new Set([
  "seven2.com", // serves SBSK's mark
]);

async function fromLogoDev(domain: string) {
  if (!logoDev || LOGO_DEV_WRONG.has(domain)) return null;
  try {
    const res = await fetch(
      `https://img.logo.dev/${domain}?token=${logoDev}&size=256&format=png&fallback=404`,
    );
    if (!res.ok) return null;
    return {
      ext: "png",
      bytes: new Uint8Array(await res.arrayBuffer()),
      from: "logo.dev",
    };
  } catch {
    return null;
  }
}

/* Hosts many organisations share: a group's page on Meetup, an organiser's
   on Eventbrite. What they serve is the platform's mark, and five groups all
   wearing Meetup's "m" say nothing about any of them — the monogram does. */
const SHARED_HOSTS = new Set(["meetup.com", "eventbrite.com"]);

/* Marks picked by eye from the organisation's own site (or, with no site,
   its own organiser page) and trimmed to the mark on a square, where every
   source above gave something worse: somebody else's mark, a wordmark too
   small to read at 40px, a mark cut off at the edge, or a favicon blown up
   into a smudge. A re-run keeps these files rather than fetching over them.
   Keyed by path under public/logos/. */
const HAND_PICKED = new Set([
  "anatek-labs.png", // its leaf mark; the fetched one was a smudge
  "daher-aircraft-kodiak.png", // Daher's D; the Kodiak wordmark was a sliver
  "free-rein-marketing.png", // the pegasus, sharp, on the dark it was drawn for
  "granite-aviation.png", // logo.dev served Squarespace's mark
  "hardtarget.png", // logo.dev served a screenshot of the site
  "helveticka.png", // its asterisk, not a type specimen
  "ithos-wellness.png", // logo.dev served WordPress's mark
  "quisenberry.png", // its Q pennant, not the background pattern
  "sprig-herbals.png", // the 250px icon rather than the 48px one
  "orgs/carte-coffee.png", // the cup from its horizontal lockup
  "orgs/cowles-ventures.png", // the V roundel without the wordmark
  "orgs/evergreen-bioscience-innovation-cluster.png", // no site; its Eventbrite mark
  "orgs/first-avenue-coffee.png", // the FA script, not the wordmark
  "orgs/health-sciences-and-services-authority-hssa.png", // the hexagons
  "orgs/inch360-cybersecurity-and-ai-conference.png", // INCH360's own mark
  "orgs/inch360.png", // its roundel; logo.dev served an event banner
  "orgs/interface-spokane.png", // the event's mark, not its organiser's
  "orgs/jupiters-eye-book-cafe.png", // the eye, not the wordmark
  "orgs/little-garden-cafe-waikiki.png", // the cup and tulips
  "orgs/one-world-cafe.png", // the whole roundel, uncropped
  "orgs/saa-talks.png", // the Spokane Angel Alliance's series, its roundel
  "orgs/spokane-angel-alliance.png", // its own roundel, from its own site
  "orgs/spokanetech-org.png", // its apple-touch-icon, not a blurred favicon
  "cascadia-custom-molding.png", // its diamond, from its own archived site
  "global-navigation-sciences.png", // its compass roundel; live site is walled
  "pacific-microdevices.png", // the arcs from its header logo
  "qualterra.png", // its leaf, from qualterraag.com
  "seven2.png", // the crossed flags from its header SVG, not a 48px .ico
  "electronic-transfer.png", // the globe from its wordmark; logo.dev served a card terminal
  "firegang.png", // the flame, its 192px site icon
  "mototrax.png", // the M shield from its header logo
  "s2media.png", // its roundel, the 192px site icon
  "torchlight.png", // the T drop, its 192px site icon
  "orgs/lakeside-companies.png", // its gold mark; logo.dev served Architerra's
  "orgs/spokane-rust.png", // Ferris, the icon its own site declares
  "places/carte-coffee.png", // the same cup as orgs/
  "places/evergreen-bioscience-innovation-cluster.png", // the same as orgs/
  /* Coffee shops and groups with no site, or none with a mark on it: from
     their own social profiles, or for the .NET group its sponsor's page. */
  "orgs/atticus-coffee-and-gifts.png",
  "orgs/cedar-coffee.png",
  "orgs/coffee-perk.png",
  "orgs/eastern-coffee-roasters.png", // its beans, from easternroasters.com
  "orgs/neills-coffee-and-ice-cream.png", // the script, without the tagline
  "orgs/north-town-coffeehouse.png",
  "orgs/spokane-net-users-group.png",
  "orgs/thomas-hammer-coffee-roasters-pullman.png",
  "places/atticus-coffee-and-gifts.png",
  "places/cedar-coffee.png",
  "places/coffee-perk.png",
  "places/eastern-coffee-roasters.png",
  "places/health-sciences-and-services-authority-of-spokane-county-hssa.png",
  "places/neill-s-coffee-and-ice-cream.png",
  "places/north-town-coffeehouse.png",
  "places/spokane-net-users-group.png",
  "places/thomas-hammer-coffee-roasters-pullman.png",
  "places/first-avenue-coffee.png",
  "places/jupiter-s-eye-book-cafe.png",
  "places/little-garden-cafe-waikiki.png",
  "places/one-world-cafe.png",
]);

/* Listings where nothing fetched is theirs, so they draw a monogram (or, for
   a place, its kind's icon). Keyed like HAND_PICKED, without the extension. */
const NO_LOGO = new Set([
  /* Ignite Northwest programmes with no mark of their own: Ignite's would
     make four rows look like one organisation. */
  "orgs/ignite-25-5-awards",
  "orgs/kick-start-seed-funds",
  "orgs/sparks-weekend",
  /* Somebody else's mark: logo.dev answers with another company's, and the
     coffee shop's site serves its site builder's stand-in. */
  "orgs/fuel-coworking",
  "places/fuel-coworking",
  "orgs/the-plaza-downtown",
  "places/the-plaza-downtown",
  "orgs/spokane-ux", // a screenshot of its header
]);

/** The hand-picked file for this path, if there is one. See HAND_PICKED. */
const handPicked = (path: string) =>
  HAND_PICKED.has(path) && existsSync(out + path) ? `/logos/${path}` : null;

async function grab(domain: string) {
  if (SHARED_HOSTS.has(domain)) return null;
  const dev = await fromLogoDev(domain);
  if (dev) return dev;

  const candidates: { url: string; own: boolean }[] = [
    ...(await declared(domain)).map((href) => ({ url: href, own: true })),
    {
      url: `https://www.google.com/s2/favicons?sz=256&domain=${domain}`,
      own: false,
    },
    { url: `https://icons.duckduckgo.com/ip3/${domain}.ico`, own: false },
  ];

  let best: { ext: string; bytes: Uint8Array; from: string } | null = null;
  for (const { url: from, own } of candidates.slice(0, 6)) {
    try {
      const res = await fetch(from, { redirect: "follow" });
      if (!res.ok) continue;
      const type = (res.headers.get("content-type") ?? "").split(";")[0].trim();
      const ext = EXT[type];
      if (!ext) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      /* The icon services answer a domain they have nothing for with a generic
         globe, which is worse than a monogram: it says "this company's mark is
         a globe". The placeholders are tiny, so size is the tell — and it is
         only a tell for them, since an icon a company declares on its own page
         is that company's mark however small. */
      if (!own && bytes.byteLength < 500) continue;
      if (!best || bytes.byteLength > best.bytes.byteLength)
        best = { ext, bytes, from };
    } catch {
      /* Try the next candidate. */
    }
  }

  /* A 16px .ico is all some domains publish. Blown up to a 32px marker it is a
     smudge that reads as "broken image" rather than as a logo, and the
     monogram is the better mark — so below the bar, there is no logo. */
  if (best && best.ext === "ico" && best.bytes.byteLength < 2500) return null;
  return best;
}

/* `--places` does only the Community tab's places, so adding a coffee shop
   does not mean re-fetching eighty company logos. */
const placesOnly = process.argv.includes("--places");

const manifest: Record<string, string> = {};
let found = 0;
for (const c of placesOnly ? [] : rows) {
  const hand = handPicked(`${c.id}.png`);
  if (hand) {
    manifest[c.id] = hand;
    await sql`update companies set logo_url = ${hand} where id = ${c.id}`;
    found++;
    continue;
  }
  const domain = domainOf(c.website);
  const got = await grab(domain);
  if (!got) {
    await sql`update companies set logo_url = null where id = ${c.id}`;
    console.log(`  ${c.name.padEnd(22)} none — monogram`);
    continue;
  }
  const file = `${c.id}.${got.ext}`;
  writeFileSync(out + file, got.bytes);
  manifest[c.id] = `/logos/${file}`;
  await sql`update companies set logo_url = ${`/logos/${file}`} where id = ${c.id}`;
  found++;
  console.log(
    `  ${c.name.padEnd(22)} ${file} (${got.bytes.byteLength} bytes, ${got.from})`,
  );
}

/* The app reads the manifest, not the column.
 *
 * `logo_url` is written above and is in the JSON export, but the Data API
 * caches its schema and a newly added column can take a while to appear in
 * what the browser is served — during which every marker would quietly fall
 * back to a monogram. The manifest is a static file compiled into the bundle,
 * so a logo shows up the moment it is committed, and the column stays right
 * for anyone reading the data. */
if (!placesOnly) {
  writeFileSync(
    new URL("../src/generated/logos.json", import.meta.url).pathname,
    JSON.stringify(manifest, null, 2) + "\n",
  );
  console.log(`${found} of ${rows.length} companies have a logo`);
}

/* The Community tab's organisations — coffee shops, coworking, investors,
   groups — from the reviewed list that ships with the app. Keyed by the
   organisation's id; one without a logo draws its initials. */
{
  const { organisations } = JSON.parse(
    readFileSync(
      new URL("../src/data/organisations.json", import.meta.url),
      "utf8",
    ),
  ) as {
    organisations: { id: string; name: string; website: string | null }[];
  };
  const orgOut = out + "orgs/";
  mkdirSync(orgOut, { recursive: true });
  const orgManifest: Record<string, string> = {};
  for (const o of organisations) {
    const hand = handPicked(`orgs/${o.id}.png`);
    if (hand) {
      orgManifest[o.id] = hand;
      continue;
    }
    if (!o.website || NO_LOGO.has(`orgs/${o.id}`)) continue;
    const got = await grab(domainOf(o.website));
    if (!got) continue;
    const file = `${o.id}.${got.ext}`;
    writeFileSync(orgOut + file, got.bytes);
    orgManifest[o.id] = `/logos/orgs/${file}`;
  }
  writeFileSync(
    new URL("../src/generated/org-logos.json", import.meta.url).pathname,
    JSON.stringify(orgManifest, null, 2) + "\n",
  );
  console.log(
    `${Object.keys(orgManifest).length} of ${organisations.filter((o) => o.website).length} organisations have a logo`,
  );
}

/* The Community tab's places, by the same route. Manifest only, no column:
   a place without a logo draws its kind's icon, which is a good mark for a
   coffee shop in a way a monogram is not for a company, so nothing reading
   the data needs to know which places have one. */
/* Every place, not only those with a website: a coffee shop with no site of
   its own can still have a hand-picked mark from its own social profile. */
const placeRows = (await sql`
  select id, name, website from places order by name
`) as { id: string; name: string; website: string | null }[];
const placeOut = out + "places/";
mkdirSync(placeOut, { recursive: true });
const placeManifest: Record<string, string> = {};
for (const p of placeRows) {
  const hand = handPicked(`places/${p.id}.png`);
  if (hand) {
    placeManifest[p.id] = hand;
    continue;
  }
  if (!p.website || NO_LOGO.has(`places/${p.id}`)) continue;
  const got = await grab(domainOf(p.website));
  if (!got) {
    console.log(`  ${p.name.padEnd(30)} none — kind icon`);
    continue;
  }
  const file = `${p.id}.${got.ext}`;
  writeFileSync(placeOut + file, got.bytes);
  placeManifest[p.id] = `/logos/places/${file}`;
  console.log(`  ${p.name.padEnd(30)} ${file} (${got.from})`);
}
writeFileSync(
  new URL("../src/generated/place-logos.json", import.meta.url).pathname,
  JSON.stringify(placeManifest, null, 2) + "\n",
);
console.log(
  `${Object.keys(placeManifest).length} of ${placeRows.length} places have a logo`,
);
