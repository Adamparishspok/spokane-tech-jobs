/**
 * The house rule is no em dashes in anything a reader sees, and some sourced
 * postings carry them ("Lead Software Engineer — R&D Productivity Tools").
 * The research files stay exactly as sourced, so the punctuation is changed
 * here, on the way out: in the app, the static pages, the open data and the
 * email. The words are untouched.
 *
 * It lives in the functions' `_lib` because the functions cannot import the
 * app's module graph at runtime; the app and the db scripts import it from
 * here instead. No dependencies, so it is safe on both sides.
 *
 * Titles read best with a colon ("Software Development Lead: Marketplace");
 * prose passes ", " so a clause break stays a clause break. A dash between
 * two figures is a range and becomes an en dash.
 */
export function dashless(text: string, sep = ": "): string {
  return text
    .replace(/(\d)\s*—\s*(?=[$\d])/g, "$1–")
    .replace(/\s*—\s*/g, sep)
    .replace(/[:,] ([.,;:])/g, "$1")
    .trim();
}
