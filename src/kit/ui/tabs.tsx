import * as TabsPrimitive from "@radix-ui/react-tabs";
import { m, useReducedMotion } from "motion/react";
import {
  createContext,
  useContext,
  useId,
  useMemo,
  type ComponentProps,
} from "react";
import { cn } from "../lib/cn";

/**
 * The comps' tab bar: a full-width hairline with a short dark rule under the
 * active label.
 *
 * The rule is one element that moves between triggers rather than one per
 * trigger fading in and out — a tab bar is a single control, and the indicator
 * is the part of it that says which. Radix does not expose the active value to
 * a trigger, so `Tabs` puts the controlled value in context; an uncontrolled
 * `Tabs` falls back to a static rule per trigger.
 */
const TabsCtx = createContext<{
  value?: string | undefined;
  layoutId: string;
} | null>(null);

export function Tabs({
  value,
  ...props
}: ComponentProps<typeof TabsPrimitive.Root>) {
  const layoutId = useId();
  const ctx = useMemo(() => ({ value, layoutId }), [value, layoutId]);
  return (
    <TabsCtx.Provider value={ctx}>
      <TabsPrimitive.Root
        {...(value === undefined ? {} : { value })}
        {...props}
      />
    </TabsCtx.Provider>
  );
}

export function TabsList({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      className={cn("flex items-center gap-6 border-b border-line", className)}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  value,
  children,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger>) {
  const ctx = useContext(TabsCtx);
  const controlled = ctx?.value !== undefined;
  const active = ctx?.value === value;
  /* MotionConfig at the app root covers this too; checked here as well so
     the kit holds up in an app that never adds the root. */
  const reduce = useReducedMotion();

  return (
    <TabsPrimitive.Trigger
      data-slot="tabs-trigger"
      value={value}
      className={cn(
        "touch-target relative -mb-px inline-flex items-center gap-2 rounded-[0.25rem] pb-2.5 text-secondary font-medium text-ink-3 transition-colors hover:text-ink data-[state=active]:text-ink",
        !controlled &&
          "border-b-2 border-transparent data-[state=active]:border-ink-2",
        className,
      )}
      {...props}
    >
      {children}
      {controlled && active && (
        <m.span
          layoutId={ctx.layoutId}
          transition={
            reduce
              ? { duration: 0 }
              : { type: "spring", stiffness: 520, damping: 44 }
          }
          className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-ink-2"
        />
      )}
    </TabsPrimitive.Trigger>
  );
}

export const TabsContent = TabsPrimitive.Content;
