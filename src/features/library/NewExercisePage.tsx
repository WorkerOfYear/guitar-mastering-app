import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { LoaderCircle, Plus } from "lucide-react";
import { Button, Input, Textarea } from "@/components/ui";
import { PageHeader } from "@/components/ui/Placeholder";
import { DEFAULT_BOARD, TheoryPicker } from "@/components/fretboard/TheoryPicker";
import { BlockPicker, BlockShell } from "./blocks";
import { MetronomeBlock } from "./ItemBlocks";
import { FORM_REPEAT, ScoreFields, VideoField, formBlockTitle, useFormBlocks } from "./newItemParts";
import { defaultExerciseTitle, nthOf, videosPatch } from "@/lib/library";
import { saveTabFile } from "@/lib/tabFiles";
import { fileTitle, youtubeTitle } from "@/lib/titles";
import { choiceOf, theoryView } from "@/music/theoryView";
import { useData } from "@/store/data";
import type { BlockId, Item, TheoryLink } from "@/shared/types";

/** An exercise is put together from blocks; each one is set up right here, or later on its card. */
export function NewExercisePage() {
  const { items, addItem, updateItem } = useData();
  const navigate = useNavigate();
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

  useEffect(() => {
    setVideoTitle(null);
    // Instagram's oEmbed needs an app token, so only YouTube gives a title (of the first video).
    if (!video?.youtubeId || !videoLinks.first) return;
    const ctl = new AbortController();
    void youtubeTitle(videoLinks.first.link, ctl.signal).then((t) => !ctl.signal.aborted && setVideoTitle(t));
    return () => ctl.abort();
  }, [video?.youtubeId]);

  // Left untitled: the video's title, the notes file's name, the scale or chord on the neck, else "Упражнение N".
  const suggestion =
    (video && videoTitle) ||
    (has("score") && tabFile && fileTitle(tabFile.name)) ||
    (has("board") && theoryView(choiceOf(board)).title) ||
    defaultExerciseTitle(items);
  const finalTitle = title.trim() || suggestion;

  const create = async () => {
    if (videoError) return;
    setBusy(true);
    try {
      const fields: Partial<Item> = {
        ...(videoLinks.videos.length ? videosPatch(videoLinks.videos) : {}),
        ...(has("board") ? { theory: board } : {}),
        ...(has("metronome") ? tempo : {}),
        ...(has("notes") ? { notes } : {}),
      };
      const id = addItem({
        title: finalTitle,
        // Exercises no longer have kinds (technique, lick, theory); new ones are all "technique".
        type: "technique",
        status: "active",
        blocks: form.finalBlocks(),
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
            <ScoreFields file={tabFile} onFile={setTabFile} query={finalTitle} auto={false} />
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
            <Textarea autoFocus value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Мысли по поводу упражнения" />
          </div>
        );
      case "recorder":
        return <p className="text-sm text-muted">Кнопка «Записать игру» появится на занятии и в карточке упражнения — записи можно будет послушать потом.</p>;
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Новое упражнение" />
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={suggestion} aria-label="Название" />
      {blocks.map((id, i) => (
        <BlockShell key={`${id}:${nthOf(blocks, i)}`} id={id} title={formBlockTitle(blocks, i)} onRemove={() => form.removeAt(i)}>
          {body(id, i)}
        </BlockShell>
      ))}
      {!blocks.length && <p className="px-1 text-sm text-muted">Собери упражнение из блоков — добавь то, что нужно:</p>}
      <BlockPicker have={blocks} onAdd={form.add} repeat={FORM_REPEAT} />
      <Button size="lg" disabled={videoError || busy} onClick={() => void create()} className="w-full">
        {busy ? <LoaderCircle className="animate-spin" /> : <Plus />} Создать
      </Button>
    </div>
  );
}
