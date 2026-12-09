# Security

## Reporting a problem

Please report security problems privately, not in a public issue.

- Preferred: use GitHub's
  [private vulnerability report](https://github.com/Adamparishspok/spokane-tech-jobs/security/advisories/new)
  for this repository.
- Or write to hello@spokanetechjobs.com.

Say what you found, how to reproduce it, and what it exposes. You should hear
back within a few days. Please give a fix time to ship before you publish
details.

## What is in scope

- The site at https://spokanetechjobs.com and the code in this repository.
- The database rules in `db/schema.sql`: anything that lets a reader write a
  row they do not own, read a row meant to be private (subscriber emails,
  claims, the admin queue), or approve their own claim.
- The email functions in `api/`.

## What is public on purpose

These are not secrets, so finding them in the built site is expected:

- `VITE_NEON_DATABASE_URL`. The Data API is open to anonymous readers and is
  protected by row-level security and Neon Auth.
- `VITE_MAPBOX_TOKEN`. A public (`pk.`) Mapbox token, which every Mapbox site
  ships to the browser.
- The tag manager ID in `index.html`.

A way around the row-level security policies is in scope. The URL itself is not.

## Supported versions

Only the current `main` branch, which is what the live site runs.
