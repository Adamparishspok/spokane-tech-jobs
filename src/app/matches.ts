import type { Person } from "../domain";
import { FIGURES } from "../ecosystem";

/**
 * "We think this might be you": the entries already in the directory under
 * the name somebody is signing up or making a profile with.
 *
 * Name only, on purpose. Addresses on file are private (person_emails has no
 * grants), and an address match is what claim_person() checks on the server
 * anyway, once the person says yes. Names are public on the People tab, so
 * matching them here tells nobody anything the list does not.
 */

export type ProfileMatch =
  | { kind: "person"; person: Person; claimed: boolean }
  | {
      kind: "figure";
      id: string;
      name: string;
      role: string;
      claimed: boolean;
    };

/* Case, accents, punctuation and spacing are not what makes two names
   different people. */
const key = (name: string) =>
  name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim();

export function profileMatches(
  name: string,
  people: Person[],
  profileOfFigure: (figureId: string) => Person | null,
  /** The viewer's own account, whose own row is never a match. */
  viewerId?: string | null,
): ProfileMatch[] {
  const wanted = key(name);
  if (!wanted.includes(" ")) return [];

  const figures: ProfileMatch[] = FIGURES.filter(
    (f) => key(f.name) === wanted,
  ).flatMap((f) => {
    const owner = profileOfFigure(f.id);
    if (owner && viewerId && owner.userId === viewerId) return [];
    return [
      {
        kind: "figure" as const,
        id: f.id,
        name: f.name,
        role: f.role,
        claimed: owner !== null,
      },
    ];
  });

  const listed: ProfileMatch[] = people
    .filter(
      (p) =>
        key(p.name) === wanted &&
        /* A figure's profile is matched as the figure above. */
        !p.figureId &&
        !(viewerId && p.userId === viewerId),
    )
    .map((p) => ({ kind: "person" as const, person: p, claimed: !!p.userId }));

  return [...figures, ...listed];
}
