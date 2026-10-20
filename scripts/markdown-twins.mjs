// Post-build: write a Markdown twin next to every static HTML page in dist/
// (x/index.html -> x/index.md, x.html -> x.md) for `Accept: text/markdown`
// requests (rewrites in vercel.json). Converted from the page HTML itself, so
// the Markdown is the visible page and cannot drift from it.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import TurndownService from "turndown";

const dist = new URL("../dist", import.meta.url).pathname;
const td = new TurndownService({ headingStyle: "atx", bulletListMarker: "-" });
td.remove(["script", "style", "noscript", "svg", "button", "form", "iframe"]);

let n = 0;
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (!["assets", "fonts", "logos", "data"].includes(e.name)) walk(p);
      continue;
    }
    // The SPA shell (dist/index.html) has no content; "/" is served llms.txt.
    if (
      !e.name.endsWith(".html") ||
      p === join(dist, "index.html") ||
      e.name === "404.html"
    )
      continue;
    const html = readFileSync(p, "utf8");
    const title = (html.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "")
      .replace(/\s+/g, " ")
      .trim();
    const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/)?.[1] ?? "";
    const md = td.turndown(body).replace(/\n{3,}/g, "\n\n");
    writeFileSync(p.replace(/\.html$/, ".md"), `# ${title}\n\n${md}\n`);
    n++;
  }
};
walk(dist);
console.log(`markdown-twins: ${n} pages`);
