"use client";
import { cva, type VariantProps } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { AlertDialog as RA, Dialog as RD, DropdownMenu as RM } from "radix-ui";
import { X } from "lucide-react";
import { cloneElement, useEffect, useId, useRef } from "react";
import { twMerge } from "tailwind-merge";

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

const button = cva("inline-flex shrink-0 items-center justify-center gap-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors disabled:opacity-50 disabled:cursor-not-allowed [&_svg]:size-4", {
  variants: {
    variant: {
      primary: "bg-brand text-white hover:brightness-110",
      outline: "border border-field bg-solid text-ink hover:bg-sunken",
      ghost: "text-ink hover:bg-brand-soft",
      danger: "bg-[#c9363b] text-white hover:brightness-110",
    },
    size: { md: "h-10 px-4", sm: "h-8 px-3 text-[13px]", icon: "size-9" },
  },
  defaultVariants: { variant: "outline", size: "md" },
});
export function Button({ variant, size, className, type = "button", ...p }: React.ComponentProps<"button"> & VariantProps<typeof button>) {
  return <button type={type} className={cn(button({ variant, size }), className)} {...p} />;
}

/** Remembers what was focused outside a window, so keyboard users return there when it closes. */
function useReturnFocus(inside: string) {
  const last = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const note = (e: FocusEvent) => { const t = e.target; if (t instanceof HTMLElement && t.tabIndex >= 0 && !t.closest(inside)) last.current = t; };
    document.addEventListener("focusin", note);
    return () => document.removeEventListener("focusin", note);
  }, [inside]);
  return (e: Event) => { e.preventDefault(); if (last.current?.isConnected) last.current.focus({ preventScroll: true }); };
}

const overlay = "fixed inset-0 z-50 bg-[#0b1222]/45 dark:bg-black/60";

export function Dialog({ open, onClose, title, description, wide, children, hideHeader, keepOpen }: {
  open: boolean; onClose: () => void; title?: string; description?: string; wide?: boolean; children: React.ReactNode; hideHeader?: boolean; keepOpen?: boolean;
}) {
  const returnFocus = useReturnFocus("[role=dialog],[role=alertdialog],[role=menu]");
  return (
    <RD.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RD.Portal>
        <RD.Overlay className={overlay} />
        <RD.Content
          aria-describedby={undefined}
          onCloseAutoFocus={returnFocus}
          onInteractOutside={(e) => { if (keepOpen || (e.target as HTMLElement | null)?.closest?.("[data-sonner-toaster]")) e.preventDefault(); }}
          className={cn("fixed top-1/2 left-1/2 z-50 flex max-h-[94dvh] w-[calc(100%-1rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border bg-solid shadow-2xl", wide ? "max-w-3xl" : "max-w-xl")}
        >
          {!hideHeader && (
            <div className="flex items-start gap-3 border-b px-5 py-4">
              <div className="min-w-0 flex-1">
                <RD.Title className="text-lg font-semibold">{title}</RD.Title>
                {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
              </div>
              <RD.Close asChild><Button variant="ghost" size="icon" aria-label="Close"><X /></Button></RD.Close>
            </div>
          )}
          {children}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}

/** For dialogs that draw their own header. */
export const DialogTitle = RD.Title;

export function Confirm({ open, onClose, title, body, action, onConfirm }: { open: boolean; onClose: () => void; title: string; body: React.ReactNode; action: string; onConfirm: () => void }) {
  const returnFocus = useReturnFocus("[role=alertdialog],[role=menu]");
  return (
    <RA.Root open={open} onOpenChange={(o) => !o && onClose()}>
      <RA.Portal>
        <RA.Overlay className={cn(overlay, "z-[60]")} />
        <RA.Content onCloseAutoFocus={returnFocus} className="fixed top-1/2 left-1/2 z-[60] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border bg-solid p-6 shadow-2xl">
          <RA.Title className="text-lg font-semibold">{title}</RA.Title>
          <RA.Description asChild><div className="mt-2 text-sm text-muted">{body}</div></RA.Description>
          <div className="mt-6 flex justify-end gap-2">
            <RA.Cancel asChild><Button>Cancel</Button></RA.Cancel>
            <RA.Action asChild><Button variant="danger" onClick={onConfirm}>{action}</Button></RA.Action>
          </div>
        </RA.Content>
      </RA.Portal>
    </RA.Root>
  );
}

export function Menu({ trigger, children, align = "end" }: { trigger: React.ReactNode; children: React.ReactNode; align?: "start" | "end" }) {
  return (
    <RM.Root>
      <RM.Trigger asChild>{trigger}</RM.Trigger>
      <RM.Portal>
        <RM.Content onCloseAutoFocus={(e) => { if (document.querySelector("[role=dialog]")) e.preventDefault(); }} align={align} sideOffset={6} className="z-[55] max-h-[70dvh] min-w-48 overflow-y-auto rounded-xl border bg-solid p-1.5 shadow-xl">{children}</RM.Content>
      </RM.Portal>
    </RM.Root>
  );
}
/** Runs the choice after the menu has closed, so a dialog it opens can take keyboard focus. */
export function MenuItem({ className, onSelect, ...p }: React.ComponentProps<typeof RM.Item>) {
  return <RM.Item className={cn("flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none data-[highlighted]:bg-brand-soft [&_svg]:size-4 [&_svg]:shrink-0", className)} onSelect={(e) => { setTimeout(() => onSelect?.(e), 0); }} {...p} />;
}
export const MenuLabel = ({ children }: { children: React.ReactNode }) => <RM.Label className="px-2.5 py-1.5 text-xs text-muted">{children}</RM.Label>;
export const MenuLine = () => <RM.Separator className="my-1 h-px bg-line" />;

/** Label, control and hint tied together for screen readers. */
export function Field({ label, hint, className, children }: { label: string; hint?: string; className?: string; children: React.ReactElement<{ id?: string; className?: string; "aria-describedby"?: string }> }) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{label}</label>
      {cloneElement(children, { id, className: cn("field", children.props.className), "aria-describedby": hint ? `${id}-h` : undefined })}
      {hint && <p id={`${id}-h`} className="mt-1 text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Empty({ title, children, icon: Icon }: { title: string; children?: React.ReactNode; icon?: React.ComponentType<{ className?: string }> }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      {Icon && <Icon className="mb-3 size-7 text-muted" />}
      <p className="font-medium">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}
