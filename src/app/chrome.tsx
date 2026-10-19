import { cn } from "@kit/lib/cn";
import { useTheme } from "@kit/lib/theme";
import {
  Button,
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  MenuTrigger,
} from "@kit/ui";
import {
  Briefcase,
  Building2,
  Info,
  LogIn,
  MapPin,
  Monitor,
  Moon,
  SearchX,
  Sun,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import type { Viewer } from "../db/auth";
import { Monogram, Pine } from "../design/brand";
import { WEEKLY_EMAIL, WeeklyEmail } from "./forms";

/**
 * The shell.
 *
 * The comps stacked three navigations on one screen: an icon rail down the
 * left, a floating logo tile, and two buttons sitting above the panel — none
 * of which shared an edge with anything, and all of which sat directly on
 * satellite imagery. There is one navigation here. The rail carries the three
 * things the directory is made of and nothing else; the actions live in the
 * panel header, where they are next to the thing they act on.
 */

export type RailItem = {
  id: string;
  label: string;
  icon: ReactNode;
  /** The count beside a nav item. Always derived from the data it labels. */
  count?: number;
};

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-dvh w-full overflow-hidden bg-ground">
      {children}
    </div>
  );
}

export function Rail({
  items,
  active,
  onNavigate,
  onAccount,
  onAdmin,
  viewer,
  onSignIn,
  onSignOut,
}: {
  items: RailItem[];
  active: string;
  onNavigate: (id: string) => void;
  onAccount: () => void;
  /** Only for an account in the admins table. */
  onAdmin?: () => void;
  /** Null when signed out, which is a normal way to use this product. */
  viewer: Viewer | null;
  onSignIn: () => void;
  onSignOut: () => void;
}) {
  return (
    <nav
      aria-label="Sections"
      className="glass z-30 flex w-16 shrink-0 flex-col items-center gap-1 border-r py-3"
    >
      <button
        type="button"
        onClick={() => onNavigate(items[0].id)}
        className="mb-2 grid size-10 place-items-center rounded-field text-brand transition-colors hover:bg-brand-faint"
        aria-label="Spokane Tech Jobs home"
      >
        <Pine className="size-[1.375rem]" />
      </button>

      {items.map((item) => (
        <Tooltip key={item.id}>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={() => onNavigate(item.id)}
              /* The tooltip is not an accessible name — it is a hover
                 affordance. An icon button needs its own label or it reads as
                 "button" and nothing else. */
              aria-label={item.label}
              aria-current={active === item.id ? "page" : undefined}
              className={cn(
                "relative grid size-11 place-items-center rounded-field transition-colors [&_svg]:size-[1.125rem]",
                active === item.id
                  ? "bg-brand-faint text-brand-2"
                  : "text-ink-4 hover:bg-surface-2 hover:text-ink-2",
              )}
            >
              {item.icon}
              {/* The active mark is a bar on the rail's own edge, not a
                  colour change alone — colour is the one cue a third of
                  people cannot rely on. */}
              {active === item.id && (
                <span className="absolute top-1/2 -right-2.5 h-5 w-[3px] -translate-y-1/2 rounded-l-full bg-brand" />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">
            {item.label}
            {item.count !== undefined && (
              <span className="num ml-1.5 text-ink-4">{item.count}</span>
            )}
          </TooltipContent>
        </Tooltip>
      ))}

      <div className="flex-1" />

      <SiteMenu />
      <ThemeToggle />

      {viewer ? (
        <Menu>
          <MenuTrigger asChild>
            <button
              type="button"
              className="focus-ring mt-1 rounded-full"
              aria-label={`Account: ${viewer.name}`}
            >
              <Monogram
                name={viewer.name}
                hue={viewer.hue}
                round
                className="size-9 text-meta"
              />
            </button>
          </MenuTrigger>
          <MenuContent side="right" align="end">
            <MenuLabel>{viewer.email}</MenuLabel>
            <MenuSeparator />
            <MenuItem onSelect={onAccount}>Your profile</MenuItem>
            {onAdmin && <MenuItem onSelect={onAdmin}>Review queue</MenuItem>}
            <MenuSeparator />
            <MenuItem onSelect={onSignOut}>Sign out</MenuItem>
          </MenuContent>
        </Menu>
      ) : (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={onSignIn}
              aria-label="Sign in"
              className="mt-1"
            >
              <LogIn />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="right">Sign in</TooltipContent>
        </Tooltip>
      )}
    </nav>
  );
}

/** The community's shared Discord. This is the never-expiring invite that
    spokanetech.org links to; a shared invite usually lasts only seven days. */
export const DISCORD_INVITE = "https://discord.gg/wHrSJNgpnP";

/** The repository. The code is MIT and the data CC BY 4.0. */
export const GITHUB_URL = "https://github.com/Adamparishspok/spokane-tech-jobs";

/* The static pages, reachable from inside the app. Plain links: they are
   separate documents, and opening one should be an ordinary navigation. */
function SiteMenu() {
  /* The dialog sits beside the menu, not inside it: a menu item that owned
     the dialog would unmount it the moment the menu closed. */
  const [weekly, setWeekly] = useState(false);
  return (
    <>
      <Menu>
        <MenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="About this site">
            <Info />
          </Button>
        </MenuTrigger>
        <MenuContent side="right" align="end">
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
          <MenuSeparator />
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

function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const icon =
    theme === "dark" ? <Moon /> : theme === "light" ? <Sun /> : <Monitor />;

  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Theme">
          {icon}
        </Button>
      </MenuTrigger>
      <MenuContent side="right" align="end">
        <MenuItem onSelect={() => setTheme("light")}>
          <Sun /> Light
        </MenuItem>
        <MenuItem onSelect={() => setTheme("dark")}>
          <Moon /> Dark
        </MenuItem>
        <MenuItem onSelect={() => setTheme("system")}>
          <Monitor /> System
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

/**
 * A panel that floats over the map.
 *
 * It is opaque and it has an edge. That is the whole fix for the comps, where
 * list text sat directly on aerial photography and the only thing separating a
 * company name from a parking lot was luck.
 */
export function Panel({
  className,
  children,
  ...props
}: React.ComponentProps<"section">) {
  return (
    <section
      className={cn(
        "glass flex flex-col overflow-hidden rounded-panel border",
        className,
      )}
      {...props}
    >
      {children}
    </section>
  );
}

/**
 * Pluralise a noun. One map, used by the header and by every empty state, so
 * two places cannot disagree — and so "company" never comes out "companys",
 * which is what an `+ "s"` at the call site produced.
 */
const IRREGULAR: Record<string, string> = {
  company: "companies",
  person: "people",
  story: "stories",
};

export const plural = (noun: string, n: number) =>
  n === 1 ? noun : (IRREGULAR[noun] ?? `${noun}s`);

export function PanelHeader({
  title,
  count,
  noun,
  actions,
  children,
}: {
  title: string;
  /** Null while loading: no number beats a wrong one. */
  count: number | null;
  /** Singular; pluralised here so two screens cannot disagree. */
  noun: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="shrink-0 border-b border-line px-4 pt-4 pb-3">
      <div className="flex items-center gap-3">
        <h1 className="text-title font-semibold tracking-tight text-ink">
          {title}
        </h1>
        {/* The count is derived, every time. The comps printed "11 Results"
            over eight identical rows. */}
        {count !== null && (
          <span className="num text-secondary text-ink-3" aria-hidden>
            {count} {plural(noun, count)}
          </span>
        )}
        <CountStatus count={count} noun={noun} />
        <div className="flex-1" />
        {actions}
      </div>
      {children}
    </header>
  );
}

/**
 * The result count, said to a screen reader once typing stops.
 *
 * The visible count updates on every keystroke, which is right for eyes and
 * wrong for ears: a live region that fires per character talks over the
 * person typing. This one waits half a second for the number to settle.
 */
function CountStatus({ count, noun }: { count: number | null; noun: string }) {
  const next = count === null ? "" : `${count} ${plural(noun, count)}`;
  const [said, setSaid] = useState(next);
  useEffect(() => {
    const t = window.setTimeout(() => setSaid(next), 500);
    return () => window.clearTimeout(t);
  }, [next]);
  return (
    <span role="status" className="sr-only">
      {said}
    </span>
  );
}

/** A label above a value, the pattern every detail block uses. */
export function Fact({
  icon,
  label,
  children,
}: {
  icon: ReactNode;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex gap-2.5">
      <span className="mt-0.5 text-ink-4 [&_svg]:size-4">{icon}</span>
      <div className="min-w-0">
        <dt className="text-meta font-medium text-ink-3">
          {label}
        </dt>
        <dd className="text-sm text-ink-2">{children}</dd>
      </div>
    </div>
  );
}

/**
 * What a filtered list shows when it matches nothing.
 *
 * It names the filters that are responsible and offers the one action that
 * ends the emptiness, because "No results" on its own is a dead end — and a
 * dead end is exactly where a directory of a mid-size city puts people most
 * often.
 */
export function NoResults({
  noun,
  onClear,
}: {
  noun: string;
  onClear: () => void;
}) {
  return (
    <Blank
      icon={SearchX}
      title={`No ${plural(noun, 0)} match these filters`}
      body="This is not a large market. Widening one filter usually finds something."
      action={
        <Button size="sm" onClick={onClear}>
          Clear filters
        </Button>
      }
    />
  );
}

/**
 * The first day, which is not the same screen as a filter that matched
 * nothing and must not say the same thing.
 *
 * A directory with no companies in it has no jobs and no people either, and
 * none of that is anybody's filter being too narrow. Blaming the filters here
 * — which is what a single shared "No results" does — sends a person to clear
 * filters that are already clear. Each of the three says what its own tab is
 * for and what ends the emptiness.
 */
export function FirstDay({
  tab,
  onAdd,
}: {
  tab: "companies" | "jobs" | "people" | "community";
  onAdd: () => void;
}) {
  const copy = {
    companies: {
      title: "Nothing on the map yet",
      body: "The directory starts empty and fills up by hand. Add the first company, yours or one you know of.",
      action: "Add a company",
    },
    jobs: {
      title: "No roles posted yet",
      body: "Roles are posted by the companies in the directory, so a company has to be on the map before a job can be.",
      action: "Add a company",
    },
    people: {
      title: "Nobody here yet",
      body: "People show up once they add a profile. Yours is the obvious place to start.",
      action: "Set up your profile",
    },
    community: {
      title: "No places yet",
      body: "Coffee shops, coworking spaces and meetups appear here as they are researched and sourced.",
      action: "Suggest a place",
    },
  }[tab];
  const icon = {
    companies: Building2,
    jobs: Briefcase,
    people: Users,
    community: MapPin,
  }[tab];

  return (
    <Blank
      icon={icon}
      title={copy.title}
      body={copy.body}
      action={
        <Button size="sm" variant="accent" onClick={onAdd}>
          {copy.action}
        </Button>
      }
    />
  );
}

function Blank({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: LucideIcon;
  title: string;
  body: string;
  action: React.ReactNode;
}) {
  return (
    /* About three list rows tall rather than the whole panel, so the block
       is the size of what it stands in for and clearing a filter does not
       jump the layout. */
    <div className="flex min-h-64 flex-col items-center justify-center gap-3 px-8 py-8 text-center">
      {/* A dashed pin over a contour line: a place where the things would
          be on the map, drawn in the map's own ink. The tab's icon sits in
          the pin's head so the mark still says which list is empty. */}
      <div className="relative h-14 w-16" aria-hidden>
        <svg
          viewBox="0 0 64 56"
          className="absolute inset-0 size-full"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            d="M2 49c9-5 15 4 25 0s14-6 22-2 9 3 13 1"
            className="stroke-map-ink"
            strokeWidth="1.25"
          />
          <path
            d="M8 54c8-3 13 2 21-1s13-4 20-1"
            className="stroke-map-ink opacity-50"
            strokeWidth="1"
          />
          <path
            d="M32 46c-6-8-14-14-14-24a14 14 0 0 1 28 0c0 10-8 16-14 24Z"
            className="fill-panel stroke-line-3"
            strokeWidth="1.25"
            strokeDasharray="3 2.5"
          />
        </svg>
        <Icon className="absolute left-1/2 top-[22px] size-4 -translate-x-1/2 -translate-y-1/2 text-ink-3" />
      </div>
      <p className="text-sm font-medium text-ink">{title}</p>
      <p className="max-w-60 text-secondary leading-relaxed text-ink-3">
        {body}
      </p>
      {action}
    </div>
  );
}
