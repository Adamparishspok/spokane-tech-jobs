-- Spokane Tech Jobs — schema.
--
-- Applied with `bun run db:push`. Written to be re-runnable: every statement is
-- idempotent, so pushing twice is a no-op rather than an error.
--
-- The app is a client-only SPA talking to the Neon Data API (PostgREST) with
-- the signed-in user's JWT, which means **every access rule in this product is
-- an RLS policy in this file**. There is no server layer to put a forgotten
-- check in. Read it that way: if a policy is not here, the rule does not exist.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- enums
-- Real enums rather than text + check: PostgREST exposes them as a closed set,
-- so a bad value fails at the edge instead of arriving as a row nobody's
-- filter will ever match.

do $$ begin
  create type workplace as enum ('On-site', 'Hybrid', 'Remote-first');
exception when duplicate_object then null; end $$;

do $$ begin
  create type funding_stage as enum (
    'Bootstrapped', 'Seed', 'Series A', 'Series B', 'Employee-owned', 'Private'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type employment as enum (
    'Full-time', 'Contract', 'Internship', 'Apprentice'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type seniority as enum ('Junior', 'Mid', 'Senior', 'Staff', 'Lead');
exception when duplicate_object then null; end $$;

do $$ begin
  create type discipline as enum (
    'Engineering', 'Design', 'Data', 'Product', 'Operations', 'Sales', 'Support'
  );
exception when duplicate_object then null; end $$;

-- Anything a member of the public can submit lands here first. A directory
-- that publishes on submit is a spam directory by the second week.
do $$ begin
  create type review_status as enum ('pending', 'published', 'rejected');
exception when duplicate_object then null; end $$;

-- ------------------------------------------------------------ reference
-- Districts are the map's labels and the filter's values at once — one table,
-- because two lists of the same places would drift.

create table if not exists districts (
  id        text primary key,
  name      text not null,
  lng       double precision not null,
  lat       double precision not null,
  min_zoom  real not null default 12.4,
  sort      int  not null default 0
);

-- The city and state an address in this district is written with. Inside
-- Spokane that is Spokane; beyond it the district is the town.
alter table districts add column if not exists city  text not null default 'Spokane';
alter table districts add column if not exists state text not null default 'WA';
alter table districts add column if not exists area  text not null default 'Spokane area';

create table if not exists industries (
  id    text primary key,
  name  text not null,
  sort  int  not null default 0
);

-- ------------------------------------------------------------ companies

create table if not exists companies (
  id            text primary key,
  name          text not null,
  tagline       text not null,
  about         text not null default '',
  -- The monogram tile's hue. Stored rather than derived so a company that
  -- later uploads a real logo does not change colour on the way past.
  hue           int  not null default 200 check (hue between 0 and 359),
  industry_id   text not null references industries(id),
  -- Null where the fact is not public. A real directory is built from
  -- sourced rows, and a sourced row is routinely missing a headcount, a
  -- founding year or a funding stage — inventing a plausible number to
  -- satisfy a NOT NULL is how a directory stops being trustworthy.
  headcount     int  check (headcount > 0),
  founded       int  check (founded between 1850 and 2100),
  stage         funding_stage,
  -- Also null where unsourced: whether a company is on-site, hybrid or remote
  -- is rarely stated anywhere citable, and guessing it misdescribes the job
  -- somebody is deciding whether to apply for.
  workplace     workplace,
  district_id   text not null references districts(id),
  address       text not null default '',
  zip           text not null default '',
  lng           double precision not null,
  lat           double precision not null,
  website       text,
  email         text,
  phone         text,
  -- A path under /logos, written by db/fetch-logos.ts and served from this
  -- app rather than hot-linked: a marker that depends on a third party is a
  -- marker that disappears when the third party rate-limits us, and every
  -- reader's browser would be announcing to that third party which companies
  -- they are looking at.
  logo_url      text,
  -- Whoever proved they work here. Null is the honest default: most listings
  -- in a local directory are added by somebody else.
  claimed_by    text,
  claimed_at    timestamptz,
  status        review_status not null default 'pending',
  submitted_by  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists companies_status_idx on companies (status);
create index if not exists companies_district_idx on companies (district_id);
create index if not exists companies_claimed_idx on companies (claimed_by);

-- ----------------------------------------------------------------- jobs

create table if not exists jobs (
  id               uuid primary key default gen_random_uuid(),
  company_id       text not null references companies(id) on delete cascade,
  title            text not null,
  discipline       discipline not null,
  level            seniority not null,
  employment       employment not null default 'Full-time',
  workplace        workplace not null,
  -- Both or neither. The posting form still requires a range — a board that
  -- makes it optional is a board where nobody fills it in — but a role read
  -- off an employer's own page that names no pay is listed as "not posted"
  -- rather than left off or given a guessed range.
  pay_low          int check (pay_low > 0),
  pay_high         int check (pay_high > 0),
  hourly           boolean not null default false,
  summary          text not null default '',
  responsibilities text[] not null default '{}',
  requirements     text[] not null default '{}',
  apply_url        text,
  status           review_status not null default 'pending',
  posted_by        text,
  posted_at        timestamptz not null default now(),
  -- Listings expire. The alternative is a job board whose top result closed
  -- eighteen months ago, which is how local boards die. Ninety days, and the
  -- poster refreshes it for another ninety — see jobs_guard below.
  expires_at       timestamptz not null default now() + interval '90 days',
  constraint jobs_pay_range check (pay_high >= pay_low)
);

alter table jobs alter column expires_at set default now() + interval '90 days';

create index if not exists jobs_company_idx on jobs (company_id);
create index if not exists jobs_live_idx on jobs (status, expires_at);

-- --------------------------------------------------------------- people
--
-- A person here is not necessarily a user. The directory was seeded with
-- people who have never signed in, and a real signup claims a row by id. That
-- is why `user_id` is nullable and separate from the primary key: making the
-- user id the key would have meant either inventing fake auth rows for the
-- seed or throwing the seed away.

create table if not exists people (
  id          text primary key,
  user_id     text unique,
  name        text not null,
  hue         int  not null default 200 check (hue between 0 and 359),
  role        text not null default '',
  company_id  text references companies(id) on delete set null,
  district_id text references districts(id),
  open_to     boolean not null default false,
  skills      text[] not null default '{}',
  bio         text not null default '',
  years       int not null default 0 check (years >= 0),
  -- Listed in the People tab at all. Someone can hold an account without
  -- appearing in a public directory of who works where.
  listed      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists people_company_idx on people (company_id);
create index if not exists people_open_idx on people (open_to) where listed;

-- ----------------------------------------------------------- saved jobs

create table if not exists saved_jobs (
  user_id   text not null,
  job_id    uuid not null references jobs(id) on delete cascade,
  saved_at  timestamptz not null default now(),
  primary key (user_id, job_id)
);

-- The three facts above were NOT NULL in the first cut of this schema, when
-- the only rows were the prototype's invented ones and every field could be
-- filled in. Dropping the constraint is what lets a sourced company land with
-- the gaps its sources actually have.
alter table companies alter column headcount drop not null;
alter table companies alter column founded   drop not null;
alter table companies alter column stage     drop not null;
alter table companies alter column workplace drop not null;
alter table companies add column if not exists logo_url text;

-- ---------------------------------------------------------- community
-- Where the people in the directory meet: coffee shops people work from and
-- meet in, coworking spaces, the organisations that fund and convene, and the
-- meetups that recur. A place is not an employer, so it is not a company row
-- — it would turn up in the hiring counts and the industry filter as one.

do $$ begin
  create type place_kind as enum ('coffee', 'coworking', 'organization', 'meetup');
exception when duplicate_object then null; end $$;

create table if not exists places (
  id          text primary key,
  name        text not null,
  kind        place_kind not null,
  -- The sourced sentence on why a tech person would go. Not marketing copy.
  why         text not null default '',
  -- Meetups only: when it meets, and where, in words.
  schedule    text,
  venue       text,
  website     text,
  address     text not null default '',
  zip         text not null default '',
  district_id text not null references districts(id),
  lng         double precision not null,
  lat         double precision not null,
  sources     text[] not null default '{}',
  status      review_status not null default 'published',
  created_at  timestamptz not null default now()
);

-- Who is at a place: who runs it, organises it, works from it. A link to a
-- people row and never a name typed in here, so anyone shown on a place is,
-- by construction, somebody in the People list — and delisting yourself takes
-- you off every place at once.
create table if not exists place_people (
  place_id   text not null references places(id) on delete cascade,
  person_id  text not null references people(id) on delete cascade,
  role       text not null default '',
  primary key (place_id, person_id)
);

alter table places       enable row level security;
alter table place_people enable row level security;

drop policy if exists places_read on places;
create policy places_read on places
  for select to anonymous, authenticated
  using (status = 'published');

-- Only links to people who are listed. A person who delists stays linked in
-- the table, harmlessly, and disappears from every place.
drop policy if exists place_people_read on place_people;
create policy place_people_read on place_people
  for select to anonymous, authenticated
  using (exists (
    select 1 from people p where p.id = place_people.person_id and p.listed
  ));

grant select on places, place_people to anonymous, authenticated;

-- ------------------------------------------------------- person emails
-- How a profile somebody else listed gets back to the person it describes.
-- The address lives here rather than on `people` because RLS is per row, not
-- per column, and `people` is public: this table has RLS on, no policies and
-- no grants, so nothing outside claim_person() can read it.

create table if not exists person_emails (
  person_id  text primary key references people(id) on delete cascade,
  email      text not null
);
alter table person_emails enable row level security;
-- Neon's default privileges grant new tables to the API roles. Not this one.
revoke all on person_emails from anonymous, authenticated;

-- Taking over a profile. The proof is the sign-in: Neon Auth has verified the
-- account's address, and it matches the one on file for this profile. Nobody
-- reviews it and nothing is guessed — no match, no profile.
create or replace function claim_person(target text) returns text
language plpgsql security definer set search_path = public as $$
declare
  me     text := auth.user_id();
  mine   text;
  wanted text;
  ok     boolean;
begin
  if me is null then return 'signed-out'; end if;
  select lower(u.email), u."emailVerified" into mine, ok
    from neon_auth."user" u where u.id::text = me;
  if not coalesce(ok, false) then return 'unverified'; end if;
  if exists (select 1 from people where user_id = me) then return 'has-profile'; end if;
  select lower(email) into wanted from person_emails where person_id = target;
  if wanted is null or wanted <> mine then return 'no-match'; end if;
  update people set user_id = me where id = target and user_id is null;
  if not found then return 'taken'; end if;
  return 'claimed';
end;
$$;

revoke all on function claim_person(text) from public;
grant execute on function claim_person(text) to authenticated;

-- When there is no address on file, or the person signed up with a different
-- one, the email match has nothing to go on. Then claiming a profile works the
-- way claiming a company does: a request somebody checks by hand, approved
-- with approve_person_claim() from a server connection. Nothing here lets the
-- requester write `people.user_id` themselves.
create table if not exists person_claims (
  id         uuid primary key default gen_random_uuid(),
  person_id  text not null references people(id) on delete cascade,
  user_id    text not null,
  email      text not null,
  note       text not null default '',
  status     review_status not null default 'pending',
  created_at timestamptz not null default now(),
  unique (person_id, user_id)
);
alter table person_claims enable row level security;

drop policy if exists person_claims_read_own on person_claims;
create policy person_claims_read_own on person_claims
  for select to authenticated
  using (user_id = auth.user_id());

-- Only for a profile nobody holds yet. A request for a claimed profile would
-- sit in the queue with nothing an approval could do.
drop policy if exists person_claims_insert_own on person_claims;
create policy person_claims_insert_own on person_claims
  for insert to authenticated
  with check (
    user_id = auth.user_id()
    and status = 'pending'
    and exists (
      select 1 from people p
      where p.id = person_claims.person_id and p.user_id is null
    )
  );

grant select, insert on person_claims to authenticated;

-- Approval, for whoever reviews the queue: approve_person_claim(), defined
-- with the figure links below.

-- ------------------------------------------------------ figure links
-- The community figures on the People tab are editorial (src/data), not rows,
-- so a figure who signs up used to get a second, separate entry under the same
-- name. `figure_id` says "this account is that figure": the People tab then
-- shows the one entry, and the figure page carries the profile's own words.
--
-- Nobody sets it on themselves. A figure has no address on file to match, so
-- linking one is always a request somebody checks by hand (person_claims with
-- figure_id below), and people_guard keeps the column out of the client's
-- reach on insert and update alike.

alter table people add column if not exists figure_id text unique;

create or replace function people_guard() returns trigger as $$
begin
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.figure_id := null;
    else
      new.figure_id := old.figure_id;
    end if;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists people_guard on people;
create trigger people_guard before insert or update on people
  for each row execute function people_guard();

-- A claim is for a listed profile or for a figure, never both.
alter table person_claims alter column person_id drop not null;
alter table person_claims add column if not exists figure_id text;
-- The name the figure goes by, so an approval can make the profile row when
-- the account has none yet. The figure itself lives in the app, not here.
alter table person_claims add column if not exists name text not null default '';
alter table person_claims drop constraint if exists person_claims_target;
alter table person_claims add constraint person_claims_target
  check ((person_id is null) <> (figure_id is null));
create unique index if not exists person_claims_figure_user
  on person_claims (figure_id, user_id) where figure_id is not null;

drop policy if exists person_claims_insert_own on person_claims;
create policy person_claims_insert_own on person_claims
  for insert to authenticated
  with check (
    user_id = auth.user_id()
    and status = 'pending'
    and (
      (person_id is not null and exists (
        select 1 from people p
        where p.id = person_claims.person_id and p.user_id is null
      ))
      or
      (figure_id is not null and not exists (
        select 1 from people p where p.figure_id = person_claims.figure_id
      ))
    )
  );

-- Approval, for a profile or a figure. A figure claim links the account's
-- profile to the figure, making the profile first from the claimed name if
-- the account has none.
create or replace function approve_person_claim(claim uuid) returns text
language plpgsql as $$
declare
  c person_claims%rowtype;
begin
  select * into c from person_claims where id = claim and status = 'pending';
  if not found then return 'no-pending-claim'; end if;

  if c.figure_id is not null then
    if exists (select 1 from people where figure_id = c.figure_id) then
      return 'taken';
    end if;
    update people set figure_id = c.figure_id where user_id = c.user_id;
    if not found then
      insert into people (id, user_id, name, figure_id)
        values ('u-' || c.user_id, c.user_id, c.name, c.figure_id);
    end if;
  else
    if exists (select 1 from people where user_id = c.user_id) then
      return 'has-profile';
    end if;
    update people set user_id = c.user_id
      where id = c.person_id and user_id is null;
    if not found then return 'taken'; end if;
  end if;

  update person_claims set status = 'published' where id = claim;
  return 'claimed';
end;
$$;

revoke all on function approve_person_claim(uuid) from public;

-- ------------------------------------------------------ suggestions
-- The tabs that are researched rather than submitted (News, Community,
-- History) still take tips: a story or a feed we should be reading, a place,
-- a group, an exit. A tip is a row somebody reads, never a publish, so it
-- needs nothing but an insert of your own.

create table if not exists suggestions (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('news', 'feed', 'community', 'history', 'other')),
  title      text not null default '',
  url        text not null default '',
  note       text not null default '',
  user_id    text not null,
  status     review_status not null default 'pending',
  created_at timestamptz not null default now()
);
alter table suggestions enable row level security;

drop policy if exists suggestions_insert_own on suggestions;
create policy suggestions_insert_own on suggestions
  for insert to authenticated
  with check (user_id = auth.user_id() and status = 'pending');

drop policy if exists suggestions_read_own on suggestions;
create policy suggestions_read_own on suggestions
  for select to authenticated
  using (user_id = auth.user_id());

grant select, insert on suggestions to authenticated;

-- ------------------------------------------------------------ admins
-- Who reviews the queues from inside the app. The table has RLS on, no
-- policies and no grants: it is read only by the security-definer functions
-- below, and rows are added by hand from a server connection.

create table if not exists admins (
  user_id  text primary key
);
alter table admins enable row level security;
revoke all on admins from anonymous, authenticated;

create or replace function am_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where user_id = auth.user_id());
$$;
revoke all on function am_admin() from public;
grant execute on function am_admin() to authenticated;

-- Everything waiting on a person, as one JSON document: profile and figure
-- claims, company claims and tips. Null for anybody who is not an admin.
create or replace function admin_queue() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if not am_admin() then return null; end if;
  return json_build_object(
    'person_claims', coalesce((
      select json_agg(json_build_object(
        'id', c.id, 'person_id', c.person_id, 'figure_id', c.figure_id,
        'name', coalesce(p.name, c.name), 'email', c.email,
        'account', u.email, 'account_name', u.name,
        'has_profile', exists (select 1 from people x where x.user_id = c.user_id),
        'note', c.note, 'created_at', c.created_at
      ) order by c.created_at)
      from person_claims c
      left join people p on p.id = c.person_id
      left join neon_auth."user" u on u.id::text = c.user_id
      where c.status = 'pending'), '[]'),
    'company_claims', coalesce((
      select json_agg(json_build_object(
        'id', c.id, 'company_id', c.company_id, 'name', co.name,
        'email', c.work_email, 'account', u.email,
        'note', c.note, 'created_at', c.created_at
      ) order by c.created_at)
      from claims c
      join companies co on co.id = c.company_id
      left join neon_auth."user" u on u.id::text = c.user_id
      where c.status = 'pending'), '[]'),
    'suggestions', coalesce((
      select json_agg(json_build_object(
        'id', s.id, 'kind', s.kind, 'title', s.title, 'url', s.url,
        'note', s.note, 'account', u.email, 'created_at', s.created_at
      ) order by s.created_at)
      from suggestions s
      left join neon_auth."user" u on u.id::text = s.user_id
      where s.status = 'pending'), '[]')
  );
end;
$$;
revoke all on function admin_queue() from public;
grant execute on function admin_queue() to authenticated;

-- Approve or reject one item from the queue. Approving a profile claim goes
-- through approve_person_claim(), so the same refusals apply in the app as
-- from the command line; approving a company claim hands the listing over.
create or replace function admin_decide(item_kind text, item uuid, approve boolean)
returns text
language plpgsql security definer set search_path = public as $$
declare
  c claims%rowtype;
begin
  if not am_admin() then return 'not-admin'; end if;

  if item_kind = 'person_claim' then
    if approve then return approve_person_claim(item); end if;
    update person_claims set status = 'rejected' where id = item and status = 'pending';
  elsif item_kind = 'company_claim' then
    if approve then
      select * into c from claims where id = item and status = 'pending';
      if not found then return 'no-pending-claim'; end if;
      update companies set claimed_by = c.user_id, claimed_at = now()
        where id = c.company_id and claimed_by is null;
      if not found then return 'taken'; end if;
      update claims set status = 'published' where id = item;
      return 'claimed';
    end if;
    update claims set status = 'rejected' where id = item and status = 'pending';
  elsif item_kind = 'suggestion' then
    update suggestions
      set status = case when approve then 'published' else 'rejected' end::review_status
      where id = item and status = 'pending';
  else
    return 'unknown-kind';
  end if;

  if not found then return 'no-pending-item'; end if;
  return case when approve then 'done' else 'rejected' end;
end;
$$;
revoke all on function admin_decide(text, uuid, boolean) from public;
grant execute on function admin_decide(text, uuid, boolean) to authenticated;

-- Hourly ranges in Washington are posted to the cent ("$31.57 - $50.76"), and
-- a board that rounds them is quoting a number the employer never published.
-- The views read j.*, so they are dropped here and recreated below — Postgres
-- will not change a column's type underneath a view. Re-running is a no-op
-- type change.
drop view if exists company_open_roles;
drop view if exists live_jobs;
alter table jobs alter column pay_low  type numeric(10,2);
alter table jobs alter column pay_high type numeric(10,2);

-- Pay became optional for sourced listings whose employer posted none; see the
-- jobs table. Both columns are null together or set together.
alter table jobs alter column pay_low  drop not null;
alter table jobs alter column pay_high drop not null;
alter table jobs drop constraint if exists jobs_pay_both;
alter table jobs add constraint jobs_pay_both
  check ((pay_low is null) = (pay_high is null));

-- ------------------------------------------------------------ claims
-- Claiming a listing is a request, not an action. Approving it is the one
-- thing in this product that cannot be self-serve: the whole point is that
-- somebody checks the person works there.

create table if not exists claims (
  id          uuid primary key default gen_random_uuid(),
  company_id  text not null references companies(id) on delete cascade,
  user_id     text not null,
  work_email  text not null,
  note        text not null default '',
  status      review_status not null default 'pending',
  created_at  timestamptz not null default now(),
  unique (company_id, user_id)
);

-- ------------------------------------------------------- weekly email
-- Who asked for the Monday email. Nothing here needs an account: an address
-- and the token in its links are the whole relationship. Like person_emails,
-- RLS is on with no policies and no grants — the /api functions reach it with
-- DATABASE_URL, and the browser never can, so the list cannot be read off the
-- Data API.
--
-- Double opt-in: a row starts `pending` and becomes `confirmed` only from the
-- link mailed to the address, so nobody can sign up somebody else. An
-- unsubscribe keeps the row, marked, rather than deleting it — a resubscribe
-- then starts again at pending instead of silently resuming.

do $$ begin
  create type subscriber_status as enum ('pending', 'confirmed', 'unsubscribed');
exception when duplicate_object then null; end $$;

create table if not exists subscribers (
  id                uuid primary key default gen_random_uuid(),
  email             text not null unique check (email = lower(email)),
  -- Random, 32 bytes, base64url. The only credential in the confirm and
  -- unsubscribe links; rotated on every new sign-up.
  token             text not null unique,
  status            subscriber_status not null default 'pending',
  created_at        timestamptz not null default now(),
  -- When the last confirmation email went out, so a form submitted ten times
  -- does not mail somebody ten times.
  confirm_sent_at   timestamptz,
  confirmed_at      timestamptz,
  unsubscribed_at   timestamptz
);
alter table subscribers enable row level security;
revoke all on subscribers from anonymous, authenticated;

-- One row per Monday that went out. The cron runs twice on a Monday (UTC
-- does not keep Pacific time across DST) and Vercel may retry, so the week
-- is the key that stops a second send.
create table if not exists digest_sends (
  week        date primary key,
  sent_at     timestamptz not null default now(),
  recipients  int not null default 0
);
alter table digest_sends enable row level security;
revoke all on digest_sends from anonymous, authenticated;

-- --------------------------------------------------------------- views
--
-- `live_*` is what the public reads. Expiry is a fact about time, not a column
-- somebody remembers to update, so it is applied here rather than in every
-- query the client makes — and therefore cannot be forgotten in one of them.

create or replace view live_jobs as
  select j.*
  from jobs j
  join companies c on c.id = j.company_id
  where j.status = 'published'
    and j.expires_at > now()
    and c.status = 'published';

create or replace view company_open_roles as
  select c.id as company_id, count(j.id)::int as open_roles
  from companies c
  left join live_jobs j on j.company_id = c.id
  where c.status = 'published'
  group by c.id;

-- ------------------------------------------------------- updated_at

create or replace function touch_updated_at() returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists companies_touch on companies;
create trigger companies_touch before update on companies
  for each row execute function touch_updated_at();

-- What a poster may do to their own job with an update. The update policy
-- below scopes *which* rows; this scopes *what changes*, which a policy cannot
-- express column by column:
--
-- - The status is not theirs to set. Without this, an edit is a way to
--   publish yourself past review.
-- - The expiry is not theirs to choose, only to reset. Any change to it is a
--   refresh, and a refresh is ninety days from now — not from a date the
--   client sent, which could be next century.
create or replace function jobs_guard() returns trigger as $$
begin
  if current_user = 'authenticated' then
    new.status := old.status;
    if new.expires_at is distinct from old.expires_at then
      new.expires_at := now() + interval '90 days';
    end if;
  end if;
  return new;
end;
$$ language plpgsql;

drop trigger if exists jobs_guard on jobs;
create trigger jobs_guard before update on jobs
  for each row execute function jobs_guard();

drop trigger if exists people_touch on people;
create trigger people_touch before update on people
  for each row execute function touch_updated_at();

-- ==================================================================== RLS
--
-- Everything below is the access model. There is no server in front of this,
-- so these policies are not defence in depth — they are the defence.
--
-- `auth.user_id()` is the sub claim of the Neon Auth JWT the Data API
-- verified. It is null for an anonymous reader, which is why every owner
-- policy compares against it directly rather than testing a role name: a null
-- never equals a stored id, so an anonymous request matches no owner row.
--
-- The signed-out role is `anonymous`, not `anon`. PostgREST's own convention
-- is `anon` and Neon's is not; a policy granted to `anon` fails outright with
-- "role does not exist", which is at least a loud way to find out.

alter table districts   enable row level security;
alter table industries  enable row level security;
alter table companies   enable row level security;
alter table jobs        enable row level security;
alter table people      enable row level security;
alter table saved_jobs  enable row level security;
alter table claims      enable row level security;

-- Reference data is public and read-only. Nobody adds a district.
drop policy if exists districts_read on districts;
create policy districts_read on districts for select to anonymous, authenticated using (true);

drop policy if exists industries_read on industries;
create policy industries_read on industries for select to anonymous, authenticated using (true);

-- --- companies -----------------------------------------------------------

-- Anyone may read a published listing. Nobody may read a pending one, which
-- is what keeps the moderation queue from being a public preview of spam.
drop policy if exists companies_read_published on companies;
create policy companies_read_published on companies
  for select to anonymous, authenticated
  using (status = 'published');

-- You can always see what you submitted, so a submission does not vanish.
drop policy if exists companies_read_own_submission on companies;
create policy companies_read_own_submission on companies
  for select to authenticated
  using (submitted_by = auth.user_id());

-- Signed-in users may submit. `with check` pins the two columns a submitter
-- must not choose for themselves: the status, and whose submission it is.
drop policy if exists companies_insert on companies;
create policy companies_insert on companies
  for insert to authenticated
  with check (
    submitted_by = auth.user_id()
    and status = 'pending'
    and claimed_by is null
  );

-- Only whoever claimed the listing can edit it, and they cannot use an edit to
-- publish themselves, hand the listing to somebody else, or take it back off
-- the map.
drop policy if exists companies_update_claimed on companies;
create policy companies_update_claimed on companies
  for update to authenticated
  using (claimed_by = auth.user_id() and status = 'published')
  with check (claimed_by = auth.user_id() and status = 'published');

-- --- jobs ----------------------------------------------------------------

drop policy if exists jobs_read_published on jobs;
create policy jobs_read_published on jobs
  for select to anonymous, authenticated
  using (
    status = 'published'
    and expires_at > now()
    and exists (
      select 1 from companies c
      where c.id = jobs.company_id and c.status = 'published'
    )
  );

drop policy if exists jobs_read_own on jobs;
create policy jobs_read_own on jobs
  for select to authenticated
  using (posted_by = auth.user_id());

-- A job can only be posted against a company you have claimed. This is the
-- rule that stops the board filling with roles at companies the poster has
-- nothing to do with, and it is enforceable here precisely because claiming is
-- reviewed by a human.
drop policy if exists jobs_insert_claimed on jobs;
create policy jobs_insert_claimed on jobs
  for insert to authenticated
  with check (
    posted_by = auth.user_id()
    and status = 'pending'
    and exists (
      select 1 from companies c
      where c.id = jobs.company_id and c.claimed_by = auth.user_id()
    )
  );

drop policy if exists jobs_update_own on jobs;
create policy jobs_update_own on jobs
  for update to authenticated
  using (posted_by = auth.user_id())
  with check (posted_by = auth.user_id());

-- Taking your own listing down is allowed and not reviewed. Making one appear
-- is the direction that needs a check.
drop policy if exists jobs_delete_own on jobs;
create policy jobs_delete_own on jobs
  for delete to authenticated
  using (posted_by = auth.user_id());

-- --- people --------------------------------------------------------------

drop policy if exists people_read_listed on people;
create policy people_read_listed on people
  for select to anonymous, authenticated
  using (listed = true);

drop policy if exists people_read_self on people;
create policy people_read_self on people
  for select to authenticated
  using (user_id = auth.user_id());

drop policy if exists people_insert_self on people;
create policy people_insert_self on people
  for insert to authenticated
  with check (user_id = auth.user_id());

drop policy if exists people_update_self on people;
create policy people_update_self on people
  for update to authenticated
  using (user_id = auth.user_id())
  with check (user_id = auth.user_id());

-- Delisting yourself is a delete. Nobody should need to email anyone to get
-- their name off a directory they never asked to be on.
drop policy if exists people_delete_self on people;
create policy people_delete_self on people
  for delete to authenticated
  using (user_id = auth.user_id());

-- --- saved jobs ----------------------------------------------------------
-- Private to the person. Not "readable by the company" in any direction — who
-- saved a job is the single most sensitive row in this schema.

drop policy if exists saved_all_own on saved_jobs;
create policy saved_all_own on saved_jobs
  for all to authenticated
  using (user_id = auth.user_id())
  with check (user_id = auth.user_id());

-- --- claims --------------------------------------------------------------

drop policy if exists claims_read_own on claims;
create policy claims_read_own on claims
  for select to authenticated
  using (user_id = auth.user_id());

drop policy if exists claims_insert_own on claims;
create policy claims_insert_own on claims
  for insert to authenticated
  with check (user_id = auth.user_id() and status = 'pending');

-- ------------------------------------------------------------- grants
-- PostgREST can only expose what the role can reach. Read for everyone,
-- writes only for a verified session — and the policies above narrow both.

grant usage on schema public to anonymous, authenticated;

grant select on districts, industries, companies, jobs, people to anonymous, authenticated;
grant select on live_jobs, company_open_roles to anonymous, authenticated;

grant insert, update on companies to authenticated;
grant insert, update, delete on jobs to authenticated;
grant insert, update, delete on people to authenticated;
grant select, insert, delete on saved_jobs to authenticated;
grant select, insert on claims to authenticated;
