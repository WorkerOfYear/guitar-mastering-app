import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ChevronDown, Pencil, SearchX, Trash2, type LucideIcon } from "lucide-react";
import { Badge, Button, Card, Input, Toggle } from "@/components/ui";
import { PickMenu } from "@/components/ui/PickMenu";
import { shelfIcon } from "@/components/ui/icons";
import { isExercise, isMastered, masteredPatch } from "@/lib/library";
import { shelfOf, shelfPatch, topicOf, wordsOf } from "@/lib/shelves";
import { ItemBlocks } from "./ItemBlocks";
import { useData, useShelves } from "@/store/data";

export function ItemPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const data = useData();
  const shelves = useShelves();
  const item = data.items.find((i) => i.id === id);
  const [editTitle, setEditTitle] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (!item)
    return (
      <div className="flex flex-col items-center gap-2 pt-12 text-center text-muted">
        <SearchX className="size-10 opacity-50" />
        Элемент не найден
      </div>
    );
  const exercise = isExercise(item);
  const shelf = shelfOf(item, shelves);
  const words = wordsOf(shelf);
  const topic = topicOf(item, shelves);

  const update = (patch: Parameters<typeof data.updateItem>[1]) => data.updateItem(item.id, patch);

  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-wrap gap-1.5">
        <PickBadge
          label="Раздел"
          icon={shelfIcon(shelf.icon)}
          value={shelf.id}
          title={words.one}
          options={shelves.map((s) => ({ value: s.id, title: wordsOf(s).one, icon: shelfIcon(s.icon) }))}
          onPick={(to) => update(shelfPatch(item, shelves.find((s) => s.id === to)!, shelves))}
        />
        {shelf.topics?.length ? (
          <PickBadge
            label="Тема"
            value={topic ?? ""}
            title={topic ?? "Без темы"}
            options={[...shelf.topics, ""].map((t) => ({ value: t, title: t || "Без темы" }))}
            onPick={(t) => update({ category: t || undefined })}
          />
        ) : (
          item.category && <Badge>{item.category}</Badge>
        )}
      </div>
      {/* Plain text until the pencil is tapped — a stray tap shouldn't open the keyboard. */}
      {editTitle ? (
        <Input
          autoFocus
          value={item.title}
          onChange={(e) => update({ title: e.target.value })}
          onBlur={() => setEditTitle(false)}
          onKeyDown={(e) => e.key === "Enter" && setEditTitle(false)}
          aria-label="Название"
          className="text-xl font-bold"
        />
      ) : (
        <div className="flex items-start gap-2">
          <h1 className="min-w-0 flex-1 text-[1.75rem] font-bold leading-tight tracking-tight">{item.title}</h1>
          <Button variant="ghost" size="icon-sm" aria-label="Переименовать" onClick={() => setEditTitle(true)} className="mt-0.5">
            <Pencil className="size-4" />
          </Button>
        </div>
      )}

      <ItemBlocks item={item} />

      {/* Only pieces get the "learned" mark; the rest is practised, not finished. */}
      {!exercise && (
        <Card className="py-1">
          <Toggle label={words.one === "Произведение" ? "Произведение разобрано" : "Разобрано"} checked={isMastered(item)} onChange={(on) => update(masteredPatch(item, on))} />
        </Card>
      )}

      {confirmDelete ? (
        <div className="flex gap-2">
          <Button
            variant="destructive"
            onClick={() => {
              data.removeItem(item.id);
              navigate("/library", { replace: true });
            }}
            className="flex-1"
          >
            <Trash2 /> Да, удалить
          </Button>
          <Button variant="secondary" onClick={() => setConfirmDelete(false)} className="flex-1">
            Отмена
          </Button>
        </div>
      ) : (
        <Button variant="destructive-ghost" onClick={() => setConfirmDelete(true)} className="w-full">
          <Trash2 className="size-4" /> Удалить {words.remove}
        </Button>
      )}
    </div>
  );
}

/** A badge that opens a short list to change what it says. */
function PickBadge<T extends string>({
  label,
  icon: Icon,
  value,
  title,
  options,
  onPick,
}: {
  label: string;
  icon?: LucideIcon;
  value: T;
  title: string;
  options: { value: T; title: string; icon?: LucideIcon }[];
  onPick: (v: T) => void;
}) {
  return (
    <PickMenu value={value} options={options} onPick={onPick}>
      <button type="button" aria-label={`${label}: ${title}. Изменить`} className="-my-1.5 rounded-full py-1.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
        <Badge variant="soft">
          {Icon && <Icon />} {title} <ChevronDown className="opacity-60" />
        </Badge>
      </button>
    </PickMenu>
  );
}
