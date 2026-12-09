import * as LabelPrimitive from "@radix-ui/react-label";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

/* Fields sit one notch shorter than buttons in the comps — 34px against 36 —
   and carry a hairline rather than the button's shadow.

   16px below `md`: iOS Safari zooms the page into any field under 16px on
   focus, and an iPad at 768px and up is the first width that keeps 14px
   without the zoom being the common case. The focus state is the kit's focus
   colour, a border plus a soft ring, so it reads as the same family as the
   outline every other control gets. */
const FIELD =
  "w-full rounded-field border border-field-line bg-surface px-3 text-base text-ink transition-[border-color,box-shadow] outline-none placeholder:text-ink-4 focus-visible:border-focus focus-visible:ring-[3px] focus-visible:ring-focus/20 disabled:opacity-50 md:text-sm";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(FIELD, "h-field pointer-coarse:h-11", className)}
      {...props}
    />
  );
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        FIELD,
        "min-h-20 resize-none py-2 leading-relaxed",
        className,
      )}
      {...props}
    />
  );
}

export function Label({
  className,
  ...props
}: ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        "text-secondary leading-none font-medium text-ink select-none",
        className,
      )}
      {...props}
    />
  );
}

/** Label over control, the vertical rhythm the comps' forms use throughout. */
export function FieldRow({
  label,
  htmlFor,
  hint,
  className,
  children,
}: {
  label: string;
  htmlFor?: string;
  hint?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-secondary text-ink-3">{hint}</p>}
    </div>
  );
}

export { FIELD as fieldClass };
