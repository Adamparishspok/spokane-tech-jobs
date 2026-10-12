/**
 * The hand-review queue for profile claims.
 *
 *   bun run db:person-claims             list pending requests
 *   bun run db:person-claims <claim-id>  approve one
 *
 * Approving links the requester's account to the profile through
 * approve_person_claim() in schema.sql, which refuses an account that already
 * has a profile and a profile somebody else took in the meantime.
 */
import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is not set. Copy .env.example to .env.local.");
  process.exit(1);
}
const sql = neon(url);
const id = process.argv[2];

if (id) {
  const [row] = await sql`select approve_person_claim(${id}::uuid) as result`;
  console.log(row.result);
} else {
  const rows = await sql`
    select c.id, coalesce(p.name, c.name) as name, c.figure_id, c.email,
      u.email as account, c.note, c.created_at
    from person_claims c
    left join people p on p.id = c.person_id
    left join neon_auth."user" u on u.id::text = c.user_id
    where c.status = 'pending'
    order by c.created_at`;
  if (rows.length === 0) console.log("No pending profile claims.");
  for (const r of rows)
    console.log(
      `${r.id}  ${r.name}${r.figure_id ? ` (figure ${r.figure_id})` : ""}\n  contact ${r.email} · account ${r.account ?? "?"}\n  ${r.note || "(no note)"}\n`,
    );
}
