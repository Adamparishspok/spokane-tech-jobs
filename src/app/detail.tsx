import { cn } from "@kit/lib/cn";
import { PageSwap, Stagger, StaggerItem } from "@kit/lib/motion";
import {
  Badge,
  Button,
  FieldRow,
  Input,
  Separator,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
} from "@kit/ui";
import {
  ArrowUpRight,
  BookOpen,
  Bookmark,
  Briefcase,
  Building2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Flag,
  Globe,
  Link2,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  hasAddress,
  districtLabel,
  districtPlace,
  districtFull,
  hueFor,
  payRange,
  postedLabel,
  sizeBand,
  type Company,
  type Job,
  type Person,
} from "../domain";
import { newsDate, newsFor } from "../news";
import { sendVerificationCode, useViewer, verifyEmailCode } from "../db/auth";
import { explain } from "../db/client";
import { useDirectory } from "../db/directory";
import {
  figure as findFigure,
  figureNamed,
  isExact,
  leadersOf,
  lifespan,
  pastCompany,
  PAST_KIND_LABEL,
  orgsOf,
  sourceLabel,
  splitPerson,
  tenure,
  FIGURES,
  type Figure,
  type Org,
  type PastCompany,
} from "../ecosystem";
import { useMine } from "../db/mine";
import {
  claimPerson,
  figureClaimKey,
  refreshJob,
  requestFigureClaim,
  requestPersonClaim,
  type ClaimResult,
} from "../db/mutations";
import { Monogram, logoFor, orgLogoFor } from "../design/brand";
import { Fact, Panel } from "./chrome";
import { ClaimListing } from "./forms";

/** One field out of a FormData, trimmed, never undefined. */
const formText = (data: FormData, key: string) => {
  const value = data.get(key);
  return typeof value === "string" ? value.trim() : "";
};

/**
 * The detail column.
 *
 * In the comps this was a drawer that covered the right third of the map —
 * including, reliably, the pin you had just clicked to open it. Here it is a
 * third column: the map keeps the space between the two panels and recentres
 * the selected pin into it when the column opens. You can see the thing you
 * are reading about, which for a map product is not a nicety.
 *
 * The comps also reused one block of fields for everything. A person's detail
 * screen printed "Martech Industry · 1–10 Employees · Founded in 2013" under
 * their name, which are a company's facts. Each record type has its own block
 * here.
 */

/* Set by the desktop detail column. Its title takes focus when it mounts, so
   a keyboard or screen-reader user who opens a record lands on its name
   rather than back on the list. The phone sheet moves focus itself. */
const FocusTitle = createContext(false);

function DetailTitle({ children }: { children: React.ReactNode }) {
  const focusOnMount = useContext(FocusTitle);
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!focusOnMount) return undefined;
    /* A frame later, so the app has already noted what opened the column
       (it restores focus there on close) before focus moves in. */
    const id = requestAnimationFrame(() =>
      ref.current?.focus({ preventScroll: true }),
    );
    return () => cancelAnimationFrame(id);
  }, [focusOnMount]);
  return (
    <h2
      ref={ref}
      tabIndex={-1}
      className="text-title font-semibold tracking-tight text-balance text-ink outline-none"
    >
      {children}
    </h2>
  );
}

export function DetailPanel({
  children,
  onClose,
  onBack,
}: {
  children: React.ReactNode;
  onClose: () => void;
  onBack?: (() => void) | undefined;
}) {
  return (
    <Panel className="pointer-events-auto w-[25rem] shrink-0">
      <div className="flex shrink-0 items-center gap-1 border-b border-line px-2 py-2">
        {onBack && (
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ChevronLeft />
            Back
          </Button>
        )}
        <div className="flex-1" />
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="Close"
        >
          <X />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <FocusTitle.Provider value>{children}</FocusTitle.Provider>
      </div>
    </Panel>
  );
}

export function CompanyDetail({
  company,
  onJob,
  onPerson,
  onFigure,
  onSignIn,
  onAddSelf,
}: {
  company: Company;
  onJob: (job: Job) => void;
  onPerson: (person: Person) => void;
  onFigure: (figure: Figure) => void;
  onSignIn: () => void;
  /** Opens the viewer's profile form, or sign-in when signed out. */
  onAddSelf: () => void;
}) {
  const { jobsAt, peopleAt } = useDirectory();
  const viewer = useViewer();
  const { hasClaimRequest, noteClaimRequest } = useMine();
  const jobs = jobsAt(company.id);
  /* Everyone at the company: people who signed up and said so, and the
     community figures whose record lists it — a founder belongs on their
     company's page whichever way they got into the directory. */
  const members = peopleAt(company.id);
  const figures = FIGURES.filter((f) => f.companies.includes(company.id));
  const people = [...figures, ...members];
  const [tab, setTab] = useState("about");
  const [claiming, setClaiming] = useState(false);
  const requested = hasClaimRequest(company.id);
  const stories = newsFor(company.id);

  return (
    <article>
      <header className="px-5 pt-4 pb-4">
        <div className="flex items-start gap-3">
          <Monogram
            name={company.name}
            hue={company.hue}
            logo={company.logo ?? logoFor(company.id)}
            className="size-12 text-base"
          />
          <div className="min-w-0 flex-1">
            <DetailTitle>{company.name}</DetailTitle>
            <p className="text-secondary text-pretty text-ink-3">
              {company.tagline}
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1">
          {/* Neutral: green on a chip means posted pay, and only that. */}
          <Badge variant="neutral">{company.industry}</Badge>
          {company.stage && <Badge variant="neutral">{company.stage}</Badge>}
          {company.workplace && (
            <Badge variant="neutral">{company.workplace}</Badge>
          )}
          {jobs.length > 0 && (
            <Badge variant="hiring">
              {jobs.length} open {jobs.length === 1 ? "role" : "roles"}
            </Badge>
          )}
        </div>
      </header>

      <Tabs value={tab} onValueChange={setTab}>
        <div className="px-5">
          <TabsList>
            <TabsTrigger value="about">About</TabsTrigger>
            {/* An empty Jobs tab leads to nothing, so it is not offered.
                People always is: an empty one is where somebody who works
                here finds out they can add themselves. */}
            {jobs.length > 0 && (
              <TabsTrigger value="jobs">
                Jobs
                <span className="num text-ink-4">{jobs.length}</span>
              </TabsTrigger>
            )}
            <TabsTrigger value="people">
              People
              {people.length > 0 && (
                <span className="num text-ink-4">{people.length}</span>
              )}
            </TabsTrigger>
          </TabsList>
        </div>

        {/* One tab body at a time, out then in. Each content is force-mounted
            so the one leaving stays rendered while it fades. */}
        <PageSwap swapKey={tab}>
          {tab === "about" && (
            <TabsContent value="about" forceMount className="px-5 py-4">
              <p className="text-sm leading-relaxed text-ink-2">
                {company.about}
              </p>

              <dl className="mt-5 grid gap-4">
                {/* A fact nobody has sourced is left out rather than printed as
                an em dash: an absent row reads as "not known", and a row
                reading "—" reads as "known to be nothing". */}
                {company.headcount !== null && (
                  <Fact icon={<Users />} label="Team">
                    <span className="num">{company.headcount}</span> people ·{" "}
                    {sizeBand(company.headcount)}
                  </Fact>
                )}
                {company.founded !== null && (
                  <Fact icon={<CalendarDays />} label="Founded">
                    <span className="num">{company.founded}</span> ·{" "}
                    <span className="num">
                      {new Date().getFullYear() - company.founded}
                    </span>{" "}
                    years
                  </Fact>
                )}
                <Fact icon={<MapPin />} label={districtLabel(company.district)}>
                  {company.address && (
                    <>
                      {company.address}
                      <br />
                    </>
                  )}
                  {districtPlace(company.district)}{" "}
                  <span className="num">{company.zip}</span>
                  {!hasAddress(company) && (
                    <span className="block text-meta text-ink-4">
                      No street address published, so it has no pin on the map.
                    </span>
                  )}
                </Fact>
                <Fact icon={<Globe />} label="Website">
                  <a
                    href={`https://${company.website}`}
                    className="touch-target relative inline-flex items-center gap-0.5 font-medium text-brand-2 underline-offset-2 hover:underline"
                    target="_blank"
                    rel="noreferrer noopener"
                  >
                    {company.website}
                    <ArrowUpRight className="size-3.5" />
                  </a>
                </Fact>
                {company.email && (
                  <Fact icon={<Mail />} label="Email">
                    <a
                      href={`mailto:${company.email}`}
                      className="font-medium text-brand-2 underline-offset-2 hover:underline"
                    >
                      {company.email}
                    </a>
                  </Fact>
                )}
                {company.phone && (
                  <Fact icon={<Phone />} label="Phone">
                    <span className="num">{company.phone}</span>
                  </Fact>
                )}
              </dl>

              {/* Only when there is something to say: an empty "In the news"
              would read as a company nobody writes about. */}
              {stories.length > 0 && (
                <section className="mt-6">
                  <SectionTitle>In the news</SectionTitle>
                  <ul className="mt-2 grid gap-3">
                    {stories.map((n) => (
                      <li key={n.id}>
                        <a
                          href={n.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="group inline text-sm leading-snug font-medium text-ink underline-offset-2 hover:underline"
                        >
                          {n.headline}
                          <ArrowUpRight className="ml-0.5 inline size-3.5 text-ink-4 group-hover:text-ink-2" />
                        </a>
                        <p className="mt-1 flex items-center gap-1.5 text-meta text-ink-4">
                          <span className="truncate">{n.source}</span>
                          <span aria-hidden>·</span>
                          <span className="num shrink-0">
                            {newsDate(n.date)}
                          </span>
                          <span className="ml-auto shrink-0">
                            <Badge variant="neutral">{n.kind}</Badge>
                          </span>
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <Leadership id={company.id} onFigure={onFigure} />

              <Separator className="my-5" />

              {/* Claiming is the directory's one unsolved problem, so it says which
              state a listing is in rather than showing the same button to
              everyone — which is what the comps did, under a listing that was
              already claimed. */}
              {company.claimed ? (
                <p className="flex items-center gap-2 text-secondary text-ink-3">
                  <ShieldCheck className="size-4 text-ok" />
                  Claimed and kept current by someone who works here.
                </p>
              ) : requested ? (
                /* Asked and waiting. Offering the button again here would invite
               the second ask a person makes when the first one left no trace,
               and the table refuses it anyway — one claim per person per
               company. */
                <p className="flex items-center gap-2 text-secondary text-ink-3">
                  <Check className="size-4 text-ok" />
                  You have asked to claim this. Someone checks it by hand.
                </p>
              ) : (
                <div className="rounded-card border border-line-2 bg-surface-2 p-3">
                  <p className="text-secondary text-ink-2">
                    Nobody from {company.name} has claimed this listing. The
                    details came from public sources and may be out of date.
                  </p>
                  <Button
                    size="sm"
                    className="mt-2.5"
                    onClick={() => (viewer ? setClaiming(true) : onSignIn())}
                  >
                    Claim this listing
                  </Button>
                </div>
              )}
            </TabsContent>
          )}

          {tab === "jobs" && jobs.length > 0 && (
            <TabsContent value="jobs" forceMount className="p-2">
              <Stagger as="ul" className="grid gap-1">
                {jobs.map((job, i) => (
                  <StaggerItem as="li" key={job.id} index={i}>
                    <button
                      type="button"
                      onClick={() => onJob(job)}
                      className="w-full rounded-card px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
                    >
                      <h4 className="text-sm font-semibold text-ink">
                        {job.title}
                      </h4>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1">
                        <Badge
                          variant={job.payLow === null ? "neutral" : "brand"}
                        >
                          {payRange(job)}
                        </Badge>
                        <Badge variant="neutral">{job.workplace}</Badge>
                        <span className="num ml-auto text-meta text-ink-4">
                          {postedLabel(job.posted)}
                        </span>
                      </div>
                    </button>
                  </StaggerItem>
                ))}
              </Stagger>
            </TabsContent>
          )}

          {tab === "people" && (
            <TabsContent value="people" forceMount className="p-2">
              {people.length === 0 ? (
                <div className="flex items-start gap-3 px-3 py-2.5">
                  <div
                    className="grid size-9 shrink-0 place-items-center rounded-full border border-dashed border-line-3 text-ink-3"
                    aria-hidden
                  >
                    <Users className="size-4" />
                  </div>
                  <div>
                    <p className="text-secondary text-ink-3">
                      Nobody from {company.name} is in the directory yet.
                    </p>
                    <Button size="sm" className="mt-2.5" onClick={onAddSelf}>
                      Work here? Add yourself
                    </Button>
                  </div>
                </div>
              ) : (
                <Stagger as="ul" className="grid gap-1">
                  {figures.map((f, i) => (
                    <StaggerItem as="li" key={f.id} index={i}>
                      <button
                        type="button"
                        onClick={() => onFigure(f)}
                        className="flex w-full items-center gap-3 rounded-card px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
                      >
                        <Monogram
                          name={f.name}
                          hue={hueFor(f.name)}
                          round
                          className="size-9"
                        />
                        <div className="min-w-0 flex-1">
                          <h4 className="truncate text-sm font-semibold text-ink">
                            {f.name}
                          </h4>
                          <p className="truncate text-secondary text-ink-3">
                            {f.role}
                          </p>
                        </div>
                      </button>
                    </StaggerItem>
                  ))}
                  {members.map((person, i) => (
                    <StaggerItem
                      as="li"
                      key={person.id}
                      index={figures.length + i}
                    >
                      <button
                        type="button"
                        onClick={() => onPerson(person)}
                        className="flex w-full items-center gap-3 rounded-card px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
                      >
                        <Monogram
                          name={person.name}
                          hue={person.hue}
                          round
                          className="size-9"
                        />
                        <div className="min-w-0 flex-1">
                          <h4 className="truncate text-sm font-semibold text-ink">
                            {person.name}
                          </h4>
                          <p className="truncate text-secondary text-ink-3">
                            {person.role}
                          </p>
                        </div>
                        {person.openTo && <Badge variant="hiring">Open</Badge>}
                      </button>
                    </StaggerItem>
                  ))}
                </Stagger>
              )}
            </TabsContent>
          )}
        </PageSwap>
      </Tabs>

      {/* Outside the tabs: switching to Jobs mid-claim should not close the
          dialog the person is typing into. */}
      <ClaimListing
        company={company}
        open={claiming}
        onOpenChange={setClaiming}
        onSubmitted={() => noteClaimRequest(company.id)}
      />
    </article>
  );
}

export function JobDetail({
  job,
  company,
  onCompany,
  onSignIn,
}: {
  job: Job;
  company: Company;
  onCompany: (company: Company) => void;
  onSignIn: () => void;
}) {
  const viewer = useViewer();
  const { isSaved, toggleSave, savingJobId, error } = useMine();
  const saved = isSaved(job.id);

  return (
    <article className="px-5 py-4">
      <header>
        <DetailTitle>{job.title}</DetailTitle>
        {/* The whole card opens the company, not just its name: the logo is
            what the eye lands on, and a target that small is a miss on a
            phone. */}
        <button
          type="button"
          onClick={() => onCompany(company)}
          className="group mt-3 flex w-full items-center gap-3 rounded-card border border-line-2 px-3 py-2.5 text-left transition-colors hover:bg-surface-2"
        >
          <Monogram
            name={company.name}
            hue={company.hue}
            logo={company.logo ?? logoFor(company.id)}
            className="size-10"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-ink">
              {company.name}
            </span>
            <span className="block truncate text-secondary text-ink-3">
              {districtLabel(company.district)}
              {company.headcount !== null &&
                ` · ${sizeBand(company.headcount)}`}
            </span>
          </span>
          <ChevronRight
            aria-hidden
            className="size-4 shrink-0 text-ink-4 transition-colors group-hover:text-ink-2"
          />
        </button>
      </header>

      {/* The three facts that decide whether the rest is worth reading, above
          the fold and in the same order on every listing. */}
      <dl className="mt-4 grid grid-cols-3 gap-px overflow-hidden rounded-card border border-line-2 bg-line">
        <KeyFact label="Pay">{payRange(job)}</KeyFact>
        <KeyFact label="Workplace">{job.workplace}</KeyFact>
        <KeyFact label="Type">{job.employment}</KeyFact>
      </dl>

      <div className="mt-3 flex flex-wrap items-center gap-1">
        <Badge variant="neutral">{job.discipline}</Badge>
        <Badge variant="neutral">{job.level}</Badge>
        <span className="num ml-auto text-meta text-ink-4">
          Posted {postedLabel(job.posted).toLowerCase()}
        </span>
      </div>

      <div className="mt-4 flex gap-2">
        {/* flex-1, not block: a full-width Apply pushed the save button off
            the panel's edge. */}
        {job.applyUrl ? (
          <Button asChild variant="accent" className="min-w-0 flex-1">
            <a href={job.applyUrl} target="_blank" rel="noreferrer noopener">
              Apply
              <ArrowUpRight />
            </a>
          </Button>
        ) : (
          /* A posting with no link of its own: the company's site is the
             honest place to send someone. */
          <Button asChild variant="accent" className="min-w-0 flex-1">
            <a
              href={`https://${company.website}`}
              target="_blank"
              rel="noreferrer noopener"
            >
              Apply at {company.website}
              <ArrowUpRight />
            </a>
          </Button>
        )}
        <Button
          variant={saved ? "subtle" : "outline"}
          size="icon"
          aria-pressed={saved}
          /* A constant name: aria-pressed already says whether it is saved. */
          aria-label="Save job"
          disabled={savingJobId === job.id}
          /* Saving is the one thing here that needs an account, so the button
             asks for one rather than failing at the policy and reporting it. */
          onClick={() => (viewer ? toggleSave(job.id) : onSignIn())}
        >
          {saved ? <Check /> : <Bookmark />}
        </Button>
      </div>

      {error && (
        <p role="alert" className="mt-2 text-secondary text-danger">
          {error}
        </p>
      )}

      {viewer && job.postedBy === viewer.id && <Expiry job={job} />}

      <p className="mt-5 text-sm leading-relaxed text-ink-2">{job.summary}</p>

      <Section title="What you would do" items={job.responsibilities} />
      <Section title="What we are looking for" items={job.requirements} />

      <Separator className="my-5" />

      <button
        type="button"
        onClick={() => onCompany(company)}
        className="flex w-full items-center gap-2 rounded-card border border-line-2 bg-surface-2 px-3 py-3 text-left text-secondary text-ink-2 transition-colors hover:bg-surface-3"
      >
        <Building2 className="size-4 text-ink-4" />
        More about {company.name}
        <ArrowUpRight className="ml-auto size-4 text-ink-4" />
      </button>
    </article>
  );
}

function KeyFact({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-surface px-3 py-2">
      <dt className="text-xs font-medium text-ink-3">{label}</dt>
      <dd className="num mt-0.5 text-secondary font-semibold text-ink">
        {children}
      </dd>
    </div>
  );
}

function Section({ title, items }: { title: string; items: string[] }) {
  return (
    <section className="mt-5">
      <h3 className="text-xs font-medium text-ink-3">{title}</h3>
      <ul className="mt-2 grid gap-2">
        {items.map((item) => (
          <li
            key={item}
            className="flex gap-2.5 text-sm leading-relaxed text-ink-2"
          >
            <span
              className="mt-[0.5em] size-1 shrink-0 rounded-full bg-brand"
              aria-hidden
            />
            {item}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function PersonDetail({
  person,
  company,
  onCompany,
  onSignIn,
}: {
  person: Person;
  company: Company | null;
  onCompany: (company: Company) => void;
  onSignIn: () => void;
}) {
  /* A profile somebody else listed says only what was sourced: no years
     defaulted to zero, no "between roles" read into a missing company, no
     neighbourhood. Those are the person's to say once they claim it. */
  const own = Boolean(person.userId);

  return (
    <article className="px-5 py-4">
      <header className="flex items-start gap-3">
        <Monogram
          name={person.name}
          hue={person.hue}
          round
          className="size-12 text-base"
        />
        <div className="min-w-0 flex-1">
          <DetailTitle>{person.name}</DetailTitle>
          <p className="text-secondary text-ink-3">{person.role}</p>
        </div>
        {person.openTo && <Badge variant="hiring">Open to work</Badge>}
      </header>

      {person.bio && (
        <p className="mt-4 text-sm leading-relaxed text-ink-2">{person.bio}</p>
      )}

      {/* A person's facts, not a company's. */}
      <dl className="mt-5 grid gap-4">
        {person.years > 0 && (
          <Fact icon={<Briefcase />} label="Experience">
            <span className="num">{person.years}</span> years
          </Fact>
        )}
        {company ? (
          <Fact icon={<Building2 />} label="Works at">
            <button
              type="button"
              onClick={() => onCompany(company)}
              className="font-medium text-brand-2 underline-offset-2 hover:underline"
            >
              {company.name}
            </button>
          </Fact>
        ) : own ? (
          <Fact icon={<Building2 />} label="Currently">
            Between roles
          </Fact>
        ) : null}
        {person.district && (
          <Fact icon={<MapPin />} label="Based in">
            {districtFull(person.district)}
          </Fact>
        )}
      </dl>

      {person.skills.length > 0 && (
        <section className="mt-5">
          <h3 className="text-xs font-medium text-ink-3">Skills</h3>
          <div className="mt-2 flex flex-wrap gap-1">
            {person.skills.map((skill) => (
              <Badge variant="neutral" key={skill}>
                {skill}
              </Badge>
            ))}
          </div>
        </section>
      )}

      {/* Only somebody who is here can be introduced. An unclaimed profile
          has nobody behind it to read the message. */}
      {own && (
        <>
          <Button variant="accent" block className="mt-6">
            <Mail />
            Get in touch
          </Button>
          <p className="mt-2 text-center text-meta text-ink-4">
            Introductions go through Spokane Tech Jobs.{" "}
            {person.name.split(" ")[0]} sees your message before you see their
            address.
          </p>
        </>
      )}

      {!person.userId && <ClaimProfile person={person} onSignIn={onSignIn} />}
    </article>
  );
}

/**
 * A community figure: what they have built and where it is now.
 *
 * Not a profile until the person claims it. Unclaimed, there is no "open to
 * work", no skills and no bio — every one of those would be a claim about a
 * person the person never made. Once a claim is approved the figure's own
 * profile row supplies them, in their words, under the researched record.
 */
export function FigureDetail({
  figure,
  onCompany,
  onPast,
  onOrg,
  onSignIn,
  onEditProfile,
}: {
  figure: Figure;
  onCompany: (company: Company) => void;
  onPast: (past: PastCompany) => void;
  onOrg: (org: Org) => void;
  onSignIn: () => void;
  onEditProfile: () => void;
}) {
  const orgs = orgsOf(figure);
  const { company, profileOfFigure } = useDirectory();
  const viewer = useViewer();
  const profile = profileOfFigure(figure.id);
  const own = !!profile && !!viewer && profile.userId === viewer.id;
  const companies = figure.companies
    .map((id) => company(id))
    .filter((c): c is Company => c !== null);
  const built = figure.history
    .map((id) => pastCompany(id))
    .filter((p): p is PastCompany => p !== null);

  return (
    <article className="px-5 py-4">
      <header className="flex items-start gap-3">
        <Monogram
          name={figure.name}
          hue={hueFor(figure.name)}
          round
          className="size-12 text-base"
        />
        <div className="min-w-0 flex-1">
          <DetailTitle>{figure.name}</DetailTitle>
          <p className="text-secondary text-ink-3">{figure.role}</p>
          {profile && (
            <p className="mt-1 flex items-center gap-1 text-meta text-ok-2">
              <ShieldCheck className="size-3.5" aria-hidden />
              Claimed by {figure.name.split(" ")[0]}
            </p>
          )}
        </div>
      </header>

      <p className="mt-4 text-sm leading-relaxed text-ink-2">
        {figure.summary}
      </p>

      {profile &&
        (profile.openTo || profile.bio || profile.skills.length > 0) && (
          <section className="mt-5">
            <SectionTitle>In {figure.name.split(" ")[0]}'s words</SectionTitle>
            {profile.openTo && (
              <Badge variant="hiring" className="mt-2">
                Open to work
              </Badge>
            )}
            {profile.bio && (
              <p className="mt-2 text-sm leading-relaxed text-ink-2">
                {profile.bio}
              </p>
            )}
            {profile.skills.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1">
                {profile.skills.map((skill) => (
                  <Badge variant="neutral" key={skill}>
                    {skill}
                  </Badge>
                ))}
              </div>
            )}
          </section>
        )}

      {own && (
        <Button size="sm" className="mt-4" onClick={onEditProfile}>
          Edit your profile
        </Button>
      )}

      <section className="mt-5">
        <SectionTitle>Roles</SectionTitle>
        <ul className="mt-2 grid gap-1.5">
          {figure.roles.map((role) => (
            <li key={role} className="flex gap-2.5 text-sm text-ink-2">
              <span
                className="mt-2 size-1 shrink-0 rounded-full bg-ink-4"
                aria-hidden
              />
              {role}
            </li>
          ))}
        </ul>
      </section>

      {(companies.length > 0 || built.length > 0) && (
        <section className="mt-5">
          <SectionTitle>In the directory</SectionTitle>
          <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1">
            {companies.map((c) => (
              <li key={c.id}>
                <LinkedRecord
                  onClick={() => onCompany(c)}
                  mark={
                    <Monogram
                      name={c.name}
                      hue={c.hue}
                      logo={c.logo ?? logoFor(c.id)}
                      className="size-8"
                    />
                  }
                  title={c.name}
                  detail={c.tagline}
                />
              </li>
            ))}
            {built.map((p) => (
              <li key={p.id}>
                <LinkedRecord
                  onClick={() => onPast(p)}
                  mark={
                    <Monogram
                      name={p.name}
                      hue={hueFor(p.name)}
                      className="size-8 grayscale"
                    />
                  }
                  title={p.name}
                  detail={`${PAST_KIND_LABEL[p.kind]} · ${lifespan(p)}`}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {orgs.length > 0 && (
        <section className="mt-5">
          <SectionTitle>In the community</SectionTitle>
          <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1">
            {orgs.map((o) => (
              <li key={o.id}>
                <LinkedRecord
                  onClick={() => onOrg(o)}
                  mark={
                    <Monogram
                      name={o.name}
                      hue={hueFor(o.name)}
                      className="size-8"
                    />
                  }
                  title={o.name}
                  detail={o.kind}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {figure.links.length > 0 && (
        <section className="mt-5">
          <SectionTitle>Links</SectionTitle>
          <ul className="mt-2 grid gap-1.5">
            {figure.links.map((link) => (
              <li key={link.url}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-2 underline-offset-2 hover:underline"
                >
                  <Link2 className="size-3.5" />
                  {link.label}
                  <ArrowUpRight className="size-3.5" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Sources urls={figure.sources} note={figure.note} />

      {!profile && <ClaimFigure figure={figure} onSignIn={onSignIn} />}
    </article>
  );
}

/**
 * "Is this you?" on a community figure.
 *
 * A figure is researched, not submitted, so there is no address on file to
 * match against. Claiming one is always a request a person checks by hand;
 * approval links the account's profile to the figure, and from then on the
 * People tab shows one entry rather than two.
 */
function ClaimFigure({
  figure,
  onSignIn,
}: {
  figure: Figure;
  onSignIn: () => void;
}) {
  const viewer = useViewer();
  const { hasPersonClaimRequest, notePersonClaimRequest } = useMine();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const first = figure.name.split(" ")[0];
  const key = figureClaimKey(figure.id);

  if (!viewer)
    return (
      <section className="mt-6 border-t border-line pt-4">
        <h3 className="text-sm font-semibold text-ink">Is this you?</h3>
        <p className="mt-1 text-secondary text-ink-3">
          Sign in to claim this page and add your own words to it.
        </p>
        <Button variant="outline" size="sm" className="mt-3" onClick={onSignIn}>
          <ShieldCheck />
          Sign in to claim
        </Button>
      </section>
    );

  if (hasPersonClaimRequest(key))
    return (
      <p className="mt-6 border-t border-line pt-4 text-secondary text-ink-3">
        You have asked to claim this page. Someone checks it by hand, usually
        within a day.
      </p>
    );

  if (!asking)
    return (
      <section className="mt-6 border-t border-line pt-4">
        <h3 className="text-sm font-semibold text-ink">Is this you?</h3>
        <p className="mt-1 text-secondary text-ink-3">
          Claim it to link it to your account. Your profile then shows here
          instead of as a second entry, and you keep it current yourself.
        </p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          onClick={() => setAsking(true)}
        >
          <ShieldCheck />
          Claim {first}'s page
        </Button>
      </section>
    );

  return (
    <section className="mt-6 border-t border-line pt-4">
      <h3 className="text-sm font-semibold text-ink">
        Ask to claim {first}'s page
      </h3>
      <p className="mt-1 text-secondary text-ink-3">
        A person checks this by hand. Tell us how to confirm it's you.
      </p>
      <form
        className="mt-3 grid gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          setBusy(true);
          setNote(null);
          try {
            await requestFigureClaim(
              figure.id,
              figure.name,
              formText(data, "figure-claim-email"),
              formText(data, "figure-claim-note"),
              viewer.id,
            );
            notePersonClaimRequest(key);
          } catch (err) {
            setNote(explain(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        <FieldRow
          label="Email to reach you"
          htmlFor="figure-claim-email"
          hint="An address on your own site or at your company makes this quick."
        >
          <Input
            id="figure-claim-email"
            name="figure-claim-email"
            type="email"
            required
            defaultValue={viewer.email}
            autoComplete="email"
          />
        </FieldRow>
        <FieldRow
          label="Anything that helps"
          htmlFor="figure-claim-note"
          hint="Optional. A LinkedIn, GitHub or team page that shows it's you."
        >
          <Textarea id="figure-claim-note" name="figure-claim-note" rows={3} />
        </FieldRow>
        <div className="flex gap-2">
          <Button type="button" size="sm" onClick={() => setAsking(false)}>
            Cancel
          </Button>
          <Button type="submit" variant="accent" size="sm" disabled={busy}>
            {busy ? "Sending…" : "Request claim"}
          </Button>
        </div>
      </form>
      {note && (
        <p role="alert" className="mt-2 text-secondary text-danger">
          {note}
        </p>
      )}
    </section>
  );
}

/**
 * A company that is no longer trading on its own: what it did, how it ended,
 * and — where there is one — what it lives on as.
 */
export function PastDetail({
  past,
  onCompany,
  onFigure,
}: {
  past: PastCompany;
  onCompany: (company: Company) => void;
  onFigure: (figure: Figure) => void;
}) {
  const { company } = useDirectory();
  const successor = past.successor ? company(past.successor) : null;
  const people = past.people
    .map((id) => findFigure(id))
    .filter((f): f is Figure => f !== null);

  return (
    <article className="px-5 py-4">
      <header className="flex items-start gap-3">
        <Monogram
          name={past.name}
          hue={hueFor(past.name)}
          className="size-12 text-base grayscale"
        />
        <div className="min-w-0 flex-1">
          <DetailTitle>{past.name}</DetailTitle>
          <p className="text-secondary text-ink-3">{past.what}</p>
        </div>
      </header>

      <div className="mt-3 flex flex-wrap gap-1">
        <Badge variant="neutral">{PAST_KIND_LABEL[past.kind]}</Badge>
        <Badge variant="neutral">
          <span className="num">{lifespan(past)}</span>
        </Badge>
      </div>

      <p className="mt-4 text-sm leading-relaxed text-ink-2">{past.outcome}</p>

      <dl className="mt-5 grid gap-4">
        {past.founded !== null && (
          <Fact icon={<CalendarDays />} label="Founded">
            <span className="num">{past.founded}</span>
          </Fact>
        )}
        <Fact
          icon={<Flag />}
          label={
            past.kind === "exited"
              ? "Acquired"
              : past.kind === "closed"
                ? "Closed"
                : "Status"
          }
        >
          {past.kind !== "unknown" && past.year !== null ? (
            <span className="num">{past.year}</span>
          ) : (
            "Not on record"
          )}
          {past.acquirer && <> by {past.acquirer}</>}
        </Fact>
        <Fact icon={<MapPin />} label="Based in">
          {past.place}
          {!isExact(past) && (
            <span className="block text-meta text-ink-4">
              No street address was sourced, so it has no pin on the map.
            </span>
          )}
        </Fact>
      </dl>

      <Leadership id={past.id} onFigure={onFigure} />

      {(successor || people.length > 0) && (
        <section className="mt-5">
          <SectionTitle>Connected</SectionTitle>
          <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1">
            {successor && (
              <li>
                <LinkedRecord
                  onClick={() => onCompany(successor)}
                  mark={
                    <Monogram
                      name={successor.name}
                      hue={successor.hue}
                      logo={successor.logo ?? logoFor(successor.id)}
                      className="size-8"
                    />
                  }
                  title={successor.name}
                  detail="What it lives on as today"
                />
              </li>
            )}
            {people.map((f) => (
              <li key={f.id}>
                <LinkedRecord
                  onClick={() => onFigure(f)}
                  mark={
                    <Monogram
                      name={f.name}
                      hue={hueFor(f.name)}
                      round
                      className="size-8"
                    />
                  }
                  title={f.name}
                  detail={f.role}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      <Sources urls={past.sources} />
    </article>
  );
}

/**
 * A piece of the scene that is not an employer: a fund, a space, a meetup.
 * What it does, when and where to find it, and who runs it.
 */
export function OrgDetail({
  org,
  onFigure,
  onPerson,
}: {
  org: Org;
  onFigure: (figure: Figure) => void;
  onPerson: (person: Person) => void;
}) {
  /* A name links to whoever is on the People tab under it: a community
     figure, or a person in the directory. Nobody named on an organisation
     should be a dead end if they are in the list. */
  const { people } = useDirectory();
  const site = org.website?.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return (
    <article className="px-5 py-4">
      <header className="flex items-start gap-3">
        <Monogram
          name={org.name}
          logo={orgLogoFor(org.id)}
          hue={hueFor(org.name)}
          className="size-12 text-base"
        />
        <div className="min-w-0 flex-1">
          <DetailTitle>{org.name}</DetailTitle>
          <p className="text-secondary text-ink-3">{org.kind}</p>
        </div>
      </header>

      <p className="mt-4 text-sm leading-relaxed text-ink-2">{org.what}</p>

      <dl className="mt-5 grid gap-4">
        {org.cadence && (
          <Fact icon={<CalendarDays />} label="When">
            {org.cadence}
          </Fact>
        )}
        {org.focus && (
          <Fact icon={<Briefcase />} label="Focus">
            {org.focus}
          </Fact>
        )}
        {(org.address || org.city) && (
          <Fact icon={<MapPin />} label="Where">
            {org.address && (
              <>
                {org.address}
                <br />
              </>
            )}
            {org.city ?? "Spokane"}, WA
          </Fact>
        )}
        {site && (
          <Fact icon={<Globe />} label="Website">
            <a
              href={`https://${site}`}
              className="inline-flex items-center gap-0.5 font-medium text-brand-2 underline-offset-2 hover:underline"
              target="_blank"
              rel="noreferrer noopener"
            >
              {site}
              <ArrowUpRight className="size-3.5" />
            </a>
          </Fact>
        )}
      </dl>

      <Leadership id={org.id} onFigure={onFigure} />

      {org.people.length > 0 && (
        <section className="mt-5">
          <SectionTitle>People</SectionTitle>
          <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1">
            {org.people.map((entry) => {
              const { name, role } = splitPerson(entry);
              const f = figureNamed(name);
              const person = f
                ? null
                : people.find(
                    (p) => p.name.toLowerCase() === name.toLowerCase(),
                  );
              return (
                <li key={entry}>
                  {person ? (
                    <LinkedRecord
                      onClick={() => onPerson(person)}
                      mark={
                        <Monogram
                          name={person.name}
                          hue={person.hue}
                          round
                          className="size-8"
                        />
                      }
                      title={person.name}
                      detail={role ?? person.role}
                    />
                  ) : f ? (
                    <LinkedRecord
                      onClick={() => onFigure(f)}
                      mark={
                        <Monogram
                          name={f.name}
                          hue={hueFor(f.name)}
                          round
                          className="size-8"
                        />
                      }
                      title={f.name}
                      detail={role ?? f.role}
                    />
                  ) : (
                    <div className="flex items-center gap-3 px-2 py-2">
                      <Monogram
                        name={name}
                        hue={hueFor(name)}
                        round
                        className="size-8"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">
                          {name}
                        </p>
                        {role && (
                          <p className="truncate text-secondary text-ink-3">
                            {role}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Sources
        urls={org.sources}
        note={
          org.lastActive ? `Last seen active: ${org.lastActive}.` : undefined
        }
      />
    </article>
  );
}

/**
 * Who has run it, earliest first: the line of succession. A leader with a
 * People-tab entry links there; one without is still named, because a gap in
 * the line would read as nobody. Its sources sit under it rather than in the
 * page's own list, since a company page has none.
 */
function Leadership({
  id,
  onFigure,
}: {
  id: string;
  onFigure: (figure: Figure) => void;
}) {
  const terms = leadersOf(id);
  if (terms.length === 0) return null;
  const urls = [...new Set(terms.flatMap((l) => l.sources))];
  return (
    <section className="mt-5">
      <SectionTitle>Leadership</SectionTitle>
      <ol className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1">
        {terms.map((l) => {
          const f = l.person ? findFigure(l.person) : null;
          const years = tenure(l);
          const detail = years ? `${l.title} · ${years}` : l.title;
          const mark = (
            <Monogram
              name={l.name}
              hue={hueFor(l.name)}
              round
              className="size-8"
            />
          );
          return (
            <li key={`${l.name}-${l.from}`}>
              {f ? (
                <LinkedRecord
                  onClick={() => onFigure(f)}
                  mark={mark}
                  title={l.name}
                  detail={detail}
                />
              ) : (
                <div className="flex items-center gap-3 px-2 py-2">
                  {mark}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">
                      {l.name}
                    </p>
                    <p className="truncate text-secondary text-ink-3">
                      {detail}
                    </p>
                  </div>
                </div>
              )}
              {l.note && (
                <p className="px-2 pb-1 pl-13 text-meta leading-relaxed text-ink-4">
                  {l.note}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {urls.length > 0 && (
        <p className="mt-1 px-2 text-meta text-ink-4">
          Sources:{" "}
          {urls.map((url, i) => (
            <span key={url}>
              {i > 0 && ", "}
              <a
                href={url}
                target="_blank"
                rel="noreferrer noopener"
                className="underline-offset-2 hover:text-ink hover:underline"
              >
                {sourceLabel(url)}
              </a>
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return <h3 className="text-xs font-medium text-ink-3">{children}</h3>;
}

function LinkedRecord({
  onClick,
  mark,
  title,
  detail,
}: {
  onClick: () => void;
  mark: React.ReactNode;
  title: string;
  detail: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-card px-2 py-2 text-left transition-colors hover:bg-surface-2"
    >
      {mark}
      <div className="min-w-0 flex-1">
        <h4 className="truncate text-sm font-semibold text-ink">{title}</h4>
        <p className="truncate text-secondary text-ink-3">{detail}</p>
      </div>
    </button>
  );
}

/**
 * Where every sentence above came from. An editorial record that does not show
 * its sources is an opinion with a layout.
 */
function Sources({
  urls,
  note,
}: {
  urls: string[];
  note?: string | undefined;
}) {
  return (
    <section className="mt-6 border-t border-line pt-4">
      <SectionTitle>Sources</SectionTitle>
      {note && (
        <p className="mt-2 text-meta leading-relaxed text-ink-4">{note}</p>
      )}
      <ul className="mt-2 grid grid-cols-[minmax(0,1fr)] gap-1">
        {urls.map((url) => (
          <li key={url}>
            <a
              href={url}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 text-secondary text-ink-3 underline-offset-2 hover:text-ink hover:underline"
            >
              <BookOpen className="size-3.5 shrink-0" />
              {sourceLabel(url)}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The empty right column, before anything is selected. */
export function DetailHint({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "pointer-events-none flex w-[25rem] shrink-0 items-end justify-center pb-6",
        className,
      )}
      aria-hidden
    />
  );
}

/**
 * The poster's own view of a listing's clock. Listings run ninety days; the
 * person who posted one sees how many are left and can put it back to ninety.
 * Nobody else sees this — to a reader the expiry is noise.
 */
function Expiry({ job }: { job: Job }) {
  const { refresh } = useDirectory();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const left = job.expiresAt
    ? Math.max(
        0,
        Math.ceil((Date.parse(job.expiresAt) - Date.now()) / 86_400_000),
      )
    : null;

  return (
    <div className="mt-3 flex items-center gap-3 rounded-card border border-line-2 px-3 py-2 text-secondary">
      <span className="text-ink-3">
        Your listing ·{" "}
        <span className="num text-ink-2">
          {left === null
            ? "expiry unknown"
            : `${left} ${left === 1 ? "day" : "days"} left`}
        </span>
      </span>
      <Button
        size="sm"
        variant="outline"
        className="ml-auto"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setFailed(null);
          try {
            await refreshJob(job.id);
            refresh();
          } catch (e) {
            setFailed(e instanceof Error ? e.message : "Could not refresh");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Refreshing…" : "Refresh for 90 days"}
      </Button>
      {failed && (
        <span role="alert" className="text-danger">
          {failed}
        </span>
      )}
    </div>
  );
}

const CLAIM_SAYS: Record<
  Exclude<ClaimResult, "claimed" | "unverified" | "no-match">,
  string
> = {
  "has-profile": "Your account already has a profile.",
  taken: "Somebody has already claimed this profile.",
  "signed-out": "Sign in first.",
};

/**
 * "Is this you?" on a profile nobody has claimed.
 *
 * Two ways in. The quick one is an email address: when the profile has one on
 * file, privately, an account whose verified address matches it takes the
 * profile over on the spot. An account signed up with a password has not
 * verified anything yet, so the first attempt may ask for a six-digit code —
 * after which the same button works.
 *
 * Most listed profiles have no address on file, and a person may have signed
 * up with a different one. Then the match has nothing to go on, and the button
 * turns into a request somebody checks by hand — the same deal as claiming a
 * company, in person_claims rather than claims.
 */
function ClaimProfile({
  person,
  onSignIn,
}: {
  person: Person;
  onSignIn: () => void;
}) {
  const viewer = useViewer();
  const { refresh } = useDirectory();
  const { hasPersonClaimRequest, notePersonClaimRequest } = useMine();
  const [step, setStep] = useState<"ask" | "code" | "request">("ask");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const first = person.name.split(" ")[0];

  if (!viewer)
    return (
      <section className="mt-6 border-t border-line pt-4">
        <h3 className="text-sm font-semibold text-ink">Is this you?</h3>
        <p className="mt-1 text-secondary text-ink-3">
          Sign in to claim this profile and keep it current yourself.
        </p>
        <Button variant="outline" size="sm" className="mt-3" onClick={onSignIn}>
          <ShieldCheck />
          Sign in to claim
        </Button>
      </section>
    );

  if (hasPersonClaimRequest(person.id))
    return (
      <p className="mt-6 border-t border-line pt-4 text-secondary text-ink-3">
        You have asked to claim this profile. Someone checks it by hand, usually
        within a day.
      </p>
    );

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const settle = async (result: ClaimResult) => {
    if (result === "claimed") {
      refresh();
      return;
    }
    if (result === "no-match") {
      setStep("request");
      return;
    }
    if (result === "unverified") {
      setNote("That code didn't verify your email. Try sending a new one.");
      return;
    }
    setNote(CLAIM_SAYS[result]);
  };

  const claim = () =>
    run(async () => {
      const result = await claimPerson(person.id);
      if (result === "unverified") {
        await sendVerificationCode(viewer.email);
        setStep("code");
        setNote(`We sent a six-digit code to ${viewer.email}.`);
        return;
      }
      await settle(result);
    });

  const verify = () =>
    run(async () => {
      await verifyEmailCode(viewer.email, code.trim());
      setStep("ask");
      setCode("");
      await settle(await claimPerson(person.id));
    });

  const request = (data: FormData) =>
    run(async () => {
      await requestPersonClaim(
        person.id,
        formText(data, "person-claim-email"),
        formText(data, "person-claim-note"),
        viewer.id,
      );
      notePersonClaimRequest(person.id);
    });

  if (step === "request")
    return (
      <section className="mt-6 border-t border-line pt-4">
        <h3 className="text-sm font-semibold text-ink">
          Ask to claim {first}'s profile
        </h3>
        <p className="mt-1 text-secondary text-ink-3">
          We don't have an address on file that matches your account, so a
          person checks this by hand. Tell us how to confirm it's you.
        </p>
        <form
          className="mt-3 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void request(new FormData(e.currentTarget));
          }}
        >
          <FieldRow
            label="Email to reach you"
            htmlFor="person-claim-email"
            hint="A work address or one on your own site makes this quick."
          >
            <Input
              id="person-claim-email"
              name="person-claim-email"
              type="email"
              required
              defaultValue={viewer.email}
              autoComplete="email"
            />
          </FieldRow>
          <FieldRow
            label="Anything that helps"
            htmlFor="person-claim-note"
            hint="Optional. A LinkedIn, GitHub or team page that shows it's you."
          >
            <Textarea
              id="person-claim-note"
              name="person-claim-note"
              rows={3}
            />
          </FieldRow>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setStep("ask");
                setNote(null);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="accent" size="sm" disabled={busy}>
              {busy ? "Sending…" : "Request claim"}
            </Button>
          </div>
        </form>
        {note && (
          <p role="status" className="mt-2 text-secondary text-ink-3">
            {note}
          </p>
        )}
      </section>
    );

  return (
    <section className="mt-6 border-t border-line pt-4">
      <h3 className="text-sm font-semibold text-ink">Is this you?</h3>
      <p className="mt-1 text-secondary text-ink-3">
        Take it over to keep it current yourself. If your email matches the one
        on file it's instant; otherwise someone checks by hand.
      </p>
      {step === "ask" ? (
        <Button
          variant="outline"
          size="sm"
          className="mt-3"
          disabled={busy}
          onClick={claim}
        >
          <ShieldCheck />
          {busy ? "Checking…" : `Claim ${first}'s profile`}
        </Button>
      ) : (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
        >
          <Input
            aria-label="Verification code"
            /* The note below says where the six digits went; the button
               waits for all six. */
            aria-describedby={note ? "person-claim-note" : undefined}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="w-32"
          />
          <Button
            type="submit"
            size="sm"
            disabled={busy || code.trim().length < 6}
          >
            {busy ? "Verifying…" : "Verify and claim"}
          </Button>
        </form>
      )}
      {note && (
        <p
          id="person-claim-note"
          role="status"
          className="mt-2 text-secondary text-ink-3"
        >
          {note}
        </p>
      )}
    </section>
  );
}
