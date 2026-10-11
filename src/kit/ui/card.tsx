import { Slot } from "@radix-ui/react-slot";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

/**
 * The comps' card is a hairline, not a cloud: a light rule all round with a
 * fractionally heavier bottom edge. `--shadow-card` carries that edge, so a
 * card never needs a border override to sit correctly on the page ground.
 *
 * To render a card as a link or a button, pass `asChild` and the element:
 * `<Card asChild><a href="…">…</a></Card>`. Same pattern as `Button`, so the
 * element's own props are typed by the element, not by the card.
 */
export function Card({
  asChild = false,
  className,
  ...props
}: ComponentProps<"div"> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "div";
  return (
    <Comp
      data-slot="card"
      className={cn(
        "rounded-card border border-line bg-surface shadow-[var(--shadow-card)]",
        className,
      )}
      {...props}
    />
  );
}

/** A row in a list of records — a card whose hover state says it opens. */
export function RowCard({
  asChild = false,
  className,
  ...props
}: ComponentProps<"li"> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "li";
  return (
    <Comp
      data-slot="row-card"
      className={cn(
        "group rounded-card border border-line bg-surface shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-150 hover:border-line-3 hover:shadow-[var(--shadow-pop)]",
        className,
      )}
      {...props}
    />
  );
}
