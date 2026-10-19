import { cn } from "@kit/lib/cn";
import { Badge, Button, Segmented } from "@kit/ui";
import { Building2, MapPin, MapPinOff, Plus, Users } from "lucide-react";
import { MOTION, PageSwap, useReducedMotionPref } from "@kit/lib/motion";
import { m, type Variants } from "motion/react";
import { memo, useEffect, useRef, useSyncExternalStore } from "react";
import {
  districtLabel,
  hueFor,
  payRange,
  postedLabel,
  sizeBand,
  hasAddress,
  type Company,
  type Job,
  type Person,
} from "../domain";
import { useDirectory } from "../db/directory";
import {
  lifespan,
  pastCompany,
  PAST_KIND_LABEL,
  isExact,
  ORG_KINDS,
  orgPlace,
  type Figure,
  type Org,
  type PastCompany,
} from "../ecosystem";
import { Monogram, logoFor, orgLogoFor } from "../design/brand";
import { newsDate, type NewsStory } from "../news";
import { FirstDay, NoResults, Panel, PanelHeader } from "./chrome";
import {
  EMPTY_QUERY,
  FilterBar,
  MultiFilter,
  SearchField,
  type Query,
} from "./filters";

/**
 * The browse panel — the left column, and half of the "one query, two views"
 * idea the redesign turns on.
 *
 * Every row here is paired with a mark on the map. Hovering the row lights the
 * mark; hovering the mark lights the row and scrolls it into view. Neither
 * direction is decoration: in a city this size the question is nearly always
 * "what is near me", and a list that cannot be pointed at on a map is just a
 * list.
 */

/**
 * What the pointer is over, held outside React state.
 *
 * Hover changes on every mouseenter across a list of ~170 rows and every pin
 * on the map. Kept in `Root`, each one re-rendered the whole app. Here a row
 * or a pin subscribes to the one question it cares about ("is it me?"), so a
 * sweep down the list re-renders the two rows that changed and nothing else.
 */
export type HoverStore = {
  get: () => string | null;
  set: (id: string | null) => void;
  subscribe: (fn: () => void) => () => void;
};

export function createHoverStore(): HoverStore {
  let current: string | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => current,
    set: (id) => {
      if (id === current) return;
      current = id;
      listeners.forEach((fn) => fn());
    },
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

/** Subscribe to a derived slice of the hover store. Re-renders only when the
    slice changes, so return a primitive. */
export function useHover<T>(
  store: HoverStore,
  select: (id: string | null) => T,
): T {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}

/* The list's entrance: a short, capped stagger on the kit's numbers. Rows
   past the twelfth come in with the twelfth, so a long list does not trickle
   in for seconds. Local rather than the kit's `StaggerItem` because a row's
   <li> carries its own ref and pointer handlers. */
const ROW: Variants = {
  hidden: { opacity: 0, y: MOTION.travel },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      duration: MOTION.enter,
      ease: MOTION.ease,
      delay: Math.min(i, 12) * 0.03,
    },
  }),
};

export type Tab =
  "companies" | "jobs" | "people" | "news" | "community" | "history";

/** The two tabs read from the editorial records rather than the database. */
/** The header action's label. Every section has one; the researched tabs
    take a tip rather than a listing. On the first day there is nothing to post
    a job against, so Jobs offers the same Add as its empty state. */
export const addLabel = (tab: Tab, firstDay: boolean) =>
  tab === "jobs"
    ? firstDay
      ? "Add"
      : "Post a job"
    : tab === "people"
      ? "Profile"
      : tab === "companies"
        ? "Add"
        : "Suggest";

export const isEditorial = (tab: Tab) =>
  tab === "community" || tab === "history";

const TAB_COPY: Record<Tab, { title: string; noun: string; search: string }> = {
  companies: {
    title: "Companies",
    noun: "company",
    search: "Search companies, industries…",
  },
  jobs: { title: "Jobs", noun: "role", search: "Search roles, companies…" },
  people: { title: "People", noun: "person", search: "Search people, skills…" },
  news: {
    title: "News",
    noun: "company",
    search: "Search companies, headlines, sources…",
  },
  community: {
    title: "Community",
    noun: "organisation",
    search: "Search investors, groups, spaces…",
  },
  history: {
    title: "History",
    noun: "company",
    search: "Search exits, closures, acquirers…",
  },
};

export function BrowsePanel({
  tab,
  query,
  onQuery,
  companies,
  jobs,
  people,
  figures,
  orgs,
  past,
  news,
  selectedId,
  hover,
  onSelect,
  onAdd,
  companyOf,
  firstDay: noData,
  loading,
  variant = "panel",
}: {
  tab: Tab;
  query: Query;
  onQuery: (q: Query) => void;
  companies: Company[];
  jobs: Job[];
  people: Person[];
  figures: Figure[];
  orgs: Org[];
  past: PastCompany[];
  news: NewsStory[];
  selectedId: string | null;
  /** Shared with the map; see `HoverStore`. */
  hover: HoverStore;
  onSelect: (id: string) => void;
  onAdd: () => void;
  companyOf: (id: string) => Company;
  /** No data at all, rather than a filter that matched nothing. */
  firstDay: boolean;
  /** The first load has not answered yet. */
  loading: boolean;
  /** A desktop panel, or the list alone inside a phone's bottom sheet. */
  variant?: "panel" | "sheet";
}) {
  const { jobsAt, company } = useDirectory();
  const copy = TAB_COPY[tab];
  const editorial = isEditorial(tab);
  /* The editorial tabs ship with the app, so an empty database is not a
     first day for them. */
  const firstDay = noData && !editorial;
  const count = {
    companies: companies.length,
    jobs: jobs.length,
    people: figures.length + people.length,
    news: news.length,
    community: orgs.length,
    history: past.length,
  }[tab];

  const empty = count === 0;

  /* A person between roles has no company and therefore no place, and nor
     does a community figure whose company is not in the directory — so the
     People tab can legitimately show more rows than the map shows marks. That
     is a mismatch a person will notice and distrust, so it is stated rather
     than left to be discovered — and the people it concerns are exactly the
     ones most likely to be looking. */
  const pinned = (id: string | null) => {
    const c = id ? company(id) : null;
    return c !== null && hasAddress(c);
  };
  const offMap =
    tab === "companies"
      ? companies.filter((c) => !hasAddress(c)).length
      : tab === "jobs"
        ? jobs.filter((j) => !pinned(j.companyId)).length
        : tab === "people"
          ? people.filter((p) => !pinned(p.companyId)).length +
            figures.filter((f) => !f.companies.some(pinned)).length
          : tab === "history"
            ? past.filter((p) => !isExact(p)).length
            : tab === "community"
              ? orgs.filter((o) => !orgPlace(o)).length
              : 0;

  /* The rows, the same on a desktop panel and a phone's sheet. On a phone
     the search and filters live in the top bar instead of this header. */
  /* Keyed by tab, so a section change fades the old list out and the new
     one in rather than swapping rows in place. */
  const list = (
    <PageSwap swapKey={tab} className="flex min-h-0 flex-1 flex-col">
      {/* Loading is not empty. Before the first answer the list draws the
          shape of rows rather than "0 companies" and an empty state, which
          read as a broken directory for the second it took to arrive. */}
      {loading && !editorial ? (
        <RowsLoading />
      ) : empty ? (
        firstDay && !editorial && tab !== "news" ? (
          <FirstDay
            tab={tab as "companies" | "jobs" | "people"}
            onAdd={onAdd}
          />
        ) : (
          <NoResults noun={copy.noun} onClear={() => onQuery(EMPTY_QUERY)} />
        )
      ) : (
        /* The fade at the foot says "there is more": a row sliced cleanly by
           the panel edge reads as the end of the list. A mask rather than an
           overlay, so it fades to whatever is behind the glass in either
           theme instead of painting a lighter band over it. */
        <div className="relative flex min-h-0 flex-1 flex-col">
          <m.ul
            initial="hidden"
            animate="show"
            aria-label={copy.title}
            className={cn(
              "list-mask h-full divide-y divide-line overflow-y-auto",
              /* On a phone the Map pill floats over the foot of the list,
                 and on a panel the 2rem mask does: either way the last row
                 scrolls clear of it. */
              variant === "sheet"
                ? "pb-[calc(5rem+env(safe-area-inset-bottom))]"
                : "pb-8",
            )}
          >
            {tab === "companies" &&
              companies.map((c, i) => (
                <CompanyRow
                  key={c.id}
                  index={i}
                  company={c}
                  openRoles={jobsAt(c.id).length}
                  selected={c.id === selectedId}
                  hover={hover}
                  onSelect={onSelect}
                />
              ))}
            {tab === "jobs" &&
              jobs.map((j, i) => (
                <JobRow
                  key={j.id}
                  index={i}
                  job={j}
                  company={companyOf(j.companyId)}
                  selected={j.id === selectedId}
                  hover={hover}
                  onSelect={onSelect}
                />
              ))}
            {tab === "people" &&
              figures.map((f, i) => (
                <FigureRow
                  key={f.id}
                  index={i}
                  figure={f}
                  selected={f.id === selectedId}
                  hover={hover}
                  onSelect={onSelect}
                />
              ))}
            {tab === "people" &&
              people.map((p, i) => (
                <PersonRow
                  key={p.id}
                  index={figures.length + i}
                  person={p}
                  company={p.companyId ? companyOf(p.companyId) : null}
                  selected={p.id === selectedId}
                  hover={hover}
                  onSelect={onSelect}
                />
              ))}
            {tab === "news" &&
              news.map((s, i) => (
                <NewsRow
                  key={s.companyId}
                  index={i}
                  story={s}
                  company={companyOf(s.companyId)}
                  selected={s.companyId === selectedId}
                  hover={hover}
                  onSelect={onSelect}
                />
              ))}
            {tab === "community" &&
              orgs.map((o, i) => (
                <OrgRow
                  key={o.id}
                  index={i}
                  org={o}
                  selected={o.id === selectedId}
                  hover={hover}
                  onSelect={onSelect}
                />
              ))}
            {tab === "history" &&
              past.map((p, i) => (
                <PastRow
                  key={p.id}
                  index={i}
                  past={p}
                  selected={p.id === selectedId}
                  hover={hover}
                  onSelect={onSelect}
                />
              ))}
          </m.ul>
        </div>
      )}
    </PageSwap>
  );

  if (variant === "sheet")
    return <div className="flex min-h-0 flex-1 flex-col">{list}</div>;

  return (
    /* The skip link's target: the first thing a keyboard reaches is the
       list, not dozens of pins. */
    <Panel
      id="results"
      tabIndex={-1}
      aria-label={copy.title}
      className="pointer-events-auto w-[23rem] shrink-0 outline-none"
    >
      <PanelHeader
        title={copy.title}
        count={loading ? null : count}
        noun={copy.noun}
        /* Every section has the action, so every header is the same height
           and the search sits in the same place on each. The researched tabs
           take a tip: a story, a feed, a place, an exit. */
        actions={
          <Button size="sm" variant="accent" onClick={onAdd}>
            <Plus />
            {addLabel(tab, firstDay)}
          </Button>
        }
      >
        <div className="mt-3">
          <SearchField
            value={query.text}
            onChange={(text) => onQuery({ ...query, text })}
            placeholder={copy.search}
          />
        </div>
        {/* Filters are hidden on the first day. Four pills that can only ever
            narrow nothing to nothing are not a control, they are furniture. */}
        {tab === "community" ? (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <MultiFilter
              label="Type"
              options={ORG_KINDS}
              value={query.orgKinds}
              onChange={(orgKinds) => onQuery({ ...query, orgKinds })}
            />
          </div>
        ) : tab === "history" ? (
          <div className="mt-3">
            <Segmented
              size="sm"
              className="w-full"
              aria-label="Exits or closures"
              value={query.pastKind}
              onChange={(pastKind) => onQuery({ ...query, pastKind })}
              items={[
                { value: "all", label: "All" },
                { value: "exited", label: "Exits" },
                { value: "closed", label: "Graveyard" },
                { value: "unknown", label: "Unknown" },
              ]}
            />
          </div>
        ) : (
          !firstDay &&
          !editorial &&
          tab !== "news" && (
            <FilterBar tab={tab} query={query} onQuery={onQuery} />
          )
        )}

        {offMap > 0 && (
          <p className="mt-2.5 flex items-start gap-1.5 text-meta leading-relaxed text-ink-4">
            <MapPinOff className="mt-px size-3.5 shrink-0" />
            {tab === "community" ? (
              <span>
                <span className="num">{offMap}</span> of these{" "}
                {offMap === 1 ? "has" : "have"} no fixed address (a meetup, an
                event that moves, a fund), so{" "}
                {offMap === 1 ? "it has" : "they have"} no pin on the map.
              </span>
            ) : tab === "history" ? (
              <span>
                <span className="num">{offMap}</span> of these{" "}
                {offMap === 1 ? "has" : "have"} no sourced street address, so{" "}
                {offMap === 1 ? "it has" : "they have"} no pin on the map.
              </span>
            ) : tab === "companies" || tab === "jobs" ? (
              <span>
                <span className="num">{offMap}</span> of these{" "}
                {tab === "jobs"
                  ? `${offMap === 1 ? "is" : "are"} at a company with`
                  : offMap === 1
                    ? "has"
                    : "have"}{" "}
                no published street address, so{" "}
                {offMap === 1 ? "it has" : "they have"} no pin on the map.
              </span>
            ) : (
              <span>
                <span className="num">{offMap}</span> of these{" "}
                {offMap === 1 ? "is" : "are"} not at a directory company with a
                street address, so {offMap === 1 ? "it has" : "they have"} no
                pin on the map.
              </span>
            )}
          </p>
        )}
      </PanelHeader>
      {list}
    </Panel>
  );
}

/**
 * The row shell.
 *
 * `scrollIntoView` on hover is the part that is easy to get wrong: it must
 * only fire when the hover came from the map, or moving the mouse down the
 * list makes the list move under the mouse. The map sets `hovered` while the
 * pointer is nowhere near the panel, so the guard is simply whether this row
 * already has the pointer.
 */
function Row({
  id,
  index,
  selected,
  hover,
  match,
  onSelect,
  children,
}: {
  id: string;
  index: number;
  selected: boolean;
  hover: HoverStore;
  /** Whether a hovered id lights this row. Defaults to its own id; a job row
      also lights for its company's pin. */
  match?: (hovered: string | null) => boolean;
  onSelect: (id: string) => void;
  children: React.ReactNode;
}) {
  const el = useRef<HTMLLIElement>(null);
  const pointerHere = useRef(false);
  const reduced = useReducedMotionPref();
  const hovered = useHover(hover, match ?? ((h) => h === id));

  useEffect(() => {
    if (!hovered || pointerHere.current) return;
    el.current?.scrollIntoView({
      block: "nearest",
      behavior: reduced ? "auto" : "smooth",
    });
  }, [hovered, reduced]);

  return (
    <m.li
      ref={el}
      variants={ROW}
      custom={index}
      onMouseEnter={() => {
        pointerHere.current = true;
        hover.set(id);
      }}
      onMouseLeave={() => {
        pointerHere.current = false;
        hover.set(null);
      }}
    >
      {/* No aria-label: the visible content is the name, so a company is
          read with its open roles and district, and a job with its pay. */}
      <button
        type="button"
        onClick={() => onSelect(id)}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "relative flex w-full gap-3 px-4 py-3 text-left transition-colors",
          selected
            ? "bg-selected"
            : hovered
              ? "bg-surface-2"
              : "hover:bg-surface-2",
        )}
      >
        {/* The selected mark is a bar on the row's leading edge, the same
            cue as the rail's active item, so selection never rests on a
            tint alone. */}
        {selected && (
          <span
            aria-hidden
            className="absolute inset-y-0 left-0 w-[3px] bg-brand"
          />
        )}
        {children}
      </button>
    </m.li>
  );
}

/* The props every row shares. Each row is memoised: with these stable, a
   hover or a selection elsewhere re-renders only the rows it touches. */
type RowProps = {
  /** Position in the list, for the entrance stagger. */
  index: number;
  selected: boolean;
  hover: HoverStore;
  onSelect: (id: string) => void;
};

const CompanyRow = memo(function CompanyRow({
  company,
  openRoles,
  ...rest
}: {
  company: Company;
  openRoles: number;
} & RowProps) {
  const open = openRoles;

  return (
    <Row id={company.id} {...rest}>
      <Monogram
        name={company.name}
        hue={company.hue}
        logo={company.logo ?? logoFor(company.id)}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <h3 className="truncate text-sm font-semibold text-ink">
            {company.name}
          </h3>
          {open > 0 && (
            <span className="num ml-auto shrink-0 text-meta font-semibold text-hiring-2">
              {open} open
            </span>
          )}
        </div>
        <p className="truncate text-secondary text-ink-3">
          {company.tagline}
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-meta text-ink-4">
          <MapPin className="size-3" />
          {districtLabel(company.district)}
          {sizeBand(company.headcount) !== null && (
            <>
              <span aria-hidden>·</span>
              <span className="num">{sizeBand(company.headcount)}</span>
            </>
          )}
          <span aria-hidden>·</span>
          <span className="truncate">{company.industry}</span>
        </p>
      </div>
    </Row>
  );
});

const JobRow = memo(function JobRow({
  job,
  company,
  ...rest
}: {
  job: Job;
  company: Company;
} & RowProps) {
  return (
    <Row
      id={job.id}
      match={(h) => h === job.id || h === job.companyId}
      {...rest}
    >
      <Monogram
        name={company.name}
        hue={company.hue}
        logo={company.logo ?? logoFor(company.id)}
      />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm leading-snug font-semibold text-ink">
          {job.title}
        </h3>
        <p className="truncate text-secondary text-ink-3">
          {company.name}
          <span aria-hidden> · </span>
          {districtLabel(company.district)}
        </p>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {/* Pay is on the row, not behind a click. A job board that makes you
              open a listing to find out is wasting everybody's afternoon. */}
          <Badge variant={job.payLow === null ? "neutral" : "brand"}>
            {payRange(job)}
          </Badge>
          <Badge variant="neutral">{job.workplace}</Badge>
          {job.employment !== "Full-time" && <Badge variant="neutral">{job.employment}</Badge>}
          <span className="num ml-auto text-meta text-ink-4">
            {postedLabel(job.posted)}
          </span>
        </div>
      </div>
    </Row>
  );
});

const PersonRow = memo(function PersonRow({
  person,
  company,
  ...rest
}: {
  person: Person;
  company: Company | null;
} & RowProps) {
  return (
    <Row id={person.id} {...rest}>
      <Monogram name={person.name} hue={person.hue} round />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <h3 className="truncate text-sm font-semibold text-ink">
            {person.name}
          </h3>
          {person.openTo && (
            <span className="ml-auto shrink-0">
              <Badge variant="hiring">Open</Badge>
            </span>
          )}
        </div>
        <p className="truncate text-secondary text-ink-3">
          {person.role}
          {company && (
            <>
              <span aria-hidden> · </span>
              {company.name}
            </>
          )}
        </p>
        <p className="mt-1 truncate text-meta text-ink-4">
          {person.skills.slice(0, 3).join(" · ")}
        </p>
      </div>
    </Row>
  );
});

const FigureRow = memo(function FigureRow({
  figure,
  ...rest
}: {
  figure: Figure;
} & RowProps) {
  /* What they built, by name — the reason anybody in this list is in it. */
  const built = figure.history
    .map((id) => pastCompany(id)?.name)
    .filter(Boolean);

  return (
    <Row
      id={figure.id}
      match={(h) => h === figure.id || (h !== null && figure.companies.includes(h))}
      {...rest}
    >
      <Monogram name={figure.name} hue={hueFor(figure.name)} round />
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-sm font-semibold text-ink">
          {figure.name}
        </h3>
        <p className="truncate text-secondary text-ink-3">{figure.role}</p>
        {built.length > 0 && (
          <p className="mt-1 truncate text-meta text-ink-4">
            Built {built.join(" · ")}
          </p>
        )}
      </div>
    </Row>
  );
});

/**
 * A company that was in the news: its latest story, said the way a reader
 * scans a feed — headline, publisher, date — with a count of the rest. The
 * row opens the company, where the whole list is.
 */
const NewsRow = memo(function NewsRow({
  story,
  company,
  ...rest
}: {
  story: NewsStory;
  company: Company;
} & RowProps) {
  const [latest, ...more] = story.items;
  return (
    <Row id={company.id} {...rest}>
      <Monogram
        name={company.name}
        hue={company.hue}
        logo={company.logo ?? logoFor(company.id)}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <h3 className="truncate text-sm font-semibold text-ink">
            {company.name}
          </h3>
          <span className="ml-auto shrink-0">
            <Badge variant="neutral">{latest.kind}</Badge>
          </span>
        </div>
        <p className="line-clamp-2 text-secondary leading-snug text-ink-2">
          {latest.headline}
        </p>
        <p className="mt-1 flex items-center gap-1.5 text-meta text-ink-4">
          <span className="truncate">{latest.source}</span>
          <span aria-hidden>·</span>
          <span className="num shrink-0">{newsDate(latest.date)}</span>
          {more.length > 0 && (
            <span className="num ml-auto shrink-0 font-medium text-ink-3">
              +{more.length} more
            </span>
          )}
        </p>
      </div>
    </Row>
  );
});

const OrgRow = memo(function OrgRow({
  org,
  ...rest
}: {
  org: Org;
} & RowProps) {
  /* The second line says when or where, whichever a person would act on:
     a meetup's night, a space's neighbourhood, a fund's stage. */
  const detail = org.cadence ?? org.focus ?? org.city;
  return (
    <Row id={org.id} {...rest}>
      <Monogram
        name={org.name}
        hue={hueFor(org.name)}
        logo={orgLogoFor(org.id)}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <h3 className="truncate text-sm font-semibold text-ink">
            {org.name}
          </h3>
          <span className="ml-auto shrink-0">
            <Badge variant="neutral">{org.kind}</Badge>
          </span>
        </div>
        <p className="truncate text-secondary text-ink-3">{org.what}</p>
        {detail && (
          <p className="mt-1 truncate text-meta text-ink-4">{detail}</p>
        )}
      </div>
    </Row>
  );
});

const PastRow = memo(function PastRow({
  past,
  ...rest
}: {
  past: PastCompany;
} & RowProps) {
  return (
    <Row id={past.id} {...rest}>
      {/* Desaturated: the mark of something that is no longer trading, in
          the same tile every live company gets. */}
      <Monogram
        name={past.name}
        hue={hueFor(past.name)}
        className="grayscale"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <h3 className="truncate text-sm font-semibold text-ink">
            {past.name}
          </h3>
          <span className="ml-auto shrink-0">
            <Badge variant="neutral">
              {PAST_KIND_LABEL[past.kind]}
            </Badge>
          </span>
        </div>
        <p className="truncate text-secondary text-ink-3">{past.what}</p>
        <p className="mt-1 flex items-center gap-1.5 text-meta text-ink-4">
          <span className="num">{lifespan(past)}</span>
          <span aria-hidden>·</span>
          <span className="truncate">
            {past.acquirer ? `to ${past.acquirer}` : past.place}
          </span>
        </p>
      </div>
    </Row>
  );
});

/** Two summary numbers above the map, so the region has a shape at a glance. */
export function EcosystemStrip({
  companies,
  jobs,
  onTab,
}: {
  companies: Company[];
  jobs: Job[];
  onTab: (tab: Tab) => void;
}) {
  /* Both numbers are the length of a list that is already on screen, so they
     cannot disagree with it — which is the whole point of deriving rather than
     storing a count. */
  const roles = jobs.length;

  return (
    <div className="glass pointer-events-auto flex items-center gap-1 rounded-full border px-1 py-1">
      <StripStat
        icon={<Building2 />}
        value={companies.length}
        label="companies"
        onClick={() => onTab("companies")}
      />
      <span className="h-5 w-px bg-line" />
      <StripStat
        icon={<Users />}
        value={roles}
        label="open roles"
        tone="hiring"
        onClick={() => onTab("jobs")}
      />
    </div>
  );
}

function StripStat({
  icon,
  value,
  label,
  tone,
  onClick,
}: {
  icon: React.ReactNode;
  value: number;
  label: string;
  tone?: "hiring";
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-secondary transition-colors hover:bg-surface-2"
    >
      <span
        className={cn(
          "[&_svg]:size-3.5",
          tone === "hiring" ? "text-hiring" : "text-ink-4",
        )}
      >
        {icon}
      </span>
      <span className="num font-semibold text-ink">{value}</span>
      <span className="text-ink-3">{label}</span>
    </button>
  );
}

/** Placeholder rows for the first load: the list's shape, without content. */
function RowsLoading() {
  return (
    <ul
      className="min-h-0 flex-1 divide-y divide-line overflow-hidden"
      aria-busy="true"
      aria-label="Loading"
    >
      {Array.from({ length: 7 }, (_, i) => (
        <li key={i} className="flex gap-3 px-4 py-3">
          <span className="size-10 shrink-0 animate-pulse motion-reduce:animate-none rounded-card bg-surface-3" />
          <span className="grid flex-1 content-start gap-2 pt-1">
            <span
              className="h-3 animate-pulse motion-reduce:animate-none rounded-chip bg-surface-3"
              style={{ width: `${55 + ((i * 17) % 35)}%` }}
            />
            <span className="h-2.5 w-[85%] animate-pulse motion-reduce:animate-none rounded-chip bg-surface-2" />
            <span className="h-2.5 w-[40%] animate-pulse motion-reduce:animate-none rounded-chip bg-surface-2" />
          </span>
        </li>
      ))}
    </ul>
  );
}
