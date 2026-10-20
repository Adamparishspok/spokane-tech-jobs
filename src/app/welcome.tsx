import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@kit/ui";
import { useState } from "react";
import { GITHUB_URL, plural } from "./chrome";

/**
 * The landing page, for a first visit to the home page.
 *
 * The map is the product, so the landing is a card over it rather than a page
 * in front of it: the visitor reads what the site is for with the directory
 * already drawn behind the card, and one click puts them in it. It shows once
 * per browser. Deep links (#add-company, #post-job) skip it, because whoever
 * followed one already knows why they came. The longer story is /about/,
 * which the info menu also links to.
 */

const SEEN_KEY = "spokane-tech-jobs-welcomed";

function firstVisit() {
  if (location.hash) return false;
  try {
    return localStorage.getItem(SEEN_KEY) === null;
  } catch {
    /* Storage blocked: showing it every visit would nag, so skip it. */
    return false;
  }
}

function remember() {
  try {
    localStorage.setItem(SEEN_KEY, "1");
  } catch {
    /* Nothing to do: it shows again next time, which is harmless. */
  }
}

export function Welcome({
  companies,
  jobs,
}: {
  companies: number;
  jobs: number;
}) {
  const [open, setOpen] = useState(firstVisit);

  const close = () => {
    remember();
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
    >
      <DialogContent className="max-w-[30rem] gap-0 p-6 sm:p-7">
        <DialogHeader className="gap-3 text-left">
          <DialogTitle className="font-display text-display font-normal text-balance text-ink">
            The Inland Northwest tech scene, on one map
          </DialogTitle>
          <DialogDescription className="text-lead leading-relaxed text-pretty text-ink-2">
            A free directory of the companies, open roles and people that make
            up tech in Spokane, Eastern Washington and North Idaho. Every
            listing is sourced from public records, every job comes from the
            employer's own board, and the whole thing is open source.
          </DialogDescription>
        </DialogHeader>

        {companies > 0 && (
          <p className="mt-4 text-secondary text-ink-3 tabular-nums">
            {companies} {plural("company", companies)}
            {jobs > 0 && (
              <>
                {" "}
                · {jobs} open {plural("role", jobs)}
              </>
            )}
          </p>
        )}

        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="accent" onClick={close}>
            Explore the map
          </Button>
          <Button variant="outline" asChild>
            <a href="/about/" onClick={remember}>
              About the project
            </a>
          </Button>
        </div>

        <p className="mt-5 text-secondary text-ink-3">
          Code MIT, data CC BY 4.0.{" "}
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-brand-2 underline-offset-2 hover:underline"
          >
            View the source on GitHub
          </a>
        </p>
      </DialogContent>
    </Dialog>
  );
}
