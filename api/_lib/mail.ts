/**
 * Resend, over plain fetch. Two calls are all the weekly email needs — one
 * message and a batch of up to a hundred — and an SDK for two POSTs is a
 * dependency to keep current for nothing.
 */

const API = "https://api.resend.com";

export type Message = {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
};

/** Read an env var the feature cannot run without, and say which one. */
export function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} is not set`);
  return v;
}

export const siteUrl = () =>
  (process.env.SITE_URL || "https://spokanetechjobs.com").replace(/\/$/, "");

const from = () =>
  process.env.MAIL_FROM || "Spokane Tech Weekly <weekly@spokanetechjobs.com>";

async function post(path: string, body: unknown) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${need("RESEND_API_KEY")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok)
    throw new Error(`Resend ${path} ${res.status}: ${await res.text()}`);
  return res.json();
}

const shape = (m: Message) => ({
  from: from(),
  to: [m.to],
  subject: m.subject,
  html: m.html,
  text: m.text,
  headers: m.headers,
});

export const sendOne = (m: Message) => post("/emails", shape(m));

/** Resend takes at most a hundred messages per batch call. */
export async function sendBatch(messages: Message[]) {
  for (let i = 0; i < messages.length; i += 100)
    await post("/emails/batch", messages.slice(i, i + 100).map(shape));
}
