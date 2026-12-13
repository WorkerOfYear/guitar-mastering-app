import { Link, useSearchParams } from "react-router-dom";
import { m } from "motion/react";
import { Check, ChevronRight, Inbox, Pin, Plus } from "lucide-react";
import { Button, Card, Chip, Progress } from "@/components/ui";
import { IconTile, shelfIcon } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/Placeholder";
import { cleanBpm, targetBpm } from "@/lib/progress";
import { localDate } from "@/lib/date";
import { blocksOf, isMastered } from "@/lib/library";
import { shelfOf, topicOf } from "@/lib/shelves";
import { BLOCK_META } from "./blocks";
import { KindFilter, type Kind } from "./KindFilter";
import { useData, useShelves } from "@/store/data";
import type { Item } from "@/shared/types";

/** Under the title: the topic and what the item is made of ("Видео · Гриф · Метроном"). */
const subtitle = (item: Item, topic?: string) => [topic, ...new Set(blocksOf(item).map((b) => BLOCK_META[b].title))].filter(Boolean).join(" · ");

type Filter = "all" | "open" | "done";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "Все" },
  { value: "open", label: "В работе" },
  { value: "done", label: "Разобрано" },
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
  const open = shelves.find((s) => s.id === params.get("kind"));
  const kind: Kind = open?.id ?? "all";
  const pieces = open?.base === "song";
  // Only pieces are marked learned and filtered by it.
  const filter = (pieces && ["open", "done"].includes(params.get("show") ?? "") ? params.get("show") : "all") as Filter;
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
    <div className="space-y-3">
      <PageHeader title="Библиотека" action={addButton} />
      <KindFilter library items={live} value={kind} onChange={(v) => setQuery({ kind: v === "all" ? null : v, show: null })} />
      {pieces && shelf.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            {FILTERS.map((f) => (
              <Chip key={f.value} active={filter === f.value} onClick={() => setQuery({ show: f.value === "all" ? null : f.value })}>
                {f.label}
              </Chip>
            ))}
          </div>
          <span className="shrink-0 text-xs text-muted tabular-nums">
            разобрано {doneCount} из {shelf.length}
          </span>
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
              <m.div key={item.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.03 }}>
                <Link to={`/library/${item.id}`} className="block">
                  <Card className="flex items-center gap-3 p-3 transition-transform active:scale-[0.99]">
                    <IconTile icon={shelfIcon(shelfOf(item, shelves).icon)} />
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
                  </Card>
                </Link>
              </m.div>
            );
          })}
        </div>
        ))
      )}
    </div>
  );
}
