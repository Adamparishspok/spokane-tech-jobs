import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

/**
 * The one filter pill. A filter that is set looks set, in the colour of what
 * it filters for: `brand` for most, `hiring` for the open-roles filter, and
 * `neutral` for a pill that only opens a menu. Unset, every variant is the
 * same quiet hairline, so a row of pills reads as "nothing applied" at a
 * glance.
 *
 * Two ways to say "set". `pressed` makes the pill a toggle button and sets
 * `aria-pressed`. `active` only changes the look, for a pill that opens a
 * menu or popover: there the trigger's `aria-expanded` is the state, and an
 * `aria-pressed` on it would announce a toggle that is not one.
 */
const pill = cva(
  "inline-flex shrink-0 items-center gap-1 border font-medium whitespace-nowrap transition-colors [&_svg]:shrink-0",
  {
    variants: {
      size: {
        /* The app's toolbar pill: 28px, fully round. */
        sm: "h-7 rounded-full px-2.5 text-secondary [&_svg]:size-3.5",
        /* The comps' filter control: 34px on the field radius. */
        md: "h-field gap-1.5 rounded-field px-2.5 text-secondary shadow-[var(--shadow-card)] [&_svg]:size-3.5",
      },
      variant: { neutral: "", brand: "", hiring: "" },
      on: {
        false: "border-line-2 bg-surface text-ink-2 hover:bg-surface-2",
        true: "",
      },
    },
    compoundVariants: [
      {
        on: true,
        variant: "neutral",
        class: "border-ink-3 bg-surface text-ink",
      },
      {
        on: true,
        variant: "brand",
        class: "border-brand/35 bg-brand-faint text-brand-deep",
      },
      {
        on: true,
        variant: "hiring",
        class: "border-hiring/40 bg-hiring-soft text-hiring-2",
      },
    ],
    defaultVariants: { size: "sm", variant: "brand", on: false },
  },
);

export type PillProps = ComponentProps<"button"> &
  Omit<VariantProps<typeof pill>, "on"> & {
    /** Toggle state. A boolean makes this a toggle (`aria-pressed`). */
    pressed?: boolean;
    /** Set look without toggle semantics, for menu and popover triggers. */
    active?: boolean;
    asChild?: boolean;
  };

export function Pill({
  className,
  variant,
  size,
  pressed,
  active,
  asChild = false,
  type,
  ...props
}: PillProps) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="pill"
      data-on={(pressed ?? active) || undefined}
      aria-pressed={pressed}
      type={asChild ? type : (type ?? "button")}
      className={cn(
        pill({ variant, size, on: !!(pressed ?? active) }),
        className,
      )}
      {...props}
    />
  );
}

export { pill as pillVariants };
