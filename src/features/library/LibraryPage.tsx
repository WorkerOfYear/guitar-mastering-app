import { Link, useSearchParams } from "react-router-dom";
import { m } from "motion/react";
import { toast } from "sonner";
import { Check, ChevronDown, ChevronRight, Inbox, ListFilter, Pin, Plus } from "lucide-react";
import { Button, Card, Progress } from "@/components/ui";
import { PickMenu } from "@/components/ui/PickMenu";
import { IconTile, shelfIcon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/Placeholder";
import { cleanBpm, targetBpm } from "@/lib/progress";
import { localDate } from "@/lib/date";
import { cn } from "@/lib/utils";
import { blocksOf, isMastered } from "@/lib/library";
import { shelfOf, shelfPatch, topicOf } from "@/lib/shelves";
import { BLOCK_META } from "./blocks";
import { useCardDrag } from "./CardDrag";
import { KindFilter, type Kind } from "./KindFilter";
import { useData, useShelves } from "@/store/data";
import type { Item } from "@/shared/types";

/** Under the title: the topic and what the item is made of ("Видео · Гриф · Метроном"). */
const subtitle = (item: Item, topic?: string) => [topic, ...new Set(blocksOf(item).map((b) => BLOCK_META[b].title))].filter(Boolean).join(" · ");

type Filter = "all" | "open" | "done";
const FILTERS: { value: Filter; title: string }[] = [
  { value: "all", title: "Все" },
  { value: "open", title: "В работе" },
  { value: "done", title: "Разобрано" },
];

/**
 * One list of everything, narrowed by section. Pieces carry the user's own "Разобрано" mark and can be filtered by it;
 * a section with topics comes grouped by them.
 */
export function LibraryPage() {
  const { items: all, log } = useData();
  const today = localDate();
  const [params, setParams] = useSearchParams();
  const shelves = useShelves();
  const move = useMove();
  const drag = useCardDrag(move);
  const open = shelves.find((s) => s.id === params.get("kind"));
  const kind: Kind = open?.id ?? "all";
  const pieces = open?.base === "song";
  // Only pieces are marked learned and filtered by it.
  const filter = (pieces && ["open", "done"].includes(params.get("show") ?? "") ? params.get("show") : "all") as Filter;
  const shown = FILTERS.find((f) => f.value === filter)!;
  const setQuery = (patch: Record<string, string | null>) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        for (const [k, v] of Object.entries(patch)) v ? next.set(k, v) : next.delete(k);
        return next;
      },
      { replace: true },
    );

  const live = all.filter((i) => i.status !== "archived" && !i.warmup);
  const shelf = live.filter((i) => kind === "all" || shelfOf(i, shelves).id === kind);
  const doneCount = shelf.filter(isMastered).length;
  const items = shelf.filter((i) => (filter === "all" ? true : filter === "done" ? isMastered(i) : !isMastered(i)));

  // Small and quiet; the form starts with the section being looked at.
  const addButton = (
    <Button asChild variant="secondary" size="sm" className="h-9 gap-1 px-3 hover:bg-accent/15 hover:text-accent">
      <Link to={kind === "all" ? "/library/new" : `/library/new?kind=${kind}`}>
        <Plus className="size-4" /> Добавить
      </Link>
    </Button>
  );
  const groups: { title?: string; items: Item[] }[] =
    open?.topics?.length && items.some((i) => topicOf(i, shelves))
      ? [...open.topics, undefined].map((t) => ({ title: t ?? "Без темы", items: items.filter((i) => topicOf(i, shelves) === t) })).filter((g) => g.items.length)
      : [{ items }];

  return (
    <div ref={drag.list} className="space-y-3">
      {drag.overlay}
      <PageHeader title="Библиотека" action={addButton} />
      <KindFilter library items={live} value={kind} onChange={(v) => setQuery({ kind: v === "all" ? null : v, show: null })} />
      {pieces && shelf.length > 0 && (
        // A line of text with a menu, not more chips: those would read as a second row of sections.
        <div className="flex items-center justify-between gap-2 pl-1 text-xs text-muted">
          <span className="tabular-nums">
            Разобрано {doneCount} из {shelf.length}
          </span>
          <PickMenu align="end" value={filter} options={FILTERS} onPick={(v) => setQuery({ show: v === "all" ? null : v })}>
            <button
              type="button"
              aria-label={`Показывать: ${shown.title}. Изменить`}
              className={cn(
                "-my-1.5 flex h-9 items-center gap-1.5 rounded-xl px-2 font-medium outline-none transition-colors hover:text-fg focus-visible:ring-2 focus-visible:ring-ring/60",
                filter !== "all" && "text-accent hover:text-accent",
              )}
            >
              <ListFilter className="size-3.5" /> {shown.title} <ChevronDown className="size-3.5 opacity-60" />
            </button>
          </PickMenu>
        </div>
      )}
      {items.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-12 text-center text-sm text-muted">
          <Inbox className="size-10 opacity-50" />
          {shelf.length ? "Ничего подходящего" : live.length ? "Здесь пока пусто" : "Библиотека пока пуста"}
        </div>
      ) : (
        groups.map((g) => (
        <div key={g.title ?? "all"} className="space-y-2">
          {g.title && <h2 className="px-1 pt-1 text-xs font-medium text-muted">{g.title}</h2>}
          {g.items.map((item, i) => {
            // Tempo progress is for later; for now only pieces show it.
            const piece = item.type === "song";
            const sub = subtitle(item, g.title ? undefined : topicOf(item, shelves));
            const clean = piece ? cleanBpm(log, { itemId: item.id }, today) : null;
            const target = piece ? targetBpm(item) : null;
            const mastered = piece && isMastered(item);
            return (
              <m.div key={item.id} {...drag.handlers(item)} className={cn("select-none [-webkit-touch-callout:none]", drag.dragged === item.id && "*:opacity-40")} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.03 }}>
                <Card className="flex items-stretch p-0 transition-transform has-[a:active]:scale-[0.99]">
                  <MoveButton item={item} />
                  <Link draggable={false} to={`/library/${item.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-r-3xl py-3 pr-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 truncate font-semibold">
                        {item.pinned && <Pin className="size-3.5 shrink-0 text-accent" />}
                        <span className="truncate">{item.title}</span>
                      </div>
                      {sub && <div className="truncate text-xs text-muted">{sub}</div>}
                      {target ? <Progress className="mt-2 h-1.5" value={((clean ?? 0) / target) * 100} /> : null}
                    </div>
                    {target ? (
                      <div className="shrink-0 text-right text-sm tabular-nums">
                        <b>{clean ?? "—"}</b>
                        <span className="text-muted">/{target}</span>
                      </div>
                    ) : null}
                    {mastered ? <Check className="size-5 shrink-0 text-good" aria-label="Разобрано" /> : null}
                    <ChevronRight className="size-4 shrink-0 text-muted" />
                  </Link>
                </Card>
              </m.div>
            );
          })}
        </div>
        ))
      )}
    </div>
  );
}

/** Puts a card into another section or gives it another topic, with a way back. */
function useChange() {
  const updateItem = useData((s) => s.updateItem);
  return (item: Item, patch: Partial<Item>, done: string) => {
    const { type, shelf, blocks, category } = item;
    updateItem(item.id, patch);
    // In a filtered list the card is gone at once: say where it went, and let a slip be taken back.
    toast(done, { description: item.title, action: { label: "Вернуть", onClick: () => updateItem(item.id, { type, shelf, blocks, category }) } });
  };
}

function useMove() {
  const shelves = useShelves();
  const change = useChange();
  return (item: Item, id: string) => {
    const to = shelves.find((s) => s.id === id);
    if (to) change(item, shelfPatch(item, to, shelves), `Теперь в «${to.title}»`);
  };
}

/** The card's icon is its section's: tapping it moves the card to another one, or gives it a topic, without opening it. */
function MoveButton({ item }: { item: Item }) {
  const shelves = useShelves();
  const change = useChange();
  const move = useMove();
  const shelf = shelfOf(item, shelves);
  return (
    <PickMenu
      title="Раздел"
      value={shelf.id}
      options={shelves.map((s) => ({ value: s.id, title: s.title, icon: shelfIcon(s.icon) }))}
      onPick={(id) => move(item, id)}
      more={
        shelf.topics?.length
          ? {
              title: "Тема",
              value: topicOf(item, shelves) ?? "",
              options: [...shelf.topics, ""].map((t) => ({ value: t, title: t || "Без темы" })),
              onPick: (t) => change(item, { category: t || undefined }, t ? `Тема: «${t}»` : "Теперь без темы"),
            }
          : undefined
      }
    >
      <button
        type="button"
        aria-label={`Раздел «${shelf.title}»: ${item.title}. Изменить`}
        title="Изменить раздел"
        className="group flex shrink-0 items-center rounded-l-3xl p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <span className="relative">
          <IconTile icon={shelfIcon(shelf.icon)} className="transition-colors group-hover:bg-accent/20 group-data-[state=open]:bg-accent/25" />
          {/* The mark that the icon opens a list. */}
          <span className="absolute -bottom-0.5 -right-0.5 flex size-4 items-center justify-center rounded-full border border-line bg-surface text-muted">
            <ChevronDown className="size-2.5" />
          </span>
        </span>
      </button>
    </PickMenu>
  );
}
