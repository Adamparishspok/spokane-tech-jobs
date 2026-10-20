// Markdown for Agents. Vercel serves static HTML before vercel.json rewrites
// run, so Accept negotiation happens here. The homepage is a client-rendered
// SPA, so it answers with llms.txt; pages without a twin fall through to HTML.
export const config = {
  matcher: [
    "/",
    "/:path(companies|employers|terms|privacy)",
    "/companies/:slug*",
  ],
};

export default async function middleware(request) {
  if (!request.headers.get("accept")?.includes("text/markdown"))
    return undefined;
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, "");
  if (path === "") url.pathname = "/llms.txt";
  else if (path.endsWith(".html"))
    url.pathname = path.replace(/\.html$/, ".md");
  else if (!path.slice(1).includes("/")) url.pathname = `${path}/index.md`;
  else return undefined;
  const res = await fetch(url);
  if (!res.ok) return undefined;
  return new Response(res.body, {
    headers: { "content-type": "text/markdown; charset=utf-8", vary: "Accept" },
  });
}
