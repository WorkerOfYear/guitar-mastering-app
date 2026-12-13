import { useState } from "react";
import { toast } from "sonner";
import { ArrowUp, ChevronDown, Plus, Trash2, X } from "lucide-react";
import { Button, Card, Input } from "@/components/ui";
import { IconTile, SHELF_ICONS, shelfIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { addShelf, addTopic, BASES, raiseShelf, removeShelf, renameTopic, shelfOf, updateShelf } from "@/lib/shelves";
import { useData, useShelves } from "@/store/data";
import type { Shelf } from "@/shared/types";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring/60";

const cards = (n: number) => {
  const d = n % 10;
  const h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? "карточка" : d >= 2 && d <= 4 && (h < 12 || h > 14) ? "карточки" : "карточек"}`;
};

const NEW_TITLE = "Новый раздел";

/** The library's sections: their order, names, icons, topics and how they are practised. Saved as they are edited. */
export function LibrarySettings() {
  const shelves = useShelves();
  const items = useData((s) => s.items);
  const edit = useData((s) => s.editLibrary);
  const [open, setOpen] = useState<string | null>(null);
  const count = (id: string) => items.filter((i) => shelfOf(i, shelves).id === id).length;

  const add = () => {
    const id = `shelf-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const icon = SHELF_ICONS.find((x) => !shelves.some((s) => s.icon === x.id)) ?? SHELF_ICONS[0];
    edit((lib) => addShelf(lib, { id, title: NEW_TITLE, icon: icon.id, base: "technique" }));
    setOpen(id);
  };

  return (
    <div className="space-y-2">
      {shelves.map((s, i) => {
        const on = open === s.id;
        return (
          <Card key={s.id} className="p-0">
            <div className="flex items-center gap-1 pr-2">
              <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : s.id)} className={cn("flex min-w-0 flex-1 items-center gap-3 rounded-3xl p-3 text-left", FOCUS)}>
                <IconTile icon={shelfIcon(s.icon)} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{s.title}</span>
                  <span className="block truncate text-xs text-muted">{[cards(count(s.id)), ...(s.topics ?? [])].join(" · ")}</span>
                </span>
                <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", on && "rotate-180")} />
              </button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Поднять «${s.title}» выше`}
                disabled={i === 0}
                onClick={() => edit((lib) => raiseShelf(lib, s.id))}
              >
                <ArrowUp className="size-4" />
              </Button>
            </div>
            {on && <Editor shelf={s} count={count(s.id)} others={shelves.filter((x) => x.id !== s.id)} />}
          </Card>
        );
      })}
      <Button variant="secondary" onClick={add} className="w-full">
        <Plus className="size-4" /> Добавить раздел
      </Button>
    </div>
  );
}

const Label = ({ children }: { children: string }) => <div className="pb-1.5 text-xs font-medium text-muted">{children}</div>;

function Editor({ shelf, count, others }: { shelf: Shelf; count: number; others: Shelf[] }) {
  const edit = useData((s) => s.editLibrary);
  // A section just made waits for its name.
  const shown = shelf.title === NEW_TITLE ? "" : shelf.title;
  const [title, setTitle] = useState(shown);
  const [removing, setRemoving] = useState(false);

  const remove = (to: Shelf) => {
    edit((lib) => removeShelf(lib, shelf.id, to.id));
    toast.success("Раздел удалён", count ? { description: `${cards(count)} — теперь в «${to.title}»` } : undefined);
  };

  return (
    <div className="space-y-4 border-t border-line/70 p-3 pt-4">
      <div>
        <Label>Название</Label>
        <Input
          value={title}
          maxLength={40}
          placeholder={NEW_TITLE}
          autoFocus={!shown}
          onChange={(e) => {
            setTitle(e.target.value);
            // A section can't be left without a name: an empty field keeps the last one.
            const name = e.target.value.trim();
            if (name) edit((lib) => updateShelf(lib, shelf.id, { title: name }));
          }}
          onBlur={() => setTitle(shown)}
          aria-label="Название раздела"
        />
      </div>
      <div>
        <Label>Иконка</Label>
        <div role="group" aria-label="Иконка раздела" className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1">
          {SHELF_ICONS.map(({ id, title: name, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-label={name}
              title={name}
              aria-pressed={shelf.icon === id}
              onClick={() => edit((lib) => updateShelf(lib, shelf.id, { icon: id }))}
              className={cn(
                "flex h-11 items-center justify-center rounded-xl text-muted transition-colors",
                FOCUS,
                shelf.icon === id ? "bg-accent/12 text-accent ring-1 ring-accent" : "hover:bg-surface-2",
              )}
            >
              <Icon className="size-5" />
            </button>
          ))}
        </div>
      </div>
      <div>
        <Label>Как занимаюсь</Label>
        <div role="group" aria-label="Как занимаюсь" className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {BASES.map((b) => (
            <button
              key={b.base}
              type="button"
              aria-pressed={shelf.base === b.base}
              onClick={() => edit((lib) => updateShelf(lib, shelf.id, { base: b.base }))}
              className={cn("min-h-10 rounded-xl border border-line px-2 text-sm font-medium transition-colors", FOCUS, shelf.base === b.base && "border-accent bg-accent/12 text-accent")}
            >
              {b.title}
            </button>
          ))}
        </div>
        <p className="pt-1.5 text-xs text-muted">{BASES.find((b) => b.base === shelf.base)?.hint}</p>
      </div>
      <div>
        <Label>Темы</Label>
        <Topics shelf={shelf} />
      </div>
      {others.length > 0 &&
        (!removing ? (
          <Button variant="destructive-ghost" onClick={() => setRemoving(true)} className="w-full">
            <Trash2 className="size-4" /> Удалить раздел
          </Button>
        ) : count ? (
          <div className="space-y-2">
            <p className="text-sm">В разделе {cards(count)}. Куда перенести?</p>
            <div className="flex flex-wrap gap-1.5">
              {others.map((o) => {
                const Icon = shelfIcon(o.icon);
                return (
                  <Button key={o.id} variant="secondary" size="sm" onClick={() => remove(o)}>
                    <Icon className="size-4" /> {o.title}
                  </Button>
                );
              })}
              <Button variant="ghost" size="sm" onClick={() => setRemoving(false)}>
                Отмена
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button variant="destructive" onClick={() => remove(others[0])} className="flex-1">
              <Trash2 /> Да, удалить
            </Button>
            <Button variant="secondary" onClick={() => setRemoving(false)} className="flex-1">
              Отмена
            </Button>
          </div>
        ))}
    </div>
  );
}

/** Tap a topic to rename it, the cross removes it; the cards follow. */
function Topics({ shelf }: { shelf: Shelf }) {
  const { editLibrary: edit, items } = useData();
  const shelves = useShelves();
  /** The topic being renamed; "" for a new one. */
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const begin = (t: string) => {
    setEditing(t);
    setDraft(t);
  };
  const commit = () => {
    const name = draft.trim();
    if (editing !== null && name && name !== editing) edit((lib) => (editing ? renameTopic(lib, shelf.id, editing, name) : addTopic(lib, shelf.id, name)));
    setEditing(null);
  };
  const remove = (t: string) => {
    const n = items.filter((i) => i.category === t && shelfOf(i, shelves).id === shelf.id).length;
    edit((lib) => renameTopic(lib, shelf.id, t));
    if (n) toast(`Тема «${t}» убрана`, { description: `${cards(n)} — теперь без темы` });
  };
  const field = (
    <input
      autoFocus
      value={draft}
      maxLength={30}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") setEditing(null);
      }}
      aria-label="Название темы"
      placeholder="Название темы"
      className="h-9 w-40 rounded-xl border border-accent bg-surface px-3 text-base outline-none sm:text-sm"
    />
  );
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {(shelf.topics ?? []).map((t) =>
        editing === t ? (
          <span key={t}>{field}</span>
        ) : (
          <span key={t} className="flex h-9 items-center rounded-xl bg-surface-2 text-sm">
            <button type="button" aria-label={`Переименовать тему «${t}»`} onClick={() => begin(t)} className={cn("h-full rounded-xl pl-3 pr-1", FOCUS)}>
              {t}
            </button>
            <button
              type="button"
              aria-label={`Убрать тему «${t}»`}
              onClick={() => remove(t)}
              className={cn("flex h-full w-8 items-center justify-center rounded-xl text-muted hover:text-fg", FOCUS)}
            >
              <X className="size-3.5" />
            </button>
          </span>
        ),
      )}
      {editing === "" ? (
        field
      ) : (
        <button type="button" onClick={() => begin("")} className={cn("flex h-9 items-center gap-1 rounded-xl border border-dashed border-line px-3 text-sm text-muted hover:text-fg", FOCUS)}>
          <Plus className="size-3.5" /> Тема
        </button>
      )}
    </div>
  );
}
