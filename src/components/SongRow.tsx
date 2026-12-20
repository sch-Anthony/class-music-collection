// 노래 목록의 한 줄: 표지(누르면 재생) · 제목과 가수 · 태그 · (관리자) 고치기.
import { Music2, Pencil, Play } from "lucide-react";
import type { Song } from "../lib/library";
import { tagsOf, thumbOf } from "../lib/songs";
import { Bars, Chip, IconButton } from "./ui";

type Props = {
  song: Song;
  current: boolean;
  playing: boolean;
  admin: boolean;
  picked: string[];
  onPlay: () => void;
  onEdit: () => void;
  onTag: (tag: string) => void;
};

export function SongRow({ song, current, playing, admin, picked, onPlay, onEdit, onTag }: Props) {
  const thumb = thumbOf(song);
  const tags = tagsOf(song);
  // 추천한 사람의 닉네임과 한마디
  const said = <>{song.who && <b className="mr-1.5 font-medium text-ink">{song.who}</b>}{song.note}</>;
  return (
    <li
      draggable={admin}
      onDragStart={e => e.dataTransfer.setData("text/song", String(song.id))}
      className="group flex items-center gap-3 border-b border-line py-2.5 sm:gap-4"
    >
      <button type="button" onClick={onPlay} aria-label={`${song.title} 재생`} className="relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-media bg-ground-2 text-ink-3">
        {thumb ? <img src={thumb} alt="" loading="lazy" draggable={false} className="size-full object-cover" /> : <Music2 size={18} />}
        <span className={`absolute inset-0 grid place-items-center bg-black/45 text-white transition-opacity ${current ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}>
          {current && playing ? <Bars /> : <Play size={18} fill="currentColor" />}
        </span>
      </button>

      <div className="min-w-0 flex-1">
        <p className={`truncate font-medium ${current ? "text-live" : ""}`}>{song.title}</p>
        <p className="truncate text-step--1 text-ink-3">{song.artist}</p>
        {(song.note || song.who) && <p className="truncate text-step--1 text-ink-2 sm:hidden">{said}</p>}
        <div className="mt-1 flex gap-1 overflow-hidden sm:hidden">{tags.slice(0, 3).map(t => <Chip key={t} active={picked.includes(t)} onClick={() => onTag(t)}>{t}</Chip>)}</div>
      </div>

      {(song.note || song.who) && <p className="hidden max-w-60 truncate text-step--1 text-ink-2 lg:block">{said}</p>}
      <div className="hidden max-w-72 flex-wrap justify-end gap-1 sm:flex">{tags.slice(0, 4).map(t => <Chip key={t} active={picked.includes(t)} onClick={() => onTag(t)}>{t}</Chip>)}</div>
      {admin && <IconButton label="노래 고치기" onClick={onEdit}><Pencil size={18} /></IconButton>}
    </li>
  );
}
