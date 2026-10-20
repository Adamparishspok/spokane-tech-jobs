import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  m,
  useReducedMotion,
  type Variants,
} from "motion/react";
import type { ReactNode } from "react";

/** The motion tiers in seconds, the same values as the `--duration-*` tokens
 *  in theme.css: tap, pop, hover, card, layout. */
export const DUR = {
  tap: 0.1,
  pop: 0.15,
  hover: 0.2,
  card: 0.3,
  layout: 0.5,
} as const;

/**
 * The kit's one motion vocabulary. Every view change in an app goes out, then
 * in, on these tiers: a quiet tap-tier exit, a hover-tier ease-out enter, and no
 * more than 6px of travel. Short travel is the point: the content is the same
 * kind of thing before and after, so it should feel like a page turning in
 * place, not a slide arriving from somewhere.
 */
export const MOTION = {
  ease: [0.22, 1, 0.36, 1] as const,
  exit: DUR.tap,
  enter: DUR.hover,
  travel: 6,
} as const;

/* The animation features, fetched as their own chunk after first paint.
   `domMax` rather than `domAnimation`: the tab underline and the segmented
   thumb are shared layout animations, and the phone sheets drag. */
const loadFeatures = () => import("./motion-features").then((r) => r.default);

/**
 * Wrap the app once. The CSS override in base.css only reaches CSS
 * transitions and keyframes; every motion/react spring and layout animation
 * (sheets, the tab underline, the segmented thumb, PageSwap) reads this
 * instead and drops transforms when the OS asks for reduced motion.
 *
 * It is also the LazyMotion boundary. Everything animates through the slim
 * `m.*` components, which carry no features of their own, so the main chunk
 * does not ship the full `motion` component. `strict` makes a stray
 * `motion.div` throw in development instead of quietly undoing that.
 */
export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/** True when the visitor asked for reduced motion. For the animations motion
 *  does not drive: a Mapbox `flyTo`, a rAF camera tween, `scrollIntoView`. */
export function useReducedMotionPref(): boolean {
  return useReducedMotion() ?? false;
}

const swap: Variants = {
  initial: { opacity: 0, y: MOTION.travel },
  animate: {
    opacity: 1,
    y: 0,
    transition: { duration: MOTION.enter, ease: MOTION.ease },
  },
  exit: {
    opacity: 0,
    y: -4,
    transition: { duration: MOTION.exit, ease: "easeIn" },
  },
};

/* Reduced motion keeps the out-then-in order (so the swap is still legible)
   but as a plain crossfade with no travel. */
const swapReduced: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: MOTION.exit } },
  exit: { opacity: 0, transition: { duration: MOTION.exit } },
};

const tags = {
  div: m.div,
  section: m.section,
  main: m.main,
} as const;

/**
 * Content that changes in place: a tab's body, a detail panel moving between
 * selections, sign in versus create account. When `swapKey` changes the old
 * content leaves before the new one arrives (`mode="wait"`), so two views are
 * never on screen at once.
 *
 * `initial` is false by default: whatever is there on first paint is simply
 * there. Pass `initial` to animate the very first mount too.
 */
export function PageSwap({
  swapKey,
  children,
  className,
  as = "div",
  initial = false,
}: {
  swapKey: string | number;
  children: ReactNode;
  className?: string;
  as?: keyof typeof tags;
  initial?: boolean;
}) {
  const reduce = useReducedMotionPref();
  const Comp = tags[as];
  return (
    <AnimatePresence mode="wait" initial={initial}>
      <Comp
        key={swapKey}
        className={className}
        variants={reduce ? swapReduced : swap}
        initial="initial"
        animate="animate"
        exit="exit"
      >
        {children}
      </Comp>
    </AnimatePresence>
  );
}

/* Only the first dozen rows stagger. Past that the step adds up to a visible
   wait for rows that are below the fold anyway. */
const STAGGER_STEP = 0.03;
const STAGGER_CAP = 12;

const listTags = { div: m.div, ul: m.ul, ol: m.ol } as const;
const itemTags = { div: m.div, li: m.li } as const;

const item: Variants = {
  initial: { opacity: 0, y: MOTION.travel },
  animate: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: {
      duration: MOTION.enter,
      ease: MOTION.ease,
      delay: Math.min(i, STAGGER_CAP) * STAGGER_STEP,
    },
  }),
};

const itemReduced: Variants = {
  initial: { opacity: 1 },
  animate: { opacity: 1 },
};

/** A list whose rows arrive in a quick cascade. Pair with `StaggerItem`, and
 *  key the list (or wrap it in a PageSwap) so the cascade replays when the
 *  data changes. */
export function Stagger({
  children,
  className,
  as = "div",
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: keyof typeof listTags;
} & Record<`aria-${string}` | `data-${string}`, string | undefined>) {
  const Comp = listTags[as];
  return (
    <Comp className={className} initial="initial" animate="animate" {...rest}>
      {children}
    </Comp>
  );
}

export function StaggerItem({
  children,
  className,
  index = 0,
  as = "div",
}: {
  children: ReactNode;
  className?: string;
  /** The row's position, which sets its delay. */
  index?: number;
  as?: keyof typeof itemTags;
}) {
  const reduce = useReducedMotionPref();
  const Comp = itemTags[as];
  return (
    <Comp
      className={className}
      custom={index}
      variants={reduce ? itemReduced : item}
    >
      {children}
    </Comp>
  );
}
