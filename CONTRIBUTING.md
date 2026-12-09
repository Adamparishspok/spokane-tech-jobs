# Contributing

Thanks for helping. Spokane Tech Jobs is a directory of the tech scene in
Spokane, Eastern Washington and North Idaho, and the most useful contribution
is a correction or an addition with a public source behind it. Code changes are
welcome too.

Everyone taking part is expected to follow the [code of conduct](CODE_OF_CONDUCT.md).

## Fixing or adding directory data

No code needed. Either:

- open an issue with the "Add a company" or "Correct a listing" template, or
- open a pull request that edits the JSON directly.

Where the data lives:

| What                             | Where                                                   |
| -------------------------------- | ------------------------------------------------------- |
| Companies                        | `db/research/*.json` (new rows go in `user-added.json`) |
| Open roles                       | `db/research/real-jobs.json`                            |
| People, history, community, news | `src/data/*.json`                                       |

The rules every row follows:

1. **Sourced, or null.** Every row carries a `sources` array of public URLs.
   A fact nobody has published stays `null`. Do not estimate headcount,
   founding year or funding, and do not copy them from data aggregators.
2. **In the region.** Spokane, Washington east of the Cascades, and North
   Idaho. Startups in any sector count, and so do tech-focused service firms.
3. **Closed is history, not deleted.** A company that shut down or was acquired
   moves to `src/data/history.json` with what the sources show.
4. **Friendly.** This is a positive directory. Listings about people show only
   sourced, professional facts. Please do not add negative personal news, and
   do not cite it as a source.
5. **Roles come from the employer.** A job is read off the employer's own
   board, with the pay range as posted, and links back to it.

You do not need to regenerate `public/`. A maintainer runs `bun run db:export`
after merging, since it needs the database.

If a listing is about you or your company and you want it changed or removed,
open an issue or write to hello@spokanetechjobs.com. You do not need a source
to ask for your own listing to come down.

## Changing the code

You need [Bun](https://bun.sh).

```
bun install
bun run dev          # http://localhost:5184
```

A clone with no `.env.local` still runs and renders every screen, with an empty
directory. To work against data, create a free [Neon](https://neon.com)
project, copy `.env.example` to `.env.local`, fill it in, then:

```
bun run db:push      # apply db/schema.sql
bun run db:seed      # an invented demo directory
```

Before opening a pull request:

```
bun run typecheck
bun run lint
bun run test         # unit tests
bun run test:e2e     # Playwright, against a fixed fixture directory
```

If a change is meant to alter how a screen looks, re-record the screenshots
with `bun run test:e2e:update` and include them in the pull request.

A few things to know:

- Commits straight to `main` are blocked by a pre-commit hook. Work on a branch.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org)
  (`fix:`, `feat:`, `data:`, `chore:`).
- `db/schema.sql` carries the access rules. Read "The database is the design"
  in the README before changing a policy or a grant.
- Keep pull requests small and about one thing.

## Licensing of contributions

By contributing you agree that your code is released under the MIT licence
(`LICENSE`) and your data under CC BY 4.0 (`LICENSE-DATA`). Only submit data
you have the right to share, from sources anyone can read.

## Security

Please do not report security problems in a public issue. See
[SECURITY.md](SECURITY.md).
