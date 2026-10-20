/**
 * Shrinks the committed logos to what the map actually draws.
 *
 *   bun run db/optimize-logos.ts
 *
 * db:logos stores each mark as fetched, which is usually a 256px PNG, and the
 * map shows it in a 32 to 48px circle. Dozens are on screen at once, so the
 * first browse downloads megabytes of pixels nobody sees. This writes a 96px
 * WebP (2x the largest circle) beside every PNG or JPEG under public/logos/,
 * typically 2 to 4 KB against 40 KB, and points the three manifests the app
 * reads (src/generated/*.json) at the WebP.
 *
 * The originals stay where they are: they are the source the WebP is cut
 * from, `companies.logo_url` and the open-data export still name them, and
 * re-running db:logos rewrites the manifests to them, so run this again after
 * it. Local only: it needs `cwebp` (brew install webp) and macOS `sips`, and touches no
 * database and no network.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const SIZE = 96;
const root = new URL("../public/logos/", import.meta.url).pathname;

if (spawnSync("cwebp", ["-version"]).status !== 0) {
  console.error("cwebp is not installed. brew install webp");
  process.exit(1);
}

let before = 0;
let after = 0;
let made = 0;

const walk = (dir: string) => {
  for (const name of readdirSync(dir)) {
    const path = dir + name;
    if (statSync(path).isDirectory()) {
      walk(path + "/");
      continue;
    }
    if (!/\.(png|jpe?g)$/i.test(name)) continue;
    const webp = path.replace(/\.(png|jpe?g)$/i, ".webp");
    /* Shrink only: a source already under 96px is re-encoded at its own
       size rather than blown up. `-alpha_q 100` keeps the transparent edge
       of a round mark clean. */
    const width = Number(
      /pixelWidth: (\d+)/.exec(
        spawnSync("sips", ["-g", "pixelWidth", path]).stdout.toString(),
      )?.[1] ?? SIZE,
    );
    const run = spawnSync("cwebp", [
      "-quiet",
      "-q",
      "85",
      "-alpha_q",
      "100",
      ...(width > SIZE ? ["-resize", String(SIZE), "0"] : []),
      path,
      "-o",
      webp,
    ]);
    if (run.status !== 0) {
      console.log(`  fail  ${path.slice(root.length)}: ${String(run.stderr)}`);
      continue;
    }
    before += statSync(path).size;
    after += statSync(webp).size;
    made++;
  }
};
walk(root);

/* Point each manifest entry at its WebP when one now exists. */
const manifests = ["logos.json", "org-logos.json", "place-logos.json"];
for (const file of manifests) {
  const path = new URL(`../src/generated/${file}`, import.meta.url).pathname;
  const map = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
  for (const [id, url] of Object.entries(map)) {
    const webp = url.replace(/\.(png|jpe?g)$/i, ".webp");
    try {
      statSync(root + webp.replace(/^\/logos\//, ""));
      map[id] = webp;
    } catch {
      /* No WebP beside it (an SVG, say): keep the original. */
    }
  }
  writeFileSync(path, JSON.stringify(map, null, 2) + "\n");
}

const kb = (n: number) => `${Math.round(n / 1024)} KB`;
console.log(`${made} logos: ${kb(before)} as fetched, ${kb(after)} as WebP`);
