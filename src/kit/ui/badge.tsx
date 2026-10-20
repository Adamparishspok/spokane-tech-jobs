import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

const badge = cva(
  "inline-flex items-center justify-center gap-1 whitespace-nowrap font-medium",
  {
    variants: {
      variant: {
        /* The count that trails a tab name. Pill, hairline, tabular. */
        count:
          "num min-w-[1.625rem] rounded-full border border-line bg-surface px-1.5 py-0.5 text-meta text-ink-3",
        /* A tag on a record — "Sales", "Contracts". */
        label: "rounded-chip px-1.5 py-0.5 text-meta",
        /* Neutral state chip — "You", "Default". */
        chip: "rounded-chip border border-line bg-surface px-1.5 py-0.5 text-meta text-ink-3",
        ok: "rounded-chip bg-ok-soft px-1.5 py-0.5 text-meta text-ok-2",
        /* Tags on a record, by what they mean. `brand` is reserved for the
           one fact a reader scans for (posted pay); `hiring` is open roles;
           everything else (industry, size, stage) is `neutral`. */
        neutral: "rounded-chip bg-surface-3 px-1.5 py-0.5 text-meta text-ink-3",
        brand:
          "rounded-chip bg-brand-soft px-1.5 py-0.5 text-meta text-brand-deep",
        hiring:
          "rounded-chip bg-hiring-soft px-1.5 py-0.5 text-meta text-hiring-2",
      },
    },
    defaultVariants: { variant: "chip" },
  },
);

export function Badge({
  className,
  variant,
  ...props
}: ComponentProps<"span"> & VariantProps<typeof badge>) {
  return (
    <span
      data-slot="badge"
      className={cn(badge({ variant }), className)}
      {...props}
    />
  );
}
