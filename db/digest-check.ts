/**
 * Checks for the weekly email that need no database or mail account.
 *
 *   bun run digest:check
 *
 * - The digest's pay format is the board's: api/_lib/digest.ts carries a copy
 *   of payRange because the functions cannot import the app's module graph,
 *   and a copy drifts unless something compares them.
 * - The week key is the Pacific Monday, across a DST change.
 * - A rendered email carries the unsubscribe link, the postal address and no
 *   empty sections.
 */
import assert from "node:assert/strict";
import { payRange as boardPay } from "../src/domain";
import {
  pacific,
  payRange,
  renderDigest,
  subjectOf,
  weekOf,
  type Digest,
} from "../api/_lib/digest";

const cases = [
  { payLow: 120000, payHigh: 150000, hourly: false },
  { payLow: 31.57, payHigh: 50.76, hourly: true },
  { payLow: 22, payHigh: 22, hourly: true },
  { payLow: null, payHigh: null, hourly: false },
];
for (const c of cases)
  assert.equal(payRange(c), boardPay(c as Parameters<typeof boardPay>[0]));

/* Monday 2026-10-12, 14:30 UTC is 7:30am PDT; 2026-11-09 15:30 UTC is 7:30am PST. */
assert.deepEqual(pacific(new Date("2026-10-12T14:30:00Z")), {
  date: "2026-10-12",
  hour: 7,
  weekday: "Mon",
});
assert.equal(pacific(new Date("2026-11-09T15:30:00Z")).hour, 7);
assert.equal(weekOf(new Date("2026-10-12T14:30:00Z")), "2026-10-12");
assert.equal(weekOf(new Date("2026-10-18T06:00:00Z")), "2026-10-12"); // Sat 11pm PDT
assert.equal(weekOf(new Date("2026-10-19T06:59:00Z")), "2026-10-12"); // Sun 11:59pm PDT

const digest: Digest = {
  week: "2026-10-12",
  from: "2026-10-05",
  to: "2026-10-12",
  jobs: [
    {
      title: "Senior Engineer <Platform>",
      company: "Example Co",
      companyId: "example-co",
      payLow: 120000,
      payHigh: 150000,
      hourly: false,
      workplace: "Hybrid",
      applyUrl: "https://example.com/apply",
    },
  ],
  news: [],
  companies: [],
};
const r = renderDigest(digest, {
  site: "https://spokanetechjobs.com",
  unsubscribeUrl: "https://spokanetechjobs.com/api/unsubscribe?token=abc",
  postalAddress: "123 Main St, Spokane, WA 99201",
});
assert.equal(r.subject, subjectOf(digest));
assert.match(r.subject, /^Spokane Tech Weekly — Oct 12: 1 new job$/);
assert.ok(r.html.includes("token=abc") && r.text.includes("token=abc"));
assert.ok(r.html.includes("123 Main St") && r.text.includes("123 Main St"));
assert.ok(r.html.includes("Senior Engineer &lt;Platform&gt;"), "escapes HTML");
assert.ok(!r.html.includes("Company news"), "omits empty sections");
assert.ok(r.html.includes("$120k–$150k"));

console.log("digest checks ok");
