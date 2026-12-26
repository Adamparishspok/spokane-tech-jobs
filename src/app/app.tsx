import { logoFor, orgLogoFor } from "../design/brand";
import { PortalHost } from "@kit/lib/portal-host";
import { ThemeProvider, useTheme } from "@kit/lib/theme";
import { Button, TooltipProvider } from "@kit/ui";
import { Plus } from "lucide-react";
import {
  Briefcase,
  Building2,
  History,
  Newspaper,
  Sparkles,
  Users,
} from "lucide-react";
import { MOTION, PageSwap } from "@kit/lib/motion";
import { m } from "motion/react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
} from "react";
import {
  hasAddress,
  hueFor,
  type Company,
  type Job,
  type Person,
  type PlaceKind,
} from "../domain";
import {
  FIGURES,
  ORGS,
  PAST,
  org as findOrg,
  orgPlace,
  figure as findFigure,
  pastCompany,
  isExact,
  placeOf,
  type Figure,
  type Org,
  type OrgKind,
  type PastCompany,
} from "../ecosystem";
import { newsStories } from "../news";
import { signOut, useViewer } from "../db/auth";
import { useDirectory, type Directory } from "../db/directory";
import { legendOf, MapView, type Padding, type Pin } from "../map/map-view";
import {
  fit,
  viewportBounds,
  type Camera,
  type LngLat,
} from "../map/projection";
import { HOME } from "../map/spokane";
import { AuthDialog, Unreachable } from "./auth";
import {
  BrowsePanel,
  createHoverStore,
  EcosystemStrip,
  addLabel,
  isEditorial,
  type HoverStore,
  type Tab,
} from "./browse";
import {
  AnimatePresence,
  DetailSheet,
  FilterSheet,
  ListSheet,
  MapListToggle,
  MobileMenu,
  MobileTopBar,
  MOBILE_TOP,
  useIsMobile,
  type Snap,
} from "./mobile";
import { Rail, Shell, type RailItem, plural } from "./chrome";
import {
  CompanyDetail,
  DetailPanel,
  FigureDetail,
  JobDetail,
  OrgDetail,
  PastDetail,
  PersonDetail,
} from "./detail";
import { AddCompany, EditProfile, PostJob, Suggest } from "./forms";
import { AdminDialog, useIsAdmin } from "./admin";
import { Welcome } from "./welcome";
import type { ProfileMatch } from "./matches";
import {
  EMPTY_QUERY,
  filterCompanies,
  filterFigures,
  filterJobs,
  filterNews,
  filterOrgs,
  filterPast,
  filterPeople,
  type Query,
} from "./filters";

type FormKind = "company" | "job" | "profile" | "suggest";

/**
 * Spokane Tech Jobs.
 *
 * One screen. The rail picks what the directory is showing, the panel filters
 * it, the map draws it, and the detail column reads it — and all four are
 * projections of the same two pieces of state: the `Query` and the `Selection`.
 * That is the redesign in one sentence. The comps had a list and a map that
 * knew nothing about each other, which is why eleven results could sit beside
 * two pins without anything looking wrong.
 *
 * Routes, for anyone reading or shooting this:
 *
 * | `#specimen`    | every token and primitive on one page   |
 * | `#add-company` | opens the add-company form (sign-in first) |
 * | `#post-job`    | opens the post-a-job form (sign-in first)  |
 *
 * The rows come from Postgres through `useDirectory`. That was the one change
 * this file needed when the prototype became an application: the fixture
 * imports became a hook, and every screen below carried on unmodified, because
 * none of them ever knew where a `Company[]` came from.
 */

const NAV: RailItem[] = [
  { id: "jobs", label: "Jobs", icon: <Briefcase /> },
  { id: "companies", label: "Companies", icon: <Building2 /> },
  { id: "people", label: "People", icon: <Users /> },
  { id: "news", label: "News", icon: <Newspaper /> },
  { id: "community", label: "Community", icon: <Sparkles /> },
  { id: "history", label: "History", icon: <History /> },
  /* An empty News tab reads as a broken one, so it appears once there is
     a story from the past year to show. */
].filter((t) => t.id !== "news" || newsStories().length > 0);

/* The phone's search placeholder per section. */
const SEARCH_HINT: Record<Tab, string> = {
  companies: "Search companies",
  jobs: "Search jobs",
  people: "Search people",
  news: "Search news",
  community: "Search coffee, groups, spaces",
  history: "Search exits and closures",
};

/**
 * What of the map a phone can see: below the top bar, above whichever sheet
 * is up. `fit` and the pins use this, so a selected company lands in the gap
 * rather than under a sheet.
 */
function mobilePad(detail: boolean, snap: Snap): Padding {
  const vh = window.innerHeight;
  const bottom = detail
    ? Math.round(vh * 0.68)
    : snap === "peek"
      ? 92
      : snap === "half"
        ? Math.round(vh * 0.48)
        : vh - MOBILE_TOP;
  return { top: MOBILE_TOP, left: 16, right: 16, bottom };
}

/* The kind of place a Community pin is, for the icon the map draws on the
   mark's corner. Eight organisation kinds fold into the map's four icons. */
const PLACE_OF_ORG: Record<OrgKind, PlaceKind> = {
  Investor: "organization",
  Accelerator: "organization",
  School: "organization",
  Space: "organization",
  Coworking: "coworking",
  "Coffee shop": "coffee",
  Group: "meetup",
  Event: "meetup",
};

/* The design specimen is a dev route. Loaded on demand, so the whole kit
   barrel it pulls in does not ship to every visitor. */
const Specimen = lazy(() =>
  import("../design/specimen").then((mod) => ({ default: mod.Specimen })),
);

/** What the detail column is showing. */
type Selection =
  | { kind: "company"; id: string }
  | { kind: "job"; id: string }
  | { kind: "person"; id: string }
  | { kind: "figure"; id: string }
  | { kind: "past"; id: string }
  | { kind: "org"; id: string }
  | null;

/* The panels' footprint, so `fit` and the map controls stay clear of them.
   Panel widths are 23rem and 25rem plus the gutters they sit in. */
const PANEL_PAD: Padding = { left: 384, right: 24, top: 24, bottom: 24 };
const PANEL_PAD_DETAIL: Padding = { ...PANEL_PAD, right: 424 };

export function App() {
  return (
    <ThemeProvider storageKey="spokane-tech-jobs-theme">
      <Root />
    </ThemeProvider>
  );
}

function Root() {
  const { resolved } = useTheme();

  const [route] = useState(() =>
    location.hash === "#specimen" ? "specimen" : "app",
  );

  const viewer = useViewer();
  const directory = useDirectory();
  const { company: findCompany, isHiring, jobsAt, loading, error } = directory;

  /* The first day is now a state the database can actually be in rather than a
     hash somebody types: a fresh branch with the schema applied and the seed
     not run has no companies, and every empty state below is what that looks
     like. */
  const empty = !loading && directory.companies.length === 0;

  const [authOpen, setAuthOpen] = useState(false);

  const [tab, setTab] = useState<Tab>("jobs");
  /* One query per section. A search typed on Companies is about companies:
     carried over to People it would hide everybody for no reason the People
     tab shows. Each tab keeps its own, and comes back to it. */
  const [queries, setQueries] = useState<Record<Tab, Query>>(() => ({
    companies: EMPTY_QUERY,
    jobs: EMPTY_QUERY,
    people: EMPTY_QUERY,
    news: EMPTY_QUERY,
    community: EMPTY_QUERY,
    history: EMPTY_QUERY,
  }));
  const query = queries[tab];
  const setQuery = useCallback(
    (next: Query | ((q: Query) => Query)) =>
      setQueries((all) => ({
        ...all,
        [tab]: typeof next === "function" ? next(all[tab]) : next,
      })),
    [tab],
  );
  const [selection, setSelection] = useState<Selection>(null);
  /* Hover lives outside React state; see `HoverStore`. Root never re-renders
     for it. */
  const [hover] = useState(createHoverStore);
  const [camera, setCamera] = useState<Camera>(HOME);
  /* The phone layout's own state: where the list sheet rests, and whether
     the filters sheet is open. Everything else is shared with the desktop. */
  const mobile = useIsMobile();
  const [snap, setSnap] = useState<Snap>("half");
  const [filtersOpen, setFiltersOpen] = useState(false);

  /* A detail sheet rises over the list, so the list steps down to peek while
     it is open — two handles stacked read as a bug — and returns to wherever
     it was when the detail closes. */
  const snapBeforeDetail = useRef<Snap | null>(null);
  useEffect(() => {
    if (!mobile) return;
    if (selection && snapBeforeDetail.current === null) {
      snapBeforeDetail.current = snap;
      setSnap("peek");
    } else if (!selection && snapBeforeDetail.current !== null) {
      setSnap(snapBeforeDetail.current);
      snapBeforeDetail.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, mobile]);
  const [form, setForm] = useState<FormKind | null>(null);
  const [adminOpen, setAdminOpen] = useState(false);
  const isAdmin = useIsAdmin(viewer?.id ?? null);

  /* Every write in this product needs a session, so the gate lives in one
     place: asking for a form while signed out opens sign-in instead, and the
     form is not rendered at all. Guarding inside each form would have meant
     three chances to forget. */
  const openForm = (which: FormKind) => {
    if (!viewer) {
      setAuthOpen(true);
      return;
    }
    setForm(which);
  };

  /* Deep links from the employers page. A signed-out visitor gets sign-in
     first; the effect runs again when the session arrives and opens the form
     they came for, so the link survives the detour. */
  useEffect(() => {
    const which =
      location.hash === "#add-company"
        ? "company"
        : location.hash === "#post-job"
          ? "job"
          : null;
    if (!which) return;
    if (!viewer) {
      setAuthOpen(true);
      return;
    }
    history.replaceState(null, "", location.pathname + location.search);
    setForm(which);
  }, [viewer]);

  /* The map's real box, reported by `MapView` once it has measured itself.
     Seeded with something plausible so the first `fit` before layout is not
     nonsense; every one after it is measured. */
  const mapSize = useRef({ width: 1000, height: 900 });

  /* `[]` written inline would be a new array every render, which would make
     every filter below re-run on every keystroke elsewhere in the app. */
  const { companies, jobs, people } = directory;

  /* The detail column and the rows want a company, not a maybe-company. A
     missing id here means a job whose company was filtered out from under it,
     which the callers already treat as "nothing to show". */
  const companyOf = useCallback(
    (id: string) => findCompany(id) as Company,
    [findCompany],
  );

  /* ---- the query, resolved --------------------------------------------- */

  /* Each list reads its own tab's query. */
  const shownCompanies = useMemo(
    () => filterCompanies(companies, queries.companies, isHiring),
    [companies, queries.companies, isHiring],
  );
  const shownJobs = useMemo(
    () => filterJobs(jobs, queries.jobs, companyOf),
    [jobs, queries.jobs, companyOf],
  );
  /* A figure's own profile is shown as the figure, so it is not listed
     twice. */
  const shownPeople = useMemo(
    () =>
      filterPeople(
        people.filter((p) => !p.figureId),
        queries.people,
        (id) => companyOf(id) ?? null,
      ),
    [people, queries.people, companyOf],
  );
  const shownFigures = useMemo(
    () => filterFigures(FIGURES, queries.people, (id) => findCompany(id)),
    [queries.people, findCompany],
  );
  const shownPast = useMemo(
    () => filterPast(PAST, queries.history),
    [queries.history],
  );
  const shownOrgs = useMemo(
    () => filterOrgs(ORGS, queries.community),
    [queries.community],
  );
  const shownNews = useMemo(
    () => filterNews(newsStories(), queries.news, (id) => findCompany(id)),
    [queries.news, findCompany],
  );

  /**
   * Pins.
   *
   * All three tabs resolve to company locations, because that is where the
   * places are — a job is at a company and a person works at one. What changes
   * between tabs is what the mark counts: matching roles on the Jobs tab,
   * matching people on People, open roles on Companies. A pin that always said
   * the same thing would be decoration.
   */
  const pins: Pin[] = useMemo(() => {
    if (tab === "companies") {
      return shownCompanies.filter(hasAddress).map((c) => ({
        id: c.id,
        at: { lng: c.lng, lat: c.lat },
        label: c.name,
        logo: c.logo ?? logoFor(c.id),
        hue: c.hue,
        count: jobsAt(c.id).length,
        unit: "open role",
        hiring: jobsAt(c.id).length > 0,
      }));
    }

    if (tab === "jobs") {
      const byCompany = new Map<string, number>();
      for (const job of shownJobs)
        if (hasAddress(companyOf(job.companyId)))
          byCompany.set(job.companyId, (byCompany.get(job.companyId) ?? 0) + 1);
      return [...byCompany].map(([id, count]) => {
        const c = companyOf(id);
        return {
          id: c.id,
          at: { lng: c.lng, lat: c.lat },
          label: c.name,
          logo: c.logo ?? logoFor(c.id),
          hue: c.hue,
          count,
          unit: "matching role",
          hiring: true,
        };
      });
    }

    if (tab === "news") {
      /* The companies with a story this year, counting their stories. */
      return shownNews.map((s) => {
        const c = companyOf(s.companyId);
        return {
          id: c.id,
          at: { lng: c.lng, lat: c.lat },
          label: c.name,
          logo: c.logo ?? logoFor(c.id),
          hue: c.hue,
          count: s.items.length,
          unit: "story",
          hiring: false,
        };
      });
    }

    if (tab === "community") {
      /* Only the organisations with a place of their own: a meetup that
         moves between venues has nowhere honest to put a pin. */
      return shownOrgs.flatMap((o): Pin[] => {
        const at = orgPlace(o);
        return at
          ? [
              {
                id: o.id,
                at,
                label: o.name,
                logo: orgLogoFor(o.id),
                hue: hueFor(o.name),
                place: PLACE_OF_ORG[o.kind],
                unit: "organisation",
                hiring: false,
              },
            ]
          : [];
      });
    }

    if (tab === "history") {
      return shownPast.flatMap((p) => {
        const at = isExact(p) ? placeOf(p) : null;
        return at
          ? [
              {
                id: p.id,
                at,
                label: p.name,
                logo: null,
                hue: hueFor(p.name),
                unit: "company",
                hiring: false,
                ghost: true,
              },
            ]
          : [];
      });
    }

    const byCompany = new Map<string, number>();
    /* A community figure has no address of their own; their mark is the
       company they are part of now, where that company is in the directory. */
    const pinned = (id: string | null) => {
      const c = id ? findCompany(id) : null;
      return c !== null && hasAddress(c);
    };
    for (const f of shownFigures)
      for (const id of f.companies)
        if (pinned(id)) byCompany.set(id, (byCompany.get(id) ?? 0) + 1);
    for (const person of shownPeople)
      if (person.companyId && pinned(person.companyId))
        byCompany.set(
          person.companyId,
          (byCompany.get(person.companyId) ?? 0) + 1,
        );
    return [...byCompany].map(([id, count]) => {
      const c = companyOf(id);
      return {
        id: c.id,
        at: { lng: c.lng, lat: c.lat },
        label: c.name,
        logo: c.logo ?? logoFor(c.id),
        hue: c.hue,
        count,
        unit: "person",
        /* On the People tab an orange mark would mean "hiring", which is not
           what it counts. Every mark here is the quiet one. */
        hiring: false,
      };
    });
  }, [
    tab,
    shownCompanies,
    shownJobs,
    shownPeople,
    shownFigures,
    shownPast,
    shownOrgs,
    shownNews,
    companyOf,
    findCompany,
    jobsAt,
  ]);
  const legend = useMemo(() => legendOf(pins), [pins]);

  /**
   * What the map and the list agree is highlighted.
   *
   * A job row and a person row both point at a company pin, so the id the map
   * knows is not always the id the list knows. Resolving it here is what keeps
   * the two in sync without either of them knowing about the other.
   */
  const selectedCompanyId =
    selection?.kind === "company"
      ? selection.id
      : selection?.kind === "job"
        ? (jobs.find((j) => j.id === selection.id)?.companyId ?? null)
        : selection?.kind === "person"
          ? (people.find((p) => p.id === selection.id)?.companyId ?? null)
          : selection?.kind === "figure"
            ? (findFigure(selection.id)?.companies[0] ?? null)
            : /* A History pin is the past company itself. */
              selection?.kind === "past" || selection?.kind === "org"
              ? selection.id
              : null;

  const pinOf = useCallback(
    (hovered: string | null) => {
      if (!hovered) return null;
      if (findCompany(hovered)) return hovered;
      if (pastCompany(hovered) || findOrg(hovered)) return hovered;
      const fig = findFigure(hovered);
      if (fig) return fig.companies[0] ?? null;
      const job = jobs.find((j) => j.id === hovered);
      if (job) return job.companyId;
      const person = people.find((p) => p.id === hovered);
      return person?.companyId ?? null;
    },
    [findCompany, jobs, people],
  );

  /* ---- selection ------------------------------------------------------- */

  /* Stable, so the memoised rows do not all re-render when it is passed. */
  const select = useCallback(
    (id: string) => {
      if (tab === "history" && pastCompany(id))
        return setSelection({ kind: "past", id });
      if (tab === "community" && findOrg(id))
        return setSelection({ kind: "org", id });
      if (tab === "jobs") {
        const job = jobs.find((j) => j.id === id);
        if (job) return setSelection({ kind: "job", id });
        /* A click came from the map, where a Jobs-tab pin is still a company.
           Open the company; its Jobs tab is what somebody wanted. */
        return setSelection({ kind: "company", id });
      }
      if (tab === "people") {
        if (findFigure(id)) return setSelection({ kind: "figure", id });
        const person = people.find((p) => p.id === id);
        if (person) return setSelection({ kind: "person", id });
        return setSelection({ kind: "company", id });
      }
      return setSelection({ kind: "company", id });
    },
    [tab, jobs, people],
  );

  /**
   * Opening the detail column moves the map rather than covering it.
   *
   * This is the fix for the comps' drawer, which slid over the right third of
   * the map — reliably including the pin that had just been clicked. Here the
   * camera eases so the selected pin lands in the gap between the two panels.
   */
  useEffect(() => {
    if (!selectedCompanyId) return;
    const past = pastCompany(selectedCompanyId);
    const o = findOrg(selectedCompanyId);
    const company = findCompany(selectedCompanyId);
    const c: LngLat | null =
      (company && hasAddress(company) ? company : null) ??
      (past && placeOf(past)) ??
      (o && orgPlace(o));
    if (!c) return;
    /* A single point has no extent, so `fit` would take it to the top of the
       zoom range and land on a street corner. What is wanted is the
       neighbourhood: close enough to see where the company is, far enough to
       see what it is near. Pinning both limits to one value turns `fit` into
       "recentre, with the panels accounted for", which is the whole job. */
    /* A History or Community pin often shares a spot with others — an area's
       centre, a building several organisations work from — and they only fan
       apart past the clustering zoom, so it goes all the way in. */
    const zoom =
      selection?.kind === "past" || selection?.kind === "org"
        ? 14.4
        : Math.min(Math.max(camera.zoom, 13.4), 14.4);
    const next = fit(
      [{ lng: c.lng, lat: c.lat }],
      mapSize.current,
      mobile ? mobilePad(true, snap) : PANEL_PAD_DETAIL,
      [zoom, zoom],
    );
    if (next) setCamera(next);
    // Only when the selected pin changes — not when the camera does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCompanyId]);

  /* Changing tab brings back that tab's own query and drops a selection that
     no longer has a row to sit next to. */
  const changeTab = (next: Tab) => {
    setTab(next);
    setSelection(null);
    hover.set(null);
  };

  /* The viewport filter narrows the database tabs. The editorial tabs are a
     few dozen rows, most without a street address, so it is not offered. */
  const searchArea = () =>
    setQuery((q) => ({ ...q, area: viewportBounds(camera, mapSize.current) }));

  /* Escape closes the detail column, which is the only thing on this screen
     that can be closed without hitting a target. Only when nothing above it
     took the key: a menu, a popover or a dialog closes itself first, and the
     same Escape must not also close the column behind it. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !selection || e.defaultPrevented) return;
      const active = document.activeElement;
      if (
        active?.closest(
          "[data-radix-popper-content-wrapper], [role=menu], [role=dialog][data-state]",
        )
      )
        return;
      setSelection(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selection]);

  /* Focus follows the detail column. Whatever opened it (a row, a pin) is
     remembered, and when the column closes with focus inside it, or with
     focus already dropped to the page, focus goes back there rather than
     to <body>. A close caused by moving elsewhere (a rail tab) leaves focus
     where the person put it. */
  const opener = useRef<HTMLElement | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const detailOpen = selection !== null;
  useEffect(() => {
    if (detailOpen) {
      const active = document.activeElement;
      if (
        !opener.current &&
        active instanceof HTMLElement &&
        active !== document.body
      )
        opener.current = active;
      return;
    }
    const back = opener.current;
    opener.current = null;
    const active = document.activeElement;
    const stranded =
      !active ||
      active === document.body ||
      Boolean(detailRef.current?.contains(active));
    if (back?.isConnected && stranded) back.focus();
  }, [detailOpen]);

  if (route === "specimen") {
    return (
      <div data-proto="spokane" data-theme={resolved} className="min-h-dvh">
        <Suspense fallback={null}>
          <Specimen />
        </Suspense>
      </div>
    );
  }

  /* A directory that cannot be reached is not an empty directory, and saying
     "no companies match these filters" when the truth is "the database did not
     answer" is the worst thing this screen could do. */
  if (error && companies.length === 0) {
    return (
      <div data-proto="spokane" data-theme={resolved}>
        <Unreachable message={error} onRetry={directory.refresh} />
      </div>
    );
  }

  const selected = resolve(selection, directory);

  /* The detail column's contents, the same on a desktop panel and a phone's
     sheet. Keyed by what is selected, so moving from a company to one of its
     jobs (or Back) crossfades instead of swapping in one frame. */
  const detailBody = selected && selection && (
    <PageSwap swapKey={`${selection.kind}:${selection.id}`}>
      {selected.kind === "company" && (
        <CompanyDetail
          company={selected.company}
          onSignIn={() => setAuthOpen(true)}
          onJob={(job: Job) => setSelection({ kind: "job", id: job.id })}
          onPerson={(person: Person) =>
            setSelection({ kind: "person", id: person.id })
          }
          onFigure={(f: Figure) => setSelection({ kind: "figure", id: f.id })}
          onAddSelf={() => openForm("profile")}
        />
      )}
      {selected.kind === "job" && (
        <JobDetail
          job={selected.job}
          company={selected.company}
          onSignIn={() => setAuthOpen(true)}
          onCompany={(c: Company) =>
            setSelection({ kind: "company", id: c.id })
          }
        />
      )}
      {selected.kind === "figure" && (
        <FigureDetail
          figure={selected.figure}
          onSignIn={() => setAuthOpen(true)}
          onEditProfile={() => openForm("profile")}
          onCompany={(c: Company) =>
            setSelection({ kind: "company", id: c.id })
          }
          onPast={(p: PastCompany) => setSelection({ kind: "past", id: p.id })}
          onOrg={(o: Org) => setSelection({ kind: "org", id: o.id })}
        />
      )}
      {selected.kind === "org" && (
        <OrgDetail
          org={selected.org}
          onFigure={(f: Figure) => setSelection({ kind: "figure", id: f.id })}
          onPerson={(p: Person) => setSelection({ kind: "person", id: p.id })}
        />
      )}
      {selected.kind === "past" && (
        <PastDetail
          past={selected.past}
          onCompany={(c: Company) =>
            setSelection({ kind: "company", id: c.id })
          }
          onFigure={(f: Figure) => setSelection({ kind: "figure", id: f.id })}
        />
      )}
      {selected.kind === "person" && (
        <PersonDetail
          person={selected.person}
          company={selected.company}
          onCompany={(c: Company) =>
            setSelection({ kind: "company", id: c.id })
          }
          onSignIn={() => setAuthOpen(true)}
        />
      )}
    </PageSwap>
  );
  const detailBack =
    (selected?.kind === "job" || selected?.kind === "person") &&
    selectedCompanyId
      ? () =>
          setSelection({
            kind: "company",
            id: selectedCompanyId,
          })
      : undefined;

  /* The section's one action, on the desktop panel and the phone's sheet.
     Posting a job needs a company to hang it on, so on the first day the
     Jobs tab's action is still Add company — same button, same destination
     as its empty state. The researched tabs take a tip instead of a
     listing. */
  const add = () =>
    openForm(
      tab === "jobs" && !empty
        ? "job"
        : tab === "people"
          ? "profile"
          : tab === "companies" || tab === "jobs"
            ? "company"
            : "suggest",
    );

  const browse = (variant: "panel" | "sheet") => (
    <BrowsePanel
      tab={tab}
      query={query}
      onQuery={setQuery}
      companies={shownCompanies}
      jobs={shownJobs}
      people={shownPeople}
      figures={shownFigures}
      orgs={shownOrgs}
      past={shownPast}
      news={shownNews}
      selectedId={
        selection?.kind === "company" ? selection.id : (selection?.id ?? null)
      }
      hover={hover}
      onSelect={select}
      onAdd={add}
      companyOf={companyOf}
      firstDay={empty}
      loading={loading}
      variant={variant}
    />
  );

  /* "This is me" on a match: open the entry, where its claim lives. */
  const claimMatch = (match: ProfileMatch) => {
    setForm(null);
    setSelection(
      match.kind === "figure"
        ? { kind: "figure", id: match.id }
        : { kind: "person", id: match.person.id },
    );
  };

  const signOutAndRefresh = async () => {
    await signOut();
    directory.refresh();
  };

  const shownCount = {
    companies: shownCompanies.length,
    jobs: shownJobs.length,
    people: shownPeople.length + shownFigures.length,
    news: shownNews.length,
    community: shownOrgs.length,
    history: shownPast.length,
  }[tab];
  const noun = {
    companies: "company",
    jobs: "role",
    people: "person",
    news: "company",
    community: "organisation",
    history: "company",
  }[tab];

  return (
    <div data-proto="spokane" data-theme={resolved}>
      <TooltipProvider delayDuration={250}>
        <PortalHost>
          {/* Bypass blocks: hidden until focused, the first stop on the page.
              Focus moves by hand so the URL hash, which carries the deep
              links, is left alone. */}
          {!mobile && (
            <a href="#results" className="skip-link" onClick={skipTo}>
              Skip to results
            </a>
          )}
          <a href="#map" className="skip-link" onClick={skipTo}>
            Skip to map
          </a>
          <Shell>
            {!mobile && (
              <Rail
                items={NAV}
                active={tab}
                onNavigate={(id) => changeTab(id as Tab)}
                onAccount={() => setForm("profile")}
                onAdmin={isAdmin ? () => setAdminOpen(true) : undefined}
                viewer={viewer}
                onSignIn={() => setAuthOpen(true)}
                onSignOut={signOutAndRefresh}
              />
            )}

            {/* The map is the page. The panels sit on it in a padded grid
                rather than beside it, which is what keeps the city visible
                between them; the comps' panel was flush to the window edge
                and the map started underneath it.

                The panels come first in the DOM and the map last. The layout
                is absolute, so nothing moves on screen, but the tab order now
                reaches search and the list before it crosses every pin. */}
            <main id="main" className="relative min-w-0 flex-1">
              {mobile ? (
                <>
                  <MobileTopBar
                    query={query}
                    onQuery={setQuery}
                    placeholder={SEARCH_HINT[tab]}
                    sections={NAV}
                    tab={tab}
                    onTab={changeTab}
                    onFilters={() => setFiltersOpen(true)}
                    showFilters={
                      tab !== "news" && !(empty && !isEditorial(tab))
                    }
                    menu={
                      <MobileMenu
                        viewer={viewer}
                        onSignIn={() => setAuthOpen(true)}
                        onAccount={() => setForm("profile")}
                        onAdmin={isAdmin ? () => setAdminOpen(true) : undefined}
                        onSignOut={signOutAndRefresh}
                      />
                    }
                  />
                  <ListSheet
                    snap={snap}
                    onSnap={setSnap}
                    title={
                      loading
                        ? "Loading…"
                        : `${shownCount} ${plural(noun, shownCount)}`
                    }
                    action={
                      <Button size="sm" variant="accent" onClick={add}>
                        <Plus />
                        {addLabel(tab, empty && !isEditorial(tab))}
                      </Button>
                    }
                  >
                    {browse("sheet")}
                  </ListSheet>
                  {!selected && <MapListToggle snap={snap} onSnap={setSnap} />}
                  <AnimatePresence>
                    {selected && (
                      <DetailSheet
                        key="detail"
                        onClose={() => setSelection(null)}
                        onBack={detailBack}
                      >
                        {detailBody}
                      </DetailSheet>
                    )}
                  </AnimatePresence>
                  <FilterSheet
                    open={filtersOpen}
                    onClose={() => setFiltersOpen(false)}
                    tab={tab}
                    query={query}
                    onQuery={setQuery}
                    count={shownCount}
                    noun={noun}
                    legend={legend}
                  />
                </>
              ) : (
                <div className="pointer-events-none absolute inset-0 z-10 flex gap-4 p-4">
                  {browse("panel")}

                  <div className="flex flex-1 flex-col items-center">
                    {!empty && !loading && (
                      <EcosystemStrip
                        companies={companies}
                        jobs={jobs}
                        onTab={changeTab}
                      />
                    )}
                  </div>

                  {/* The column slides a few pixels in from its own edge and
                      leaves faster than it came, the same rhythm as the
                      phone's sheet. */}
                  <AnimatePresence>
                    {selected && (
                      <m.div
                        key="detail"
                        ref={detailRef}
                        className="flex shrink-0"
                        initial={{ opacity: 0, x: MOTION.travel }}
                        animate={{
                          opacity: 1,
                          x: 0,
                          transition: {
                            duration: MOTION.enter,
                            ease: MOTION.ease,
                          },
                        }}
                        exit={{
                          opacity: 0,
                          x: MOTION.travel,
                          transition: { duration: MOTION.exit, ease: "easeIn" },
                        }}
                      >
                        <DetailPanel
                          onClose={() => setSelection(null)}
                          onBack={detailBack}
                        >
                          {detailBody}
                        </DetailPanel>
                      </m.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              {/* The skip link's second target. Focus lands here, and the next
                  Tab enters the map itself. */}
              <div
                id="map"
                tabIndex={-1}
                className="absolute inset-0 outline-none"
              >
                <HoverMap
                  className="absolute inset-0"
                  hover={hover}
                  pinOf={pinOf}
                  pins={pins}
                  camera={camera}
                  onCamera={(next) => {
                    setCamera(next);
                    /* Once the map has moved by hand, a viewport filter that is
                       still armed is describing somewhere else. */
                    if (query.area) setQuery((q) => ({ ...q, area: null }));
                  }}
                  selectedId={selectedCompanyId}
                  onSelect={select}
                  padding={
                    mobile
                      ? mobilePad(Boolean(selection), snap)
                      : selection
                        ? PANEL_PAD_DETAIL
                        : PANEL_PAD
                  }
                  compact={mobile}
                  theme={resolved}
                  onSearchArea={
                    isEditorial(tab) || tab === "news" ? undefined : searchArea
                  }
                  areaSearched={query.area !== null}
                  /* The strip sits in the same top-centre slot; 44px of pill
                     plus a 12px gap puts "Search this area" under it. */
                  topInset={mobile ? MOBILE_TOP - 8 : empty ? 0 : 56}
                  onSize={(size) => (mapSize.current = size)}
                />
              </div>
            </main>
          </Shell>

          <AddCompany
            open={form === "company"}
            onOpenChange={(open) => setForm(open ? "company" : null)}
          />
          <PostJob
            open={form === "job"}
            onOpenChange={(open) => setForm(open ? "job" : null)}
          />
          <EditProfile
            open={form === "profile"}
            onOpenChange={(open) => setForm(open ? "profile" : null)}
            onClaim={claimMatch}
          />
          <Suggest
            open={form === "suggest"}
            onOpenChange={(open) => setForm(open ? "suggest" : null)}
            tab={tab}
          />
          <AuthDialog
            open={authOpen}
            onOpenChange={setAuthOpen}
            onClaim={claimMatch}
          />
          {isAdmin && (
            <AdminDialog open={adminOpen} onOpenChange={setAdminOpen} />
          )}
          <Welcome companies={companies.length} jobs={jobs.length} />
        </PortalHost>
      </TooltipProvider>
    </div>
  );
}

/** Move focus to a skip link's target without touching the URL. */
function skipTo(e: React.MouseEvent<HTMLAnchorElement>) {
  const id = e.currentTarget.hash.slice(1);
  const target = document.getElementById(id);
  if (!target) return;
  e.preventDefault();
  target.focus();
}

/**
 * The map, subscribed to the hover store on its own.
 *
 * Root does not hold hover, so a row's mouseenter re-renders this wrapper
 * and the map rather than the whole app. `pinOf` resolves a hovered row
 * (a job, a person) to the pin it belongs to.
 */
function HoverMap({
  hover,
  pinOf,
  ...props
}: Omit<ComponentProps<typeof MapView>, "hoveredId" | "onHover"> & {
  hover: HoverStore;
  pinOf: (id: string | null) => string | null;
}) {
  const hoveredId = useSyncExternalStore(hover.subscribe, () =>
    pinOf(hover.get()),
  );
  return <MapView {...props} hoveredId={hoveredId} onHover={hover.set} />;
}

/**
 * Turn a selection into the records the detail column needs, or nothing.
 *
 * "Or nothing" is load-bearing now in a way it was not against a fixture: a
 * selected row can genuinely disappear between renders — a listing expires, a
 * refresh drops it — and the column has to close rather than throw.
 */
function resolve(selection: Selection, d: Directory) {
  if (!selection) return null;

  if (selection.kind === "company") {
    const company = d.company(selection.id);
    return company ? ({ kind: "company", company } as const) : null;
  }

  if (selection.kind === "job") {
    const job = d.jobs.find((j) => j.id === selection.id);
    const company = job && d.company(job.companyId);
    if (!job || !company) return null;
    return { kind: "job", job, company } as const;
  }

  if (selection.kind === "figure") {
    const figure = findFigure(selection.id);
    return figure ? ({ kind: "figure", figure } as const) : null;
  }

  if (selection.kind === "org") {
    const o = findOrg(selection.id);
    return o ? ({ kind: "org", org: o } as const) : null;
  }

  if (selection.kind === "past") {
    const past = pastCompany(selection.id);
    return past ? ({ kind: "past", past } as const) : null;
  }

  const person = d.people.find((p) => p.id === selection.id);
  if (!person) return null;
  return {
    kind: "person",
    person,
    company: person.companyId ? d.company(person.companyId) : null,
  } as const;
}
