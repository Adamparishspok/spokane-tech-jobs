import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";
import { usePortalHost } from "../lib/portal-host";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;

export function DialogContent({
  className,
  children,
  showClose = true,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & { showClose?: boolean }) {
  return (
    <DialogPrimitive.Portal container={usePortalHost()}>
      <DialogPrimitive.Overlay className="veil-anim fixed inset-0 z-50 bg-veil" />
      <DialogPrimitive.Content
        data-slot="dialog-content"
        className={cn(
          /* Width is the viewport less a 16px gutter each side, capped by
             max-w. Callers size a dialog with `max-w-*` only: a `w-[34rem]`
             would replace this through tailwind-merge and clip on a phone. */
          "pop-anim fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[27.5rem] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto glass rounded-panel border border-line p-5 shadow-[var(--shadow-pop)]",
          className,
        )}
        {...props}
      >
        {children}
        {showClose && (
          <DialogPrimitive.Close className="touch-target absolute top-2 right-2 grid size-8 place-items-center rounded-field text-ink-3 transition-colors hover:bg-surface-3 hover:text-ink">
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export function DialogHeader({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("grid gap-1 pr-6", className)} {...props} />;
}

export function DialogFooter({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn("flex items-center justify-end gap-2", className)}
      {...props}
    />
  );
}
