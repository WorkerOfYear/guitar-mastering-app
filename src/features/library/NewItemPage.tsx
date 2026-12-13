import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ChevronDown, LoaderCircle, Plus } from "lucide-react";
import { Button, Input, Textarea } from "@/components/ui";
import { PickMenu } from "@/components/ui/PickMenu";
import { PageHeader } from "@/components/ui/Placeholder";
import { DEFAULT_BOARD, TheoryPicker } from "@/components/fretboard/TheoryPicker";
import { shelfIcon } from "@/components/ui/icons";
import { BlockPicker, BlockShell, EXERCISE_BLOCKS, PIECE_BLOCKS } from "./blocks";
import { MetronomeBlock } from "./ItemBlocks";
import { FORM_REPEAT, ScoreFields, VideoField, formBlockTitle, useFormBlocks } from "./newItemParts";
import { nthOf, videosPatch } from "@/lib/library";
import { defaultTitle, wordsOf } from "@/lib/shelves";
import { saveTabFile } from "@/lib/tabFiles";
import { fileTitle, songQuery, youtubeTitle } from "@/lib/titles";
import { choiceOf, theoryView } from "@/music/theoryView";
import { useData, useShelves } from "@/store/data";
import type { BlockId, Item, TheoryLink } from "@/shared/types";

/**
 * A new item for any section, put together from blocks; each one is set up right here, or later on its card.
 * The section can be switched at any time: what is filled in stays.
 */
export function NewItemPage() {
  const { items, addItem, updateItem } = useData();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const shelves = useShelves();
  const [kind, setKind] = useState(params.get("kind"));
  const shelf = shelves.find((s) => s.id === kind) ?? shelves.find((s) => s.base === "technique") ?? shelves[0];
  const [topic, setTopic] = useState<string | null>(null);
  const picked = topic && shelf.topics?.includes(topic) ? topic : undefined;
  const [lead, name] = wordsOf(shelf).fresh;
  const piece = shelf.base === "song";
  const from = piece ? PIECE_BLOCKS : EXERCISE_BLOCKS;
  const [title, setTitle] = useState("");
  const [videoTitle, setVideoTitle] = useState<string | null>(null);
  const [tabFile, setTabFile] = useState<File | null>(null);
  const [board, setBoard] = useState<TheoryLink>(DEFAULT_BOARD);
  const [tempo, setTempo] = useState<{ startBpm: number | null; targetBpm: number | null }>({
    startBpm: 60,
    targetBpm: 120,
  });
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const form = useFormBlocks();
  const { blocks, has } = form;
  const videoLinks = form;
  const video = videoLinks.first?.video ?? null;
  const videoError = videoLinks.error;

  // The video's title goes into the field, to be corrected there. A name the user typed or corrected stays.
  const filled = useRef("");
  const fillTitle = (next: string) => {
    const last = filled.current;
    filled.current = next;
    setTitle((now) => (!now.trim() || now === last ? next : now));
  };

  useEffect(() => {
    setVideoTitle(null);
    fillTitle("");
    // Instagram's oEmbed needs an app token, so only YouTube gives a title (of the first video).
    if (!video?.youtubeId || !videoLinks.first) return;
    const ctl = new AbortController();
    void youtubeTitle(videoLinks.first.link, ctl.signal).then((t) => {
      if (ctl.signal.aborted) return;
      setVideoTitle(t);
      fillTitle(t ?? "");
    });
    return () => ctl.abort();
  }, [video?.youtubeId]);

  // Left untitled: the video's title, the notes file's name, the scale or chord on the neck, else "Упражнение N", "Лик N".
  const suggestion =
    (video && videoTitle) ||
    (has("score") && tabFile && fileTitle(tabFile.name)) ||
    (has("board") && !piece && theoryView(choiceOf(board)).title) ||
    defaultTitle(items, shelf, shelves);
  const finalTitle = title.trim() || suggestion;
  // A piece's video says who plays what; otherwise search by the title.
  const query = piece && video && videoTitle ? songQuery(videoTitle) : finalTitle;

  const create = async () => {
    if (videoError) return;
    setBusy(true);
    try {
      const fields: Partial<Item> = {
        ...(videoLinks.videos.length ? videosPatch(videoLinks.videos) : {}),
        ...(has("board") && !piece ? { theory: board } : {}),
        ...(has("metronome") && !piece ? tempo : {}),
        ...(has("notes") ? { notes } : {}),
      };
      const id = addItem({
        title: finalTitle,
        type: shelf.base,
        shelf: shelf.id,
        // No queue/active choice: what gets played is set in the plan builder.
        status: "active",
        blocks: form.finalBlocks().filter((b) => from.includes(b)),
        ...(piece ? { sections: [] } : {}),
        ...(picked ? { category: picked } : {}),
        links: videoLinks.links,
        ...fields,
      });
      if (tabFile && has("score")) {
        await saveTabFile(id, await tabFile.arrayBuffer());
        updateItem(id, { tabFile: { name: tabFile.name, size: tabFile.size } });
      }
      navigate(`/library/${id}`, { replace: true, state: { fresh: true } });
    } catch (e) {
      toast.error("Не удалось сохранить файл", { description: (e as Error).message });
      setBusy(false);
    }
  };

  const body = (id: BlockId, i: number) => {
    switch (id) {
      case "video":
        return (
          <div>
            <VideoField {...form.field(nthOf(blocks, i))} autoFocus />
          </div>
        );
      case "score":
        return (
          <div className="space-y-3">
            <ScoreFields
              // A piece's notes are usually found on the web, an exercise's come from a file.
              key={piece ? "piece" : "other"}
              file={tabFile}
              onFile={setTabFile}
              query={query}
              auto={piece && !!(video && videoTitle)}
              initialMode={piece ? "search" : "file"}
            />
          </div>
        );
      case "board":
        return (
          <div>
            <TheoryPicker value={board} onChange={setBoard} />
          </div>
        );
      case "metronome":
        return <MetronomeBlock item={tempo} update={(p) => setTempo((t) => ({ ...t, ...p }))} />;
      case "notes":
        return (
          <div>
            <Textarea autoFocus value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Мысли: что запомнить, что не выходит" />
          </div>
        );
      case "recorder":
        return <p className="text-sm text-muted">Кнопка «Записать игру» появится на занятии и в карточке — записи можно будет послушать потом.</p>;
    }
  };

  return (
    <div className="space-y-4">
      {/* The heading itself picks the section, and the line under it the topic: usually both are right already. */}
      <PageHeader
        title={
          // A long name goes to the second line rather than being cut.
          <span className="block whitespace-normal pb-1">
            {lead}{" "}
            <PickMenu
              value={shelf.id}
              options={shelves.map((s) => ({ value: s.id, title: s.title, icon: shelfIcon(s.icon) }))}
              onPick={setKind}
            >
              <button
                type="button"
                aria-label={`Раздел: ${shelf.title}. Изменить`}
                className="max-w-full rounded-lg text-left text-accent underline decoration-accent/50 decoration-dashed decoration-2 underline-offset-4 outline-none focus-visible:bg-accent/12"
              >
                {name}
                <ChevronDown className="ml-0.5 inline size-5 opacity-70" />
              </button>
            </PickMenu>
          </span>
        }
        subtitle={
          !!shelf.topics?.length && (
            <PickMenu value={picked ?? ""} options={[...shelf.topics, ""].map((t) => ({ value: t, title: t || "Без темы" }))} onPick={(t) => setTopic(t || null)}>
              <button
                type="button"
                aria-label={`Тема: ${picked ?? "без темы"}. Изменить`}
                className="-mb-2 flex h-9 items-center gap-1 rounded-lg outline-none focus-visible:bg-accent/12"
              >
                Тема: <span className={picked && "font-medium text-accent"}>{picked ?? "не выбрана"}</span>
                <ChevronDown className="size-3.5 opacity-70" />
              </button>
            </PickMenu>
          )
        }
      />
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={suggestion} aria-label="Название" />
      {blocks.map((id, i) => from.includes(id) && (
        <BlockShell key={`${id}:${nthOf(blocks, i)}`} id={id} title={formBlockTitle(blocks, i)} onRemove={() => form.removeAt(i)}>
          {body(id, i)}
        </BlockShell>
      ))}
      {!blocks.length && <p className="px-1 text-sm text-muted">Собери карточку из блоков — добавь то, что нужно:</p>}
      <BlockPicker from={from} have={blocks} onAdd={form.add} repeat={FORM_REPEAT} />
      <Button size="lg" disabled={videoError || busy} onClick={() => void create()} className="w-full">
        {busy ? <LoaderCircle className="animate-spin" /> : <Plus />} Создать
      </Button>
    </div>
  );
}
