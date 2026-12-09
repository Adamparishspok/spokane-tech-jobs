import { cn } from "@kit/lib/cn";
import { useTheme } from "@kit/lib/theme";
import { DUR } from "@kit/lib/motion";
import {
  Button,
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuTrigger,
  Segmented,
} from "@kit/ui";
import {
  ChevronLeft,
  List,
  Map as MapIcon,
  Menu as MenuIcon,
  Monitor,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
  X,
} from "lucide-react";
import {
  animate,
  AnimatePresence,
  m,
  useDragControls,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { Viewer } from "../db/auth";
import { DISCIPLINES, INDUSTRIES, SIZE_BANDS, WORKPLACES } from "../domain";
import { ORG_KINDS } from "../ecosystem";
import type { RailItem } from "./chrome";
import { DISCORD_INVITE, GITHUB_URL, plural } from "./chrome";
import { EMPTY_QUERY, PAY_FLOORS, isFiltered, type Query } from "./filters";
import { WEEKLY_EMAIL, WeeklyEmail } from "./forms";
import type { Tab } from "./browse";
import { MapKey, type MapLegend } from "../map/map-view";

/**
 * The phone layout, in the shape people already know from Airbnb: the map is
 * the page, the list is a sheet over it that can be pulled up or pushed down,
 * and one floating button flips between the two.
 *
 * Nothing here holds directory state. The query, the selection and the tab are
 * the same ones the desktop layout reads; this file only arranges them for a
 * thumb.
 */

/** Below this width the desktop's three columns do not fit. */
const MOBILE = "(max-width: 767px)";

export function useIsMobile() {
  const [mobile, setMobile] = useState(
    () => typeof window !== "undefined" && window.matchMedia(MOBILE).matches,
  );
  useEffect(() => {
    const q = window.matchMedia(MOBILE);
    const on = () => setMobile(q.matches);
    q.addEventListener("change", on);
    return () => q.removeEventListener("change", on);
  }, []);
  return mobile;
}

/** The top bar's height: search row plus section chips, and the notch. */
export const MOBILE_TOP = 124;

/* ---- top bar -------------------------------------------------------------- */

export function MobileTopBar({
  query,
  onQuery,
  placeholder,
  sections,
  tab,
  onTab,
  onFilters,
  showFilters,
  menu,
}: {
  query: Query;
  onQuery: (q: Query) => void;
  placeholder: string;
  sections: RailItem[];
  tab: Tab;
  onTab: (tab: Tab) => void;
  onFilters: () => void;
  showFilters: boolean;
  menu: ReactNode;
}) {
  const active = activeFilters(query);
  const searchRef = useRef<HTMLInputElement>(null);
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 z-30"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      {/* A wash of the ground colour behind the controls, so pins and street
          labels do not show through the gaps between them. A gradient, so
          the map still reads as running under the bar. */}
      <div
        className="absolute inset-x-0 top-0 -z-10 h-[calc(100%+1.5rem)] bg-gradient-to-b from-ground/85 via-ground/50 to-transparent"
        aria-hidden
      />
      <div className="pointer-events-auto flex items-center gap-2 px-3 pt-3">
        {/* 16px text: anything smaller and iOS zooms the page on focus. */}
        <label className="glass flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full border px-4 shadow-[var(--shadow-card)] has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand">
          <Search className="size-4 shrink-0 text-ink-3" />
          <input
            ref={searchRef}
            type="search"
            value={query.text}
            onChange={(e) => onQuery({ ...query, text: e.target.value })}
            placeholder={placeholder}
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink-4"
            aria-label="Search"
          />
          {query.text && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                onQuery({ ...query, text: "" });
                /* The button unmounts with the text; keep focus in the field. */
                searchRef.current?.focus();
              }}
              className="-mr-3 grid size-11 shrink-0 place-items-center rounded-full text-ink-3"
            >
              <X className="size-4" />
            </button>
          )}
        </label>
        {showFilters && (
          <button
            type="button"
            onClick={onFilters}
            aria-label={active ? `Filters, ${active} on` : "Filters"}
            className="glass relative grid size-12 shrink-0 place-items-center rounded-full border text-ink shadow-[var(--shadow-card)]"
          >
            <SlidersHorizontal className="size-[1.125rem]" />
            {active > 0 && (
              <span className="num absolute -top-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-ink text-label font-semibold text-ground">
                {active}
              </span>
            )}
          </button>
        )}
        {menu}
      </div>

      {/* The sections, as a row of chips the thumb can swipe — the rail's
          job on a desktop, and Airbnb's category bar on a phone. */}
      <nav
        aria-label="Sections"
        className="pointer-events-auto mt-2 flex gap-2 overflow-x-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onTab(s.id as Tab)}
            aria-current={s.id === tab ? "page" : undefined}
            className={cn(
              "flex h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium shadow-[var(--shadow-card)] transition-colors [&_svg]:size-4",
              s.id === tab
                ? "border-ink bg-ink text-ground"
                : "glass text-ink-2",
            )}
          >
            {s.icon}
            {s.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

/** How many filters are on, for the badge. Text search is not a filter. */
function activeFilters(q: Query) {
  return (
    q.industries.length +
    q.sizes.length +
    q.workplaces.length +
    q.disciplines.length +
    q.orgKinds.length +
    (q.hiringOnly ? 1 : 0) +
    (q.openToOnly ? 1 : 0) +
    (q.pastKind !== "all" ? 1 : 0) +
    (q.area ? 1 : 0)
  );
}

/* ---- the list sheet ------------------------------------------------------- */

export type Snap = "peek" | "half" | "full";

/**
 * The list, as a sheet over the map.
 *
 * Three resting places: peeking (a handle and a count, the map is the page),
 * half (both), and full (the list is the page, under the top bar). The handle
 * drags it; a fling carries it to the next stop; the floating button jumps
 * between the ends. The list inside is always exactly as tall as the part of
 * the sheet on screen, so it scrolls to its last row at any height.
 */
export function ListSheet({
  snap,
  onSnap,
  title,
  action,
  children,
}: {
  snap: Snap;
  onSnap: (snap: Snap) => void;
  title: ReactNode;
  /** The section's Add, the same one the desktop panel's header has. */
  action?: ReactNode;
  children: ReactNode;
}) {
  const [vh, setVh] = useState(() => window.innerHeight);
  useEffect(() => {
    const on = () => setVh(window.innerHeight);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  const stops: Record<Snap, number> = {
    full: MOBILE_TOP,
    half: Math.round(vh * 0.52),
    peek: vh - PEEK,
  };
  const y = useMotionValue(stops[snap]);
  const height = useTransform(y, (v) => vh - v);
  const drag = useDragControls();
  /* `animate()` is imperative, so MotionConfig does not reach it: with
     reduced motion the sheet jumps to its stop instead of springing. */
  const reduce = useReducedMotion();
  const spring = reduce ? INSTANT : SPRING;

  useEffect(() => {
    const ctl = animate(y, stops[snap], spring);
    return () => ctl.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, vh, reduce]);

  return (
    <m.section
      aria-label="Results"
      className="glass fixed inset-x-0 top-0 z-20 flex flex-col glass-sheet overflow-hidden rounded-t-panel border-t"
      style={{ y, height }}
      drag="y"
      dragListener={false}
      dragControls={drag}
      dragConstraints={{ top: stops.full, bottom: stops.peek }}
      dragElastic={0.06}
      dragMomentum={false}
      onDragEnd={(_, info) => {
        /* Where it would come to rest if the fling carried on — so a quick
           flick goes to the next stop, not back to where it started. */
        const target = y.get() + info.velocity.y * 0.18;
        const order: Snap[] = ["full", "half", "peek"];
        const next = order.reduce((best, s) =>
          Math.abs(stops[s] - target) < Math.abs(stops[best] - target)
            ? s
            : best,
        );
        if (next === snap) animate(y, stops[next], spring);
        else onSnap(next);
      }}
    >
      <div
        className="shrink-0 cursor-grab touch-none px-4 pt-2.5 pb-2 active:cursor-grabbing"
        onPointerDown={(e) => drag.start(e)}
      >
        <div
          className="mx-auto h-1.5 w-10 rounded-full bg-line-3"
          aria-hidden
        />
        <div className="mt-1.5 flex items-center gap-2 pl-1">
          {/* The count is also the toggle: tapping it raises or lowers the
              sheet, the same as the handle. */}
          <button
            type="button"
            onClick={() => onSnap(snap === "peek" ? "half" : "peek")}
            aria-expanded={snap !== "peek"}
            className="min-h-11 min-w-0 flex-1 truncate text-left text-base font-semibold text-ink"
          >
            {title}
          </button>
          {/* Not a drag start: a press on the button is a press. */}
          <div onPointerDown={(e) => e.stopPropagation()}>{action}</div>
        </div>
      </div>
      {/* Peeking, the rows sit below the screen's edge: keep Tab out of them. */}
      <div className="flex min-h-0 flex-1 flex-col" inert={snap === "peek"}>
        {children}
      </div>
    </m.section>
  );
}

/** How much of the sheet shows when it is peeking: the handle and the count. */
const PEEK = 88;
const SPRING = { type: "spring", stiffness: 420, damping: 42 } as const;
const INSTANT = { duration: 0 } as const;
/** Reduced motion: sheets fade in place rather than travel. */
const FADE = { duration: DUR.pop, ease: "easeOut" } as const;

/** The floating switch between the map and the list. */
export function MapListToggle({
  snap,
  onSnap,
}: {
  snap: Snap;
  onSnap: (snap: Snap) => void;
}) {
  const showingList = snap === "full";
  /* Half way, the map and the list are both on screen already, and the
     pill would sit on top of the rows. */
  if (snap === "half") return null;
  return (
    <button
      type="button"
      onClick={() => onSnap(showingList ? "peek" : "full")}
      className="fixed left-1/2 z-30 flex h-11 -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-5 text-sm font-semibold text-ground shadow-[var(--shadow-pop)] transition-transform active:scale-95"
      style={{
        bottom: showingList
          ? "calc(20px + env(safe-area-inset-bottom))"
          : `calc(${PEEK + 14}px + env(safe-area-inset-bottom))`,
      }}
    >
      {showingList ? (
        <>
          Map <MapIcon className="size-4" />
        </>
      ) : (
        <>
          List <List className="size-4" />
        </>
      )}
    </button>
  );
}

/* ---- modal sheets -------------------------------------------------------- */

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const OPEN_SHEETS: HTMLElement[] = [];

/**
 * Make everything outside `sheet` inert: each sibling of the sheet and of
 * every ancestor up to <body>. A trap on Tab alone leaves the page behind
 * reachable by a screen reader's virtual cursor and by a tap that lands
 * beside the sheet; `inert` takes it out of all three. Returns the undo,
 * which touches only the elements this call changed, so a filter sheet
 * opened over a detail sheet hands the page back to that sheet on close.
 */
function inertOutside(sheet: HTMLElement): () => void {
  const changed: HTMLElement[] = [];
  for (
    let el: HTMLElement | null = sheet;
    el && el !== document.body;
    el = el.parentElement
  ) {
    for (const sib of Array.from(el.parentElement?.children ?? [])) {
      if (sib === el || !(sib instanceof HTMLElement) || sib.inert) continue;
      if (sib.tagName === "SCRIPT" || sib.tagName === "STYLE") continue;
      sib.inert = true;
      changed.push(sib);
    }
  }
  return () => {
    for (const el of changed) el.inert = false;
  };
}

/**
 * What makes a sheet a dialog rather than a panel that says it is one: focus
 * moves in when it opens, the page behind goes inert, Tab stays inside it,
 * Escape closes it, and focus goes back to whatever opened it when it closes. The sheets animate with motion,
 * so this is done here rather than through Radix Dialog's own mount timing.
 */
function useSheetFocus(
  ref: RefObject<HTMLElement | null>,
  onClose: () => void,
) {
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const sheet = ref.current;
    if (!sheet) return undefined;
    const opener =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const release = inertOutside(sheet);
    sheet.focus({ preventScroll: true });
    OPEN_SHEETS.push(sheet);

    const onKey = (e: KeyboardEvent) => {
      /* Filters can open over a detail sheet: only the top one answers. */
      if (OPEN_SHEETS[OPEN_SHEETS.length - 1] !== sheet) return;
      if (e.key === "Escape") {
        /* Marked handled, so the app's own Escape does not act on it too. */
        e.preventDefault();
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = Array.from(
        sheet.querySelectorAll<HTMLElement>(FOCUSABLE),
      ).filter((el) => !el.closest("[inert]") && el.offsetParent !== null);
      if (items.length === 0) {
        e.preventDefault();
        sheet.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const at = document.activeElement;
      if (e.shiftKey && (at === first || at === sheet)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && at === last) {
        e.preventDefault();
        first.focus();
      } else if (!sheet.contains(at)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      OPEN_SHEETS.splice(OPEN_SHEETS.indexOf(sheet), 1);
      /* Before the focus move: the opener is behind the sheet, so it is
         inert until this runs. */
      release();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [ref]);
}

/* ---- detail sheet --------------------------------------------------------- */

/**
 * A company, job or person, as a sheet over the map: tall enough to read,
 * short enough that its pin stays in view above it. Drag the handle down or
 * tap the cross to close.
 */
export function DetailSheet({
  children,
  onClose,
  onBack,
}: {
  children: ReactNode;
  onClose: () => void;
  onBack?: (() => void) | undefined;
}) {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  useSheetFocus(ref, onClose);
  return (
    <m.section
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label="Details"
      tabIndex={-1}
      className="glass fixed inset-x-0 bottom-0 z-40 flex h-[68dvh] flex-col glass-sheet rounded-t-panel border-t outline-none"
      initial={reduce ? { opacity: 0 } : { y: "100%" }}
      animate={reduce ? { opacity: 1 } : { y: 0 }}
      exit={reduce ? { opacity: 0 } : { y: "100%" }}
      transition={reduce ? FADE : SPRING}
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0, bottom: 0.6 }}
      onDragEnd={(_, info) => {
        if (info.offset.y > 120 || info.velocity.y > 600) onClose();
      }}
    >
      {/* The handle sits in the same row as Back and Close rather than above
          it, so the title starts right under the controls instead of two
          rows down. */}
      <div className="relative shrink-0 touch-none">
        <div
          className="absolute top-2 left-1/2 h-1.5 w-10 -translate-x-1/2 rounded-full bg-line-3"
          aria-hidden
        />
        <div className="flex items-center gap-1 px-2 pt-2">
          {onBack && (
            <Button variant="ghost" className="h-11 px-3" onClick={onBack}>
              <ChevronLeft />
              Back
            </Button>
          )}
          <div className="flex-1" />
          <Button
            variant="ghost"
            size="icon"
            className="size-11"
            onClick={onClose}
            aria-label="Close"
          >
            <X />
          </Button>
        </div>
      </div>
      <div
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
        /* The body scrolls; only the handle drags the sheet. */
        onPointerDownCapture={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </m.section>
  );
}

export { AnimatePresence };

/* ---- filters sheet -------------------------------------------------------- */

/**
 * Filters, the way a phone does them: one full-screen sheet, every option a
 * chip you can see without opening anything, and a button that says how many
 * results you are about to get.
 */
export function FilterSheet({
  open,
  onClose,
  tab,
  query,
  onQuery,
  count,
  noun,
  legend,
}: {
  open: boolean;
  onClose: () => void;
  tab: Tab;
  query: Query;
  onQuery: (q: Query) => void;
  count: number;
  noun: string;
  /** The map's key. The map hides its own on a phone, so it lives here. */
  legend: MapLegend;
}) {
  return (
    <AnimatePresence>
      {open && (
        <FilterSheetBody
          onClose={onClose}
          tab={tab}
          query={query}
          onQuery={onQuery}
          count={count}
          noun={noun}
          legend={legend}
        />
      )}
    </AnimatePresence>
  );
}

/** The open sheet: its own component, so focus moves in on mount and back out
    on unmount, in step with AnimatePresence. */
function FilterSheetBody({
  onClose,
  tab,
  query,
  onQuery,
  count,
  noun,
  legend,
}: Omit<Parameters<typeof FilterSheet>[0], "open">) {
  const set = <K extends keyof Query>(key: K, value: Query[K]) =>
    onQuery({ ...query, [key]: value });
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  useSheetFocus(ref, onClose);

  return (
    <m.div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby="filter-sheet-title"
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-ground outline-none"
      initial={reduce ? { opacity: 0 } : { y: "100%" }}
      animate={reduce ? { opacity: 1 } : { y: 0 }}
      exit={reduce ? { opacity: 0 } : { y: "100%" }}
      transition={reduce ? FADE : SPRING}
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <header className="flex shrink-0 items-center border-b border-line px-2 py-2">
        <Button
          variant="ghost"
          size="icon"
          className="size-11"
          onClick={onClose}
          aria-label="Close filters"
        >
          <X />
        </Button>
        <h2
          id="filter-sheet-title"
          className="flex-1 text-center text-base font-semibold text-ink"
        >
          Filters
        </h2>
        <div className="size-11" />
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
        {tab === "community" && (
          <Chips
            title="Type"
            options={ORG_KINDS}
            value={query.orgKinds}
            onChange={(v) => set("orgKinds", v)}
          />
        )}
        {tab === "history" && (
          <section className="border-b border-line py-5">
            <h3 className="mb-3 text-base font-semibold text-ink">Show</h3>
            <Segmented
              className="w-full"
              aria-label="Exits or closures"
              value={query.pastKind}
              onChange={(v) => set("pastKind", v)}
              items={[
                { value: "all", label: "All" },
                { value: "exited", label: "Exits" },
                { value: "closed", label: "Graveyard" },
                { value: "unknown", label: "Unknown" },
              ]}
            />
          </section>
        )}
        {(tab === "companies" || tab === "jobs" || tab === "people") && (
          <>
            {tab === "companies" && (
              <Toggle
                title="Hiring now"
                detail="Only companies with an open role"
                on={query.hiringOnly}
                onChange={(v) => set("hiringOnly", v)}
              />
            )}
            {tab === "people" && (
              <Toggle
                title="Open to work"
                detail="Only people who said they're looking"
                on={query.openToOnly}
                onChange={(v) => set("openToOnly", v)}
              />
            )}
            {tab === "jobs" && (
              <Chips
                title="Discipline"
                options={DISCIPLINES}
                value={query.disciplines}
                onChange={(v) => set("disciplines", v)}
              />
            )}
            {tab === "jobs" && (
              <section className="border-b border-line py-5">
                <h3 className="text-base font-semibold text-ink">Pay</h3>
                <p className="mt-0.5 mb-3 text-sm text-ink-3">
                  Hourly roles count at 40 hours a week
                </p>
                <Segmented
                  className="w-full"
                  aria-label="Minimum pay"
                  value={String(query.minPay)}
                  onChange={(v) => set("minPay", Number(v))}
                  items={PAY_FLOORS.map((f) => ({
                    value: String(f.value),
                    label: f.short,
                  }))}
                />
              </section>
            )}
            <Chips
              title="Industry"
              options={INDUSTRIES}
              value={query.industries}
              onChange={(v) => set("industries", v)}
            />
            <Chips
              title="Company size"
              options={SIZE_BANDS}
              value={query.sizes}
              onChange={(v) => set("sizes", v)}
            />
            <Chips
              title="Workplace"
              options={WORKPLACES}
              value={query.workplaces}
              onChange={(v) => set("workplaces", v)}
            />
          </>
        )}
        {query.area && (
          <Toggle
            title="This map area only"
            detail="Set by “Search this area”"
            on
            onChange={() => set("area", null)}
          />
        )}
        {(legend.hiring || legend.ghost || legend.places.length > 0) && (
          <section className="py-5">
            <h3 className="mb-3 text-base font-semibold text-ink">Map key</h3>
            <MapKey
              legend={legend}
              className="flex-col items-start gap-y-2.5 text-secondary text-ink-2"
            />
          </section>
        )}
      </div>

      <footer
        className="flex shrink-0 items-center justify-between gap-3 border-t border-line px-4 pt-3"
        style={{
          paddingBottom: "calc(12px + env(safe-area-inset-bottom))",
        }}
      >
        <button
          type="button"
          onClick={() => onQuery({ ...EMPTY_QUERY, text: query.text })}
          disabled={!isFiltered({ ...query, text: "" })}
          className="h-12 px-1 text-base font-semibold text-ink underline underline-offset-4 disabled:text-ink-faint disabled:no-underline"
        >
          Clear all
        </button>
        <Button
          size="lg"
          variant="accent"
          onClick={onClose}
          className="h-12 px-6 text-base"
        >
          Show <span className="num">{count}</span> {plural(noun, count)}
        </Button>
      </footer>
    </m.div>
  );
}

function Chips<T extends string>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: readonly T[];
  value: T[];
  onChange: (v: T[]) => void;
}) {
  return (
    <section className="border-b border-line py-5">
      <h3 className="mb-3 text-base font-semibold text-ink">{title}</h3>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={on}
              onClick={() =>
                onChange(on ? value.filter((v) => v !== o) : [...value, o])
              }
              className={cn(
                "min-h-11 rounded-full border px-4 text-sm font-medium transition-colors",
                on
                  ? "border-ink bg-ink text-ground"
                  : "border-line-2 bg-surface text-ink-2 active:bg-surface-2",
              )}
            >
              {o}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Toggle({
  title,
  detail,
  on,
  onChange,
}: {
  title: string;
  detail: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <section className="flex items-center gap-4 border-b border-line py-5">
      <div className="flex-1">
        <h3 className="text-base font-semibold text-ink">{title}</h3>
        <p className="text-sm text-ink-3">{detail}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={title}
        onClick={() => onChange(!on)}
        className={cn(
          /* 32px tall to look like a switch; the ::before makes it 44px to a thumb. */
          "relative h-8 w-13 shrink-0 rounded-full transition-colors before:absolute before:-inset-y-1.5 before:-inset-x-0 before:content-['']",
          on ? "bg-ink" : "bg-line-3",
        )}
      >
        <span
          className={cn(
            "absolute top-1 left-1 size-6 rounded-full bg-solid shadow transition-transform",
            on && "translate-x-5",
          )}
        />
      </button>
    </section>
  );
}

/* ---- menu ----------------------------------------------------------------- */

/** The rail's account, theme and site links, behind one button. */
export function MobileMenu({
  viewer,
  onSignIn,
  onAccount,
  onAdmin,
  onSignOut,
}: {
  viewer: Viewer | null;
  onSignIn: () => void;
  onAccount: () => void;
  onAdmin?: (() => void) | undefined;
  onSignOut: () => void;
}) {
  const { setTheme } = useTheme();
  const [weekly, setWeekly] = useState(false);
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <button
            type="button"
            aria-label="Menu"
            className="glass grid size-12 shrink-0 place-items-center rounded-full border text-ink shadow-[var(--shadow-card)]"
          >
            <MenuIcon className="size-[1.125rem]" />
          </button>
        </MenuTrigger>
        {/* Scrolls when a short landscape screen cannot show every item, and
            each item is a 44px row. */}
        <MenuContent
          align="end"
          className="max-h-(--radix-dropdown-menu-content-available-height) min-w-56 overflow-y-auto **:data-[slot=menu-item]:min-h-11"
        >
          {viewer ? (
            <>
              <MenuLabel>{viewer.email}</MenuLabel>
              <MenuItem onSelect={onAccount}>Your profile</MenuItem>
              {onAdmin && <MenuItem onSelect={onAdmin}>Review queue</MenuItem>}
              <MenuItem onSelect={onSignOut}>Sign out</MenuItem>
            </>
          ) : (
            <MenuItem onSelect={onSignIn}>Sign in</MenuItem>
          )}
          <MenuSeparator />
          <MenuItem onSelect={() => setTheme("light")}>
            <Sun /> Light
          </MenuItem>
          <MenuItem onSelect={() => setTheme("dark")}>
            <Moon /> Dark
          </MenuItem>
          <MenuItem onSelect={() => setTheme("system")}>
            <Monitor /> System
          </MenuItem>
          <MenuSeparator />
          <MenuItem asChild>
            <a href="/about/">About this site</a>
          </MenuItem>
          <MenuItem asChild>
            <a href="/employers/">For employers</a>
          </MenuItem>
          <MenuItem asChild>
            <a href={DISCORD_INVITE} target="_blank" rel="noopener noreferrer">
              Join the Spokane Tech Discord
            </a>
          </MenuItem>
          {WEEKLY_EMAIL && (
            <MenuItem onSelect={() => setWeekly(true)}>
              Get the weekly email
            </MenuItem>
          )}
          <MenuItem asChild>
            <a href="/terms/">Terms of Use</a>
          </MenuItem>
          <MenuItem asChild>
            <a href="/privacy/">Privacy Policy</a>
          </MenuItem>
          <MenuItem asChild>
            <a href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
              Source on GitHub
            </a>
          </MenuItem>
        </MenuContent>
      </Menu>
      <WeeklyEmail open={weekly} onOpenChange={setWeekly} />
    </>
  );
}
