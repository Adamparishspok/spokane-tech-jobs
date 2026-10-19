import { ChevronDown } from "lucide-react";
import { useState, type ComponentProps, type ReactNode } from "react";
import { cn } from "../lib/cn";
import {
  Menu,
  MenuContent,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "./menu";
import { Pill } from "./pill";

export type FilterOption = string | { value: string; label: string };

const valueOf = (o: FilterOption) => (typeof o === "string" ? o : o.value);
const labelOf = (o: FilterOption) => (typeof o === "string" ? o : o.label);

/**
 * The control every list in the comps filters and sorts with: a 34px pill with
 * a trailing chevron. It is not a native <select> — the menu has to be styled,
 * and the trigger has to be able to show a set filter differently from an
 * unset one, which native chrome will not do.
 *
 * Controlled only, so `onChange` is required: a pill that cannot change is a
 * label. Options are plain strings or `{ value, label }` when what is stored
 * is not what is shown. Anything else (an `aria-label`, `data-*`) lands on
 * the trigger.
 */
export function FilterPill({
  value,
  options,
  onChange,
  /** The value that counts as "no filter applied". */
  neutral,
  className,
  icon,
  ...props
}: {
  value: string;
  options: readonly FilterOption[];
  onChange: (value: string) => void;
  neutral?: string;
  icon?: ReactNode;
} & Omit<ComponentProps<"button">, "value" | "onChange">) {
  const [open, setOpen] = useState(false);
  const set = neutral !== undefined && value !== neutral;
  const current = options.find((o) => valueOf(o) === value);

  return (
    <Menu open={open} onOpenChange={setOpen}>
      <MenuTrigger asChild>
        <Pill
          size="md"
          variant="neutral"
          active={set}
          className={className}
          {...props}
        >
          {icon}
          {current ? labelOf(current) : value}
          <ChevronDown
            className={cn(
              "text-ink-4 transition-transform duration-hover",
              open && "rotate-180",
            )}
          />
        </Pill>
      </MenuTrigger>
      <MenuContent align="start">
        <MenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((o) => (
            <MenuRadioItem key={valueOf(o)} value={valueOf(o)}>
              {labelOf(o)}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </Menu>
  );
}
