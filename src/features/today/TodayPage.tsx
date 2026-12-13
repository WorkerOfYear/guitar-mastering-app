import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronDown, Dices, Library, ListChecks, Pencil, Play, PlayCircle, Plus, Shuffle } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { IconTile } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/Placeholder";
import { audio } from "@/audio/player";
import { buildPlan, templateSize } from "@/features/session/plan";
import { resolveProgression } from "@/music/improv";
import { unitTitle } from "@/lib/progress";
import { cn } from "@/lib/utils";
import { useData } from "@/store/data";
import { useFree } from "@/store/free";
import { useSession } from "@/store/session";
import { BLOCK_META, type PlanBlock, type SavedPlan } from "@/shared/types";

export function TodayPage() {
  const data = useData();
  const { active, start } = useSession();
  const freeActive = useFree((s) => !!s.active);
  const navigate = useNavigate();
  const plans = data.plans ?? [];

  /** Starts a session from a plan; a saved plan's `planId` is remembered as the last one played. */
  const begin = (plan: PlanBlock[], planId?: string) => {
    audio(); // unlock sound inside the tap
    const task = plan.find((b) => b.improv)?.improv;
    if (task) data.pushRecentKey(task.key);
    if (planId && data.planId !== planId) data.choosePlan(planId);
    start(plan);
    navigate("/session");
  };

  return (
    <div>
      <PageHeader
        title="План занятия"
        subtitle={new Date().toLocaleDateString("ru-RU", { weekday: "long", day: "numeric", month: "long" })}
      />
      {active ? (
        <Button asChild size="xl" className="w-full">
          <Link to="/session">
            <PlayCircle className="size-6" />
            Вернуться к занятию
          </Link>
        </Button>
      ) : (
        <>
          {data.items.length === 0 && (
            <Card className="mb-2.5 flex flex-col items-center gap-3 border-dashed py-6 text-center">
              <IconTile icon={Library} />
              <div>
                <div className="font-semibold">Библиотека пока пуста</div>
                <div className="mt-0.5 text-sm text-muted">Добавь упражнения и песни — они появятся в плане</div>
              </div>
              <Button asChild>
                <Link to="/library">
                  <Plus /> Добавить
                </Link>
              </Button>
            </Card>
          )}
          {/* Free mode is no longer offered here; a free session already running can still be finished. */}
          {freeActive && (
            <Button asChild variant="secondary" className="mb-2.5 w-full">
              <Link to="/free">
                <Shuffle /> Вернуться в свободный режим
              </Link>
            </Button>
          )}
          <MyPlans plans={plans} onStart={begin} />
        </>
      )}
    </div>
  );
}

/** Every hand-made plan; a card opens to show what's inside, "Начать" plays it. */
function MyPlans({ plans, onStart }: { plans: SavedPlan[]; onStart: (plan: PlanBlock[], planId?: string) => void }) {
  const { addPlan } = useData();
  const showRandom = useData((s) => !s.practice.hideRandomPlan);
  const navigate = useNavigate();
  const [open, setOpen] = useState<string | null>(null);
  const create = () => navigate(`/settings/plan/${addPlan(`План ${plans.length + 1}`)}`);
  return (
    <div className="space-y-2.5">
      {showRandom && (
        <>
          <RandomPlanCard open={open === RANDOM} onToggle={() => setOpen(open === RANDOM ? null : RANDOM)} onStart={(plan) => onStart(plan)} />
          {/* A quiet line between the random plan and the hand-made ones. */}
          <div className="flex items-center gap-3 px-1 pt-1 text-xs text-muted">
            <span className="h-px flex-1 bg-line" />
            мои планы
            <span className="h-px flex-1 bg-line" />
          </div>
        </>
      )}
      {!plans.length && (
        <Card className="flex flex-col items-center gap-3 border-dashed py-6 text-center">
          <IconTile icon={ListChecks} />
          <div>
            <div className="font-semibold">Своих планов пока нет</div>
            <div className="mt-0.5 text-sm text-muted">Собери план из упражнений библиотеки — и занимайся ровно по нему</div>
          </div>
        </Card>
      )}
      {plans.map((p) => (
        <PlanCard key={p.id} saved={p} open={open === p.id} onToggle={() => setOpen(open === p.id ? null : p.id)} onStart={(plan) => onStart(plan, p.id)} />
      ))}
      <Button variant="dashed" onClick={create} className="w-full">
        <Plus className="size-4" /> Новый план
      </Button>
    </div>
  );
}

const RANDOM = "random";

/** The plan the app picks by itself (see "Нового за занятие" in the settings); "Другой набор" shuffles it. */
function RandomPlanCard({ open, onToggle, onStart }: { open: boolean; onToggle: () => void; onStart: (plan: PlanBlock[]) => void }) {
  const data = useData();
  const [seed, setSeed] = useState(0);
  const plan = useMemo(
    () => buildPlan({ items: data.items, lastPlayed: data.lastPlayed, recentKeys: data.recentKeys, practice: data.practice, shuffle: seed > 0 }),
    [data.items, data.lastPlayed, data.practice, seed],
  );
  const count = plan.reduce((n, b) => n + b.entries.length, 0);
  const total = plan.reduce((sum, b) => sum + b.minutes, 0);
  const reroll = () => setSeed(seed + 1);
  return (
    <Card className="p-0">
      <div className="flex items-center gap-1.5 p-2 pl-3">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2.5 py-2 text-left outline-none">
          <IconTile icon={Dices} />
          <div className="min-w-0 flex-1">
            <div className="font-semibold leading-tight">Случайный план</div>
            <div className="truncate text-xs text-muted">{count ? `${count} упр. · ${total} мин` : "Добавь упражнения в библиотеку"}</div>
          </div>
          <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
        </button>
        <Button size="sm" onClick={() => onStart(plan)} disabled={!count}>
          <Play className="size-4" fill="currentColor" /> Начать
        </Button>
      </div>
      {open && count > 0 && (
        <div className="space-y-2.5 border-t border-line/70 p-3">
          <PlanBlocks plan={plan} />
          <Button variant="ghost" size="sm" className="w-full" onClick={reroll}>
            <Dices className="size-4" /> Другой набор
          </Button>
        </div>
      )}
    </Card>
  );
}

function PlanCard({ saved, open, onToggle, onStart }: { saved: SavedPlan; open: boolean; onToggle: () => void; onStart: (plan: PlanBlock[]) => void }) {
  const data = useData();
  const [seed, setSeed] = useState(0);
  const plan = useMemo(() => buildPlan({ ...data, template: saved }), [data.items, data.lastPlayed, data.practice, saved, seed]);
  const count = templateSize(saved);
  const total = plan.reduce((sum, b) => sum + b.minutes, 0);
  return (
    <Card className="p-0">
      <div className="flex items-center gap-1.5 p-2 pl-3">
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2.5 py-2 text-left outline-none">
          <IconTile icon={ListChecks} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-semibold leading-tight">{saved.name || "План"}</div>
            <div className="truncate text-xs text-muted">{count ? `${count} упр. · ${total} мин` : "Пусто — добавь упражнения"}</div>
          </div>
          <ChevronDown className={cn("size-4 shrink-0 text-muted transition-transform", open && "rotate-180")} />
        </button>
        <Button size="sm" onClick={() => onStart(plan)} disabled={!count}>
          <Play className="size-4" fill="currentColor" /> Начать
        </Button>
      </div>
      {open && (
        <div className="space-y-2.5 border-t border-line/70 p-3">
          {count ? <PlanBlocks plan={plan} onReroll={() => setSeed(seed + 1)} /> : <div className="px-1 text-sm text-muted">В плане пока ничего нет.</div>}
          <Button asChild variant="ghost" size="sm" className="w-full">
            <Link to={`/settings/plan/${saved.id}`}>
              <Pencil className="size-4" /> Изменить план
            </Link>
          </Button>
        </div>
      )}
    </Card>
  );
}

/** The session as a timeline: its blocks down a thin line, each with what it plays and its minutes. */
function PlanBlocks({ plan, onReroll }: { plan: PlanBlock[]; onReroll?: () => void }) {
  const { items } = useData();
  return (
    <ol className="px-1 pt-1">
      {plan.map((b, i) => (
        <li key={b.kind} className="relative pb-4 pl-6 last:pb-1">
          {i < plan.length - 1 && <span aria-hidden className="absolute bottom-0 left-1 top-4 w-px bg-line" />}
          <span aria-hidden className="absolute left-0 top-1 size-2.25 rounded-full bg-accent" />
          <div className="flex items-baseline justify-between gap-3 text-xs text-muted">
            <span>{BLOCK_META[b.kind].title}</span>
            <span className="shrink-0 tabular-nums">{b.minutes} мин</span>
          </div>
          {b.improv ? (
            <ImprovLine improv={b.improv} onReroll={onReroll} />
          ) : b.entries.length ? (
            <ul className="-mx-2">
              {b.entries.map((e) => (
                <li key={`${e.itemId}#${e.sectionId ?? ""}`}>
                  <Link
                    to={`/library/${e.itemId}`}
                    className="flex min-h-9 items-center rounded-xl px-2 py-1 text-[0.95rem] font-medium leading-snug transition-colors hover:bg-surface-2/60 active:bg-surface-2"
                  >
                    <span className="line-clamp-2 min-w-0">
                      {unitTitle(
                        items.find((x) => x.id === e.itemId),
                        e.sectionId,
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="py-1.5 text-sm text-muted">Пусто</div>
          )}
        </li>
      ))}
    </ol>
  );
}

/** `onReroll` adds a dice for another task; without it the task changes with the whole plan. */
function ImprovLine({ improv, onReroll }: { improv: { key: string; progressionId: string; challenge: string }; onReroll?: () => void }) {
  const r = resolveProgression(improv.key, improv.progressionId);
  return (
    <div className="flex items-start gap-2 pt-1.5">
      <div className="min-w-0 flex-1">
        <div className="text-[0.95rem] font-medium leading-snug">{r.keyName}</div>
        <div className="mt-0.5 text-sm text-muted">{r.chords.map((c) => c.symbol).join(" · ")}</div>
        <div className="mt-0.5 text-xs text-muted">{improv.challenge}</div>
      </div>
      {onReroll && (
        <Button variant="ghost" size="icon-sm" onClick={onReroll} aria-label="Другое задание" className="text-muted">
          <Dices />
        </Button>
      )}
    </div>
  );
}
