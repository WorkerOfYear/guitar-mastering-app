import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { LoaderCircle, Plus } from "lucide-react";
import { Button, Input, Textarea } from "@/components/ui";
import { PageHeader } from "@/components/ui/Placeholder";
import { BlockPicker, BlockShell, PIECE_BLOCKS } from "./blocks";
import { FORM_REPEAT, ScoreFields, VideoField, formBlockTitle, useFormBlocks } from "./newItemParts";
import { nthOf, videosPatch } from "@/lib/library";
import { saveTabFile } from "@/lib/tabFiles";
import { fileTitle, songQuery, youtubeTitle } from "@/lib/titles";
import { useData } from "@/store/data";
import type { BlockId } from "@/shared/types";

/** A piece (song), put together from blocks like an exercise: video, tabs and notes, own notes, takes. */
export function NewPiecePage() {
  const { items, addItem, updateItem } = useData();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [videoTitle, setVideoTitle] = useState<string | null>(null);
  const [tabFile, setTabFile] = useState<File | null>(null);
  // Tab and sheet-music links picked in the web search; they go into the item's links.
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

  // Left untitled: the video's title or the notes file's name, else "Произведение N".
  const suggestion =
    (video && videoTitle) ||
    (has("score") && tabFile && fileTitle(tabFile.name)) ||
    `Произведение ${items.filter((i) => i.type === "song").length + 1}`;
  const finalTitle = title.trim() || suggestion;
  // The video's title says who plays what; otherwise search by the title.
  const query = video && videoTitle ? songQuery(videoTitle) : finalTitle;

  const create = async () => {
    if (videoError) return;
    setBusy(true);
    try {
      const id = addItem({
        title: finalTitle,
        type: "song",
        // No queue/active choice any more: what gets played is set in the plan builder.
        status: "active",
        blocks: form.finalBlocks(),
        sections: [],
        links: videoLinks.links,
        ...(videoLinks.videos.length ? videosPatch(videoLinks.videos) : {}),
        ...(has("notes") ? { notes } : {}),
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
        return <VideoField {...form.field(nthOf(blocks, i))} autoFocus />;
      case "score":
        return (
          <ScoreFields file={tabFile} onFile={setTabFile} query={query} auto={!!(video && videoTitle)} initialMode="search" />
        );
      case "notes":
        return <Textarea autoFocus value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="Мысли по поводу произведения" />;
      case "recorder":
        return <p className="text-sm text-muted">Кнопка «Записать игру» появится на занятии и в карточке — записи можно будет послушать потом.</p>;
      default:
        return null;
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Новое произведение" />
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={suggestion} aria-label="Название" />
      {blocks.map((id, i) => (
        <BlockShell key={`${id}:${nthOf(blocks, i)}`} id={id} title={formBlockTitle(blocks, i)} onRemove={() => form.removeAt(i)}>
          {body(id, i)}
        </BlockShell>
      ))}
      {!blocks.length && <p className="px-1 text-sm text-muted">Собери произведение из блоков — добавь то, что нужно:</p>}
      <BlockPicker from={PIECE_BLOCKS} have={blocks} onAdd={form.add} repeat={FORM_REPEAT} />
      <Button size="lg" disabled={videoError || busy} onClick={() => void create()} className="w-full">
        {busy ? <LoaderCircle className="animate-spin" /> : <Plus />} Создать
      </Button>
    </div>
  );
}
