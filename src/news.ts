/**
 * Recent news about directory companies — the News tab, and the "In the news"
 * section of a company's page.
 *
 * Editorial, like the rest of `ecosystem.ts`: researched, sourced, reviewed in
 * a diff and shipped with the app. Only positive and neutral business news is
 * recorded (funding, launches, hires, expansions, awards), each item linking
 * to the article it summarises.
 *
 * "The past year" is measured from today when the page runs, not from when
 * the file was written, so an item ages off the tab on its own rather than
 * waiting for somebody to prune the file.
 */

import news from "./data/news.json";
import { daysSince } from "./domain";

export type NewsKind =
  | "Funding"
  | "Launch"
  | "Hire"
  | "Expansion"
  | "Award"
  | "Partnership"
  | "Acquisition"
  | "Grant"
  | "Other";

export type NewsItem = {
  id: string;
  /** The directory company the article is about. */
  company: string;
  /** The article's date, YYYY-MM-DD. */
  date: string;
  headline: string;
  summary: string;
  kind: NewsKind;
  /** The publisher, as a person would name it. */
  source: string;
  url: string;
};

/** A company's news, newest first — one row on the News tab. */
export type NewsStory = {
  companyId: string;
  items: NewsItem[];
};

const YEAR = 365;

/** Within the past year, counted from today. */
const recent = (n: NewsItem) => daysSince(`${n.date}T12:00:00`) <= YEAR;

const ITEMS = (news.items as NewsItem[])
  .slice()
  .sort((a, b) => b.date.localeCompare(a.date));

/** Every company's past-year news, ordered by its most recent item. */
export function newsStories(): NewsStory[] {
  const by = new Map<string, NewsItem[]>();
  for (const n of ITEMS.filter(recent)) {
    const list = by.get(n.company) ?? [];
    list.push(n);
    by.set(n.company, list);
  }
  /* The items are already newest first, so a Map's insertion order is the
     order of each company's latest story. */
  return [...by].map(([companyId, items]) => ({ companyId, items }));
}

/** One company's past-year news, newest first. */
export const newsFor = (companyId: string) =>
  ITEMS.filter((n) => n.company === companyId && recent(n));

/** "Mar 12, 2026": an article's date as a reader scans it. */
export const newsDate = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
