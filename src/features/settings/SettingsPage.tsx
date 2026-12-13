import { useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { Link, Navigate, useParams } from "react-router-dom";
import { CalendarDays, ChevronRight, Database, Download, Guitar, Library, Moon, Palette, Server, Sun, Upload, type LucideIcon } from "lucide-react";
import { Button, Card, NumberField, Segmented, Toggle } from "@/components/ui";
import { BLOCK_ICON } from "@/components/ui/icons";
import { haptic } from "@/app/telegram";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/ui/Placeholder";
import { localDate } from "@/lib/date";
import { exportData, useData, useShelves, type DataState } from "@/store/data";
import { useSettings } from "@/store/settings";
import { BLOCK_META, type BlockKind } from "@/shared/types";
import { LibrarySettings } from "./LibrarySettings";
import { SyncCard } from "./SyncCard";

type SectionId = "practice" | "library" | "look" | "fretboard" | "server" | "backup";

/** The settings' categories: a list on phones (each opens its own screen), a menu on the left on wide screens. */
const SECTIONS: { id: SectionId; title: string; icon: LucideIcon }[] = [
  { id: "practice", title: "Занятие", icon: CalendarDays },
  { id: "library", title: "Библиотека", icon: Library },
  { id: "look", title: "Оформление", icon: Palette },
  { id: "fretboard", title: "Гриф", icon: Guitar },
  { id: "server", title: "Сервер и Telegram", icon: Server },
  { id: "backup", title: "Бэкап", icon: Database },
];

const THEME_LABEL = { auto: "Авто", dark: "Тёмная", light: "Светлая" } as const;

const DAY_LABELS = ["ВС", "ПН", "ВТ", "СР", "ЧТ", "ПТ", "СБ"];

export function SettingsPage() {
  const { fretboard, setFretboard, theme, setTheme } = useSettings();
  const { practice, setPractice, replaceAll } = useData();
  const shelves = useShelves();
  const file = useRef<HTMLInputElement>(null);

  const download = () => {
    const blob = new Blob([JSON.stringify(exportData(), null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `guitar-backup-${localDate()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const restore = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as DataState;
      if (!Array.isArray(data.items) || !Array.isArray(data.log)) throw new Error("bad");
      replaceAll(data);
      toast.success("Бэкап загружен", { description: `${data.items.length} элементов, ${data.sessions?.length ?? 0} занятий` });
    } catch {
      toast.error("Не удалось прочитать файл", { description: "Это точно бэкап этого приложения?" });
    }
  };

  const { section } = useParams();
  const current = SECTIONS.find((x) => x.id === section);
  if (section && !current) return <Navigate to="/settings" replace />;
  // A wide screen with no category chosen shows the first one next to the menu.
  const shown = current ?? SECTIONS[0];

  const minutes = Object.values(practice.blocks).reduce((a, b) => a + b, 0);
  const summary: Partial<Record<SectionId, string>> = {
    practice: `${minutes} мин · ${practice.days.map((d) => DAY_LABELS[d]).join(" ")}`,
    library: shelves.map((s) => s.title).join(" · "),
    look: THEME_LABEL[theme as keyof typeof THEME_LABEL],
    fretboard: `${fretboard.frets} ладов${fretboard.leftHanded ? " · для левши" : ""}`,
    backup: "в файл и из файла",
  };
  const bodies: Record<SectionId, ReactNode> = {
    library: <LibrarySettings />,
    practice: (
      <Card className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {(Object.keys(practice.blocks) as BlockKind[]).map((k) => {
            const Icon = BLOCK_ICON[k];
            return (
              <NumberField
                key={k}
                label={
                  <span className="flex items-center gap-1">
                    <Icon className="size-3.5 text-accent" /> {BLOCK_META[k].title}, мин
                  </span>
                }
                value={practice.blocks[k]}
                onChange={(v) => setPractice({ blocks: { ...practice.blocks, [k]: v } })}
              />
            );
          })}
        </div>
        <div>
          <div className="pb-2 text-sm">Дни занятий</div>
          <div className="grid grid-cols-7 gap-1.5">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const on = practice.days.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    haptic();
                    setPractice({ days: on ? practice.days.filter((x) => x !== d) : [...practice.days, d].sort() });
                  }}
                  className={cn(
                    "aspect-square rounded-full text-xs font-bold transition-[background-color,color,transform] active:scale-90",
                    on ? "bg-accent text-on-accent" : "bg-surface-2 text-muted",
                  )}
                >
                  {DAY_LABELS[d]}
                </button>
              );
            })}
          </div>
        </div>
        <Toggle
          label="Случайный план на «Сегодня»"
          hint="Первым в списке, до своих планов; собирается из библиотеки по настройкам ниже"
          checked={!practice.hideRandomPlan}
          onChange={(v) => setPractice({ hideRandomPlan: !v })}
        />
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="Нового за занятие" value={practice.maxNew} onChange={(maxNew) => setPractice({ maxNew })} />
          <NumberField
            label="Минут на повторение элемента"
            value={practice.minutesPerReview}
            onChange={(minutesPerReview) => setPractice({ minutesPerReview })}
          />
        </div>
      </Card>
    ),
    look: (
      <Card>
        <Segmented
          value={theme}
          onChange={setTheme}
          options={[
            { value: "auto", label: "Авто" },
            { value: "dark", label: <><Moon /> Тёмная</> },
            { value: "light", label: <><Sun /> Светлая</> },
          ]}
        />
        <p className="mt-2 px-1 text-xs text-muted">Авто — как в Telegram, а в браузере — как в системе.</p>
      </Card>
    ),
    fretboard: (
          <Card>
            <div className="pb-2 text-sm">Количество ладов</div>
            <Segmented
              value={String(fretboard.frets)}
              onChange={(v) => setFretboard({ frets: Number(v) })}
              options={["12", "15", "17", "24"].map((v) => ({ value: v, label: v }))}
            />
            <Toggle label="Для левши" checked={fretboard.leftHanded} onChange={(v) => setFretboard({ leftHanded: v })} />
            <Toggle
              label="Ноты лада за пределами позиции"
              hint="Показывать их на грифе бледным цветом, чтобы видеть, как позиции соединяются"
              checked={fretboard.showOutside}
              onChange={(v) => setFretboard({ showOutside: v })}
            />
          </Card>
    ),
    server: <SyncCard />,
    backup: (
          <Card className="space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={download}>
                <Download className="size-4" /> Сохранить в файл
              </Button>
              <Button variant="secondary" onClick={() => file.current?.click()}>
                <Upload className="size-4" /> Загрузить
              </Button>
            </div>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files?.[0] && restore(e.target.files[0])} />
          </Card>
    ),
  };

  return (
    <div>
      {/* On a phone a category's screen has its own title (and the app's «Назад»); the list keeps «Настройки». */}
      <div className={cn(current && "hidden md:block")}>
        <PageHeader title="Настройки" />
      </div>
      {current && (
        <div className="md:hidden">
          <PageHeader title={current.title} />
        </div>
      )}
      <div className="md:grid md:grid-cols-[13rem_minmax(0,1fr)] md:items-start md:gap-6">
        <nav aria-label="Разделы настроек" className={cn(current && "hidden md:block")}>
          <Card className="overflow-hidden p-0 md:rounded-none md:border-0 md:bg-transparent md:shadow-none">
            {SECTIONS.map((x) => {
              const on = x.id === shown.id;
              return (
                <Link
                  key={x.id}
                  to={`/settings/${x.id}`}
                  // Between categories on a wide screen: one step back still leaves the settings.
                  replace={!!current}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 border-b border-line/70 px-4 py-3 transition-colors last:border-0 active:bg-surface-2",
                    "md:mb-0.5 md:rounded-xl md:border-0 md:px-3 md:py-2 md:text-muted md:hover:bg-surface-2/70",
                    on && "md:bg-surface-2 md:font-semibold md:text-fg",
                  )}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-accent/12 text-accent md:size-7 md:rounded-lg md:bg-transparent">
                    <x.icon className="size-4.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[0.95rem] leading-tight md:text-sm">{x.title}</span>
                    {summary[x.id] && <span className="block truncate text-xs text-muted md:hidden">{summary[x.id]}</span>}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted md:hidden" />
                </Link>
              );
            })}
          </Card>
        </nav>
        <div className={cn(!current && "hidden md:block")}>
          <h2 className="hidden px-1 pb-3 text-lg font-bold md:block">{shown.title}</h2>
          {bodies[shown.id]}
        </div>
      </div>
    </div>
  );
}
