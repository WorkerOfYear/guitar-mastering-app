import {
  AudioLines,
  BookOpen,
  Bookmark,
  Brain,
  Disc3,
  Drum,
  Dumbbell,
  Ear,
  Flame,
  GraduationCap,
  Guitar,
  Hand,
  Headphones,
  Heart,
  KeyboardMusic,
  Lightbulb,
  ListMusic,
  Mic,
  Music2,
  Music4,
  Palette,
  Piano,
  Puzzle,
  Radio,
  Repeat,
  Shuffle,
  Sparkles,
  Spline,
  Star,
  Target,
  Timer,
  Trophy,
  Video,
  Waves,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { BlockKind } from "@/shared/types";

/** Icons for blocks; the emoji in BLOCK_META stay for bot messages. */
export const BLOCK_ICON: Record<BlockKind, LucideIcon> = {
  warmup: Flame,
  new: Puzzle,
  review: Repeat,
  improv: Guitar,
};

/** What a library section's icon is picked from. The ids are stored with the sections: don't rename them. */
export const SHELF_ICONS: { id: string; title: string; icon: LucideIcon }[] = [
  { id: "note", title: "Нота", icon: Music2 },
  { id: "dumbbell", title: "Гантель", icon: Dumbbell },
  { id: "curve", title: "Кривая", icon: Spline },
  { id: "cap", title: "Шапочка выпускника", icon: GraduationCap },
  { id: "guitar", title: "Гитара", icon: Guitar },
  { id: "notes", title: "Ноты", icon: Music4 },
  { id: "list", title: "Список песен", icon: ListMusic },
  { id: "mic", title: "Микрофон", icon: Mic },
  { id: "headphones", title: "Наушники", icon: Headphones },
  { id: "ear", title: "Ухо", icon: Ear },
  { id: "audio", title: "Звук", icon: AudioLines },
  { id: "waves", title: "Волны", icon: Waves },
  { id: "disc", title: "Пластинка", icon: Disc3 },
  { id: "radio", title: "Радио", icon: Radio },
  { id: "drum", title: "Барабан", icon: Drum },
  { id: "piano", title: "Пианино", icon: Piano },
  { id: "keys", title: "Клавиши", icon: KeyboardMusic },
  { id: "hand", title: "Рука", icon: Hand },
  { id: "video", title: "Видео", icon: Video },
  { id: "book", title: "Книга", icon: BookOpen },
  { id: "bulb", title: "Лампочка", icon: Lightbulb },
  { id: "brain", title: "Мозг", icon: Brain },
  { id: "target", title: "Цель", icon: Target },
  { id: "timer", title: "Таймер", icon: Timer },
  { id: "repeat", title: "Повтор", icon: Repeat },
  { id: "shuffle", title: "Вперемешку", icon: Shuffle },
  { id: "zap", title: "Молния", icon: Zap },
  { id: "flame", title: "Огонь", icon: Flame },
  { id: "sparkles", title: "Искры", icon: Sparkles },
  { id: "palette", title: "Палитра", icon: Palette },
  { id: "star", title: "Звезда", icon: Star },
  { id: "heart", title: "Сердце", icon: Heart },
  { id: "bookmark", title: "Закладка", icon: Bookmark },
  { id: "trophy", title: "Кубок", icon: Trophy },
];
export const shelfIcon = (id: string): LucideIcon => SHELF_ICONS.find((x) => x.id === id)?.icon ?? Music2;

/** Tinted rounded square with an icon — used in lists and plan cards. */
export function IconTile({ icon: Icon, className = "" }: { icon: LucideIcon; className?: string }) {
  return (
    <span className={`flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent/12 text-accent ${className}`}>
      <Icon className="size-5" />
    </span>
  );
}
