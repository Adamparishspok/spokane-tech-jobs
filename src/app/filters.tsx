import { cn } from "@kit/lib/cn";
import {
  Pill,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Separator,
} from "@kit/ui";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  DISCIPLINES,
  INDUSTRIES,
  SIZE_BANDS,
  WORKPLACES,
  sizeBand,
  type Company,
  type Discipline,
  type Industry,
  type Job,
  type Person,
  type SizeBand,
  type Workplace,
  annualPay,
} from "../domain";
import type { Figure, Org, OrgKind, PastCompany, PastKind } from "../ecosystem";
import type { NewsStory } from "../news";
import { within, type Bounds } from "../map/projection";

/**
 * Filtering, for all three tabs.
 *
 * The original comps had none — a search field that searched nothing, over a
 * list of eleven identical rows. For a directory this is the product: a
 * mid-size market has maybe six companies doing what you want, and the whole
 * job is getting from twenty-one to those six.
 *
 * One `Query` drives the list and the map together. That is the structural
 * decision of the redesign and the reason this type is shared rather than
 * duplicated per tab: two filter states would let the panel and the map
 * disagree about what the search is, which is precisely what the comps did.
 */

export type Query = {
  text: string;
  industries: Industry[];
  sizes: SizeBand[];
  workplaces: Workplace[];
  disciplines: Discipline[];
  hiringOnly: boolean;
  /** People only: listed *and* looking. */
  openToOnly: boolean;
  /** History only: exits, the graveyard, or both. */
  pastKind: PastKind | "all";
  /** Community only: investors, coworking, groups and the rest. */
  orgKinds: OrgKind[];
  /** Jobs only: the least a role's posted range must reach, per year. 0 is any. */
  minPay: number;
  /**
   * The map viewport, when the person has asked for it. Null means the whole
   * region — panning the map does not silently drop results, it offers to.
   */
  area: Bounds | null;
};

export const EMPTY_QUERY: Query = {
  text: "",
  industries: [],
  sizes: [],
  workplaces: [],
  disciplines: [],
  hiringOnly: false,
  openToOnly: false,
  pastKind: "all",
  orgKinds: [],
  minPay: 0,
  area: null,
};

/* The pay floors, as yearly figures with the hourly rate beside each, so a
   contract role at $40/hr and a salaried one at $85k sit on one scale. */
export const PAY_FLOORS = [
  { value: 0, label: "Any pay", short: "Any" },
  { value: 50_000, label: "$50k+ · $24/hr", short: "$50k+" },
  { value: 75_000, label: "$75k+ · $36/hr", short: "$75k+" },
  { value: 100_000, label: "$100k+ · $48/hr", short: "$100k+" },
  { value: 125_000, label: "$125k+ · $60/hr", short: "$125k+" },
] as const;

export const isFiltered = (q: Query) =>
  q.text.trim() !== "" ||
  q.industries.length > 0 ||
  q.sizes.length > 0 ||
  q.workplaces.length > 0 ||
  q.disciplines.length > 0 ||
  q.hiringOnly ||
  q.openToOnly ||
  q.pastKind !== "all" ||
  q.orgKinds.length > 0 ||
  q.minPay > 0 ||
  q.area !== null;

const match = (haystack: string[], text: string) => {
  const needle = text.trim().toLowerCase();
  if (!needle) return true;
  return haystack.some((h) => h.toLowerCase().includes(needle));
};

export function filterCompanies(
  companies: Company[],
  q: Query,
  hiring: (id: string) => boolean,
): Company[] {
  return companies.filter((c) => {
    if (q.hiringOnly && !hiring(c.id)) return false;
    if (q.industries.length && !q.industries.includes(c.industry)) return false;
    /* A company with no sourced headcount is not in any size band, so a
       size filter excludes it rather than guessing which band it belongs
       in. */
    const band = sizeBand(c.headcount);
    if (q.sizes.length && (band === null || !q.sizes.includes(band)))
      return false;
    /* Same rule as size: a company whose workplace nobody has sourced is not
       claimed to be any of them, so a workplace filter excludes it. */
    if (
      q.workplaces.length &&
      (c.workplace === null || !q.workplaces.includes(c.workplace))
    )
      return false;
    if (q.area && !within(q.area, { lng: c.lng, lat: c.lat })) return false;
    return match([c.name, c.tagline, c.about, c.industry], q.text);
  });
}

export function filterJobs(
  jobs: Job[],
  q: Query,
  companyOf: (id: string) => Company,
): Job[] {
  return jobs.filter((j) => {
    const c = companyOf(j.companyId);
    if (q.disciplines.length && !q.disciplines.includes(j.discipline))
      return false;
    if (q.industries.length && !q.industries.includes(c.industry)) return false;
    /* A company with no sourced headcount is not in any size band, so a
       size filter excludes it rather than guessing which band it belongs
       in. */
    const band = sizeBand(c.headcount);
    if (q.sizes.length && (band === null || !q.sizes.includes(band)))
      return false;
    if (q.workplaces.length && !q.workplaces.includes(j.workplace))
      return false;
    /* Same rule as size: a listing with no posted pay is not claimed to
       clear any floor, so a pay filter excludes it. */
    if (q.minPay > 0 && (annualPay(j) ?? 0) < q.minPay) return false;
    if (q.area && !within(q.area, { lng: c.lng, lat: c.lat })) return false;
    return match([j.title, j.summary, c.name, j.discipline, j.level], q.text);
  });
}

export function filterPeople(
  people: Person[],
  q: Query,
  companyOf: (id: string) => Company | null,
): Person[] {
  return people.filter((p) => {
    if (q.openToOnly && !p.openTo) return false;
    const c = p.companyId ? companyOf(p.companyId) : null;
    if (q.industries.length && (!c || !q.industries.includes(c.industry)))
      return false;
    /* A person not at a company has no size or workplace to filter on, and
       silently dropping them would hide exactly the people who are looking. */
    const band = c ? sizeBand(c.headcount) : null;
    if (q.sizes.length && (band === null || !q.sizes.includes(band)))
      return false;
    if (
      q.workplaces.length &&
      (!c || c.workplace === null || !q.workplaces.includes(c.workplace))
    )
      return false;
    return match([p.name, p.role, p.bio, ...p.skills, c?.name ?? ""], q.text);
  });
}

/**
 * The community figures listed on the People tab, under the same filters as
 * the profiles beside them. "Open to work" leaves them out — nobody here said
 * they were looking — and a company filter matches through any directory
 * company they are part of now.
 */
export function filterFigures(
  figures: Figure[],
  q: Query,
  companyOf: (id: string) => Company | null,
): Figure[] {
  return figures.filter((f) => {
    if (q.openToOnly) return false;
    const companies = f.companies
      .map(companyOf)
      .filter((c): c is Company => c !== null);
    if (
      q.industries.length &&
      !companies.some((c) => q.industries.includes(c.industry))
    )
      return false;
    if (
      q.sizes.length &&
      !companies.some((c) => {
        const band = sizeBand(c.headcount);
        return band !== null && q.sizes.includes(band);
      })
    )
      return false;
    if (
      q.workplaces.length &&
      !companies.some(
        (c) => c.workplace !== null && q.workplaces.includes(c.workplace),
      )
    )
      return false;
    return match(
      [f.name, f.role, f.summary, ...f.roles, ...companies.map((c) => c.name)],
      q.text,
    );
  });
}

/* ---- the bar ----------------------------------------------------------- */

export function filterOrgs(orgs: Org[], q: Query): Org[] {
  return orgs.filter(
    (o) =>
      (q.orgKinds.length === 0 || q.orgKinds.includes(o.kind)) &&
      match(
        [
          o.name,
          o.kind,
          o.what,
          o.focus ?? "",
          o.cadence ?? "",
          o.city ?? "",
          ...o.people,
        ],
        q.text,
      ),
  );
}

export function filterPast(past: PastCompany[], q: Query): PastCompany[] {
  return past.filter(
    (p) =>
      (q.pastKind === "all" || p.kind === q.pastKind) &&
      match(
        [
          p.name,
          p.what,
          p.outcome,
          p.place,
          p.acquirer ?? "",
          String(p.year ?? ""),
        ],
        q.text,
      ),
  );
}

/**
 * The News tab's rows. A story about a company the directory no longer lists
 * has nowhere to open, so it is left out rather than drawn as a dead row.
 */
export function filterNews(
  stories: NewsStory[],
  q: Query,
  companyOf: (id: string) => Company | null,
): NewsStory[] {
  return stories.filter((s) => {
    const c = companyOf(s.companyId);
    if (!c) return false;
    return match(
      [c.name, ...s.items.flatMap((n) => [n.headline, n.source])],
      q.text,
    );
  });
}

export function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-4" />
      <input
        ref={input}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 pointer-coarse:h-11 w-full rounded-field border border-field-line bg-field pr-8 pl-8 text-base text-ink pointer-fine:text-sm transition-[border-color,box-shadow] outline-none placeholder:text-ink-4 focus-visible:border-brand focus-visible:ring-[3px] focus-visible:ring-brand/15 [&::-webkit-search-cancel-button]:appearance-none"
      />
      {value && (
        <button
          type="button"
          /* The button unmounts the moment the value empties, so focus goes
             back to the field rather than falling to the page. */
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
          aria-label="Clear search"
          /* 20px to look at, 28px to hit. */
          className="absolute top-1/2 right-2 grid size-5 -translate-y-1/2 place-items-center rounded-full text-ink-4 before:absolute before:-inset-1 before:content-[''] hover:bg-surface-3 hover:text-ink-2"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * A multi-select filter.
 *
 * The kit's `FilterPill` is single-select, which is the wrong shape here:
 * "Health tech or Cleantech" is a normal thing to want from a directory and
 * a radio group cannot express it. The pill shows the first choice and a
 * count rather than a truncated list — a pill that reads "Health tech, Clean…"
 * is wider than the panel and says less.
 */
export function MultiFilter<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly T[];
  value: T[];
  onChange: (value: T[]) => void;
}) {
  const summary =
    value.length === 0
      ? label
      : value.length === 1
        ? value[0]
        : `${label} · ${value.length}`;

  const toggle = (option: T) =>
    onChange(
      value.includes(option)
        ? value.filter((v) => v !== option)
        : [...value, option],
    );

  return (
    <Popover>
      <PopoverTrigger asChild>
        {/* `active`, not `pressed`: the trigger's aria-expanded is its state,
            and a toggle announcement here would be a lie. */}
        <Pill type="button" variant="brand" active={value.length > 0}>
          {summary}
          <ChevronDown className="opacity-60" />
        </Pill>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1">
        <div className="max-h-72 overflow-y-auto">
          {options.map((option) => (
            /* The row is the control — `role="checkbox"` on the button
               itself rather than a real <input> inside it. A Radix Checkbox
               here renders its own <button>, and a button inside a button is
               invalid HTML that browsers silently unnest, which takes the
               click handler with it. The box below is presentational. */
            <button
              key={option}
              type="button"
              role="checkbox"
              aria-checked={value.includes(option)}
              onClick={() => toggle(option)}
              className="flex w-full items-center gap-2 rounded-row px-2 py-1.5 text-left text-sm text-ink-2 hover:bg-surface-2"
            >
              <span
                aria-hidden
                className={cn(
                  "grid size-4 shrink-0 place-items-center rounded-[0.25rem] border transition-colors",
                  value.includes(option)
                    ? "border-brand bg-brand text-brand-ink"
                    : "border-field-line bg-surface",
                )}
              >
                {value.includes(option) && <Check className="size-3" />}
              </span>
              <span className="flex-1 truncate">{option}</span>
            </button>
          ))}
        </div>
        {value.length > 0 && (
          <>
            <Separator className="my-1" />
            <button
              type="button"
              onClick={() => onChange([])}
              className="w-full rounded-row px-2 py-1.5 text-left text-secondary text-ink-3 hover:bg-surface-2"
            >
              Clear {label.toLowerCase()}
            </button>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/**
 * The pay floor: one choice, so it closes on pick, but it is built like
 * `MultiFilter` rather than from the kit's `FilterPill`, whose larger neutral
 * pill stood out in a row of these.
 */
function PayFilter({
  value,
  onChange,
}: {
  value: number;
  onChange: (value: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = PAY_FLOORS.find((f) => f.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Pill type="button" variant="brand" active={value > 0}>
          {value > 0 && current ? current.short : "Pay"}
          <ChevronDown className="opacity-60" />
        </Pill>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1">
        <div role="radiogroup" aria-label="Minimum pay">
          {PAY_FLOORS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={f.value === value}
              onClick={() => {
                onChange(f.value);
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-row px-2 py-1.5 text-left text-sm text-ink-2 hover:bg-surface-2"
            >
              <span className="flex-1 truncate">{f.label}</span>
              {f.value === value && <Check className="size-3.5 text-ink" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** A boolean filter that is its own pill — no menu for a single yes/no. */
export function TogglePill({
  label,
  active,
  onChange,
  tone = "brand",
}: {
  label: string;
  active: boolean;
  onChange: (active: boolean) => void;
  tone?: "brand" | "hiring";
}) {
  return (
    <Pill
      type="button"
      variant={tone}
      pressed={active}
      onClick={() => onChange(!active)}
    >
      {active && <Check />}
      {label}
    </Pill>
  );
}

/**
 * The bar itself. Which pills appear depends on the tab, because a discipline
 * filter on a list of companies filters nothing and a headcount filter on a
 * list of people filters the wrong thing.
 */
export function FilterBar({
  tab,
  query,
  onQuery,
}: {
  tab: "companies" | "jobs" | "people";
  query: Query;
  onQuery: (next: Query) => void;
}) {
  const set = <K extends keyof Query>(key: K, value: Query[K]) =>
    onQuery({ ...query, [key]: value });

  const dirty = useMemo(() => isFiltered(query), [query]);

  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {tab === "jobs" && (
        <MultiFilter
          label="Discipline"
          options={DISCIPLINES}
          value={query.disciplines}
          onChange={(v) => set("disciplines", v)}
        />
      )}

      {tab === "jobs" && (
        <PayFilter value={query.minPay} onChange={(v) => set("minPay", v)} />
      )}

      <MultiFilter
        label="Industry"
        options={INDUSTRIES}
        value={query.industries}
        onChange={(v) => set("industries", v)}
      />

      <MultiFilter
        label="Size"
        options={SIZE_BANDS}
        value={query.sizes}
        onChange={(v) => set("sizes", v)}
      />

      <MultiFilter
        label="Workplace"
        options={WORKPLACES}
        value={query.workplaces}
        onChange={(v) => set("workplaces", v)}
      />

      {tab === "companies" && (
        <TogglePill
          label="Hiring"
          tone="hiring"
          active={query.hiringOnly}
          onChange={(v) => set("hiringOnly", v)}
        />
      )}

      {tab === "people" && (
        <TogglePill
          label="Open to work"
          active={query.openToOnly}
          onChange={(v) => set("openToOnly", v)}
        />
      )}

      {/* The viewport filter is a pill like any other, so it can be seen and
          removed. A map that silently filters to what is on screen is the
          reason people think a directory is empty. */}
      {query.area && (
        <TogglePill
          label="This area"
          active
          onChange={() => set("area", null)}
        />
      )}

      {dirty && (
        <button
          type="button"
          onClick={() => onQuery({ ...EMPTY_QUERY, text: query.text })}
          className="ml-auto shrink-0 text-secondary font-medium text-ink-3 underline-offset-2 hover:text-ink hover:underline"
        >
          Reset
        </button>
      )}
    </div>
  );
}
