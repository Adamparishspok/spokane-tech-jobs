/**
 * Draws this week's Monday email from the live database without sending it.
 *
 *   bun run digest:preview
 *
 * Writes shots/out/digest.html and shots/out/digest.txt (shots/out is
 * gitignored). The unsubscribe link is a placeholder and the postal address
 * falls back to a marked one when MAIL_POSTAL_ADDRESS is unset — the cron
 * refuses to send in that case, but a preview should still show the footer.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { neon } from "@neondatabase/serverless";
import { loadDigest, renderDigest } from "../api/_lib/digest";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local.");
  process.exit(1);
}

const site = (process.env.SITE_URL || "https://spokanetechjobs.com").replace(
  /\/$/,
  "",
);
const digest = await loadDigest(neon(url));
const { subject, html, text } = renderDigest(digest, {
  site,
  unsubscribeUrl: `${site}/api/unsubscribe?token=PREVIEW`,
  postalAddress:
    process.env.MAIL_POSTAL_ADDRESS || "[MAIL_POSTAL_ADDRESS not set]",
});

const out = new URL("../shots/out/", import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL("digest.html", out), html);
writeFileSync(new URL("digest.txt", out), `Subject: ${subject}\n\n${text}`);
console.log(subject);
console.log(
  `  ${digest.jobs.length} jobs, ${digest.news.length} stories, ${digest.companies.length} companies, ${digest.from} → ${digest.to}`,
);
console.log(`  → ${new URL("digest.html", out).pathname}`);
