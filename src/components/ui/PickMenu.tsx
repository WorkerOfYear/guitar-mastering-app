import { useRef, useState, type ReactNode } from "react";
import { DropdownMenu } from "radix-ui";
import { Check, type LucideIcon } from "lucide-react";

export interface PickOption<T extends string> {
  value: T;
  title: string;
  icon?: LucideIcon;
}

/** A short list to pick one value from; the only child is the button that opens it. */
export function PickMenu<T extends string>({
  value,
  options,
  onPick,
  align = "start",
  children,
}: {
  value: T;
  options: PickOption<T>[];
  onPick: (v: T) => void;
  align?: "start" | "end";
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wasOpen = useRef(false);
  return (
    <DropdownMenu.Root modal={false} open={open} onOpenChange={setOpen}>
      {/* Opens on a tap, not at the first touch as it would by itself: a touch may be the start of a scroll. */}
      <DropdownMenu.Trigger
        asChild
        onPointerDown={(e) => {
          wasOpen.current = open;
          e.preventDefault();
        }}
        onClick={() => setOpen(!wasOpen.current)}
      >
        {children}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={2}
          collisionPadding={8}
          className="z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-48 overflow-y-auto rounded-2xl border border-line bg-surface p-1.5 text-fg shadow-xl"
        >
          {options.map((o) => (
            <DropdownMenu.Item
              key={o.value}
              onSelect={() => o.value !== value && onPick(o.value)}
              className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-sm outline-none data-[highlighted]:bg-surface-2"
            >
              {o.icon && <o.icon className="size-4 shrink-0 text-accent" />}
              <span className="flex-1">{o.title}</span>
              {o.value === value && <Check className="size-4 shrink-0 text-accent" />}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
