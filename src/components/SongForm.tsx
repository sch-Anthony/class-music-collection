// 노래 추천(누구나)과 노래 수정(관리자)에 같이 쓰는 양식.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Check, Music2, Trash2, X } from "lucide-react";
import { addSong, adminApi, type Folder, type Song } from "../lib/library";
import { lookupMeta } from "../lib/lookup";
import { GENRES, parseLink, thumbOf } from "../lib/songs";
import { ownerApiError } from "../lib/errors";
import { Chip, Field, IconButton } from "./ui";

type Props = {
  song?: Song;            // 있으면 수정, 없으면 새 추천
  admin: boolean;
  folders: Folder[];
  popularTags: string[];  // 태그를 고르기 쉽게 보여 줄 자주 쓰인 태그
  onDone: (message: string) => void;
};

/** 폴더 선택 칸에 보여 줄 이름: 안쪽 폴더일수록 들여쓴다. */
function folderOptions(folders: Folder[]) {
  const out: { id: number; label: string }[] = [];
  const walk = (parent: number | null, depth: number) => {
    for (const f of folders.filter(x => x.parent_id === parent)) {
      out.push({ id: f.id, label: `${"　".repeat(depth)}${f.name}` });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function SongForm({ song, admin, folders, popularTags, onDone }: Props) {
  const [url, setUrl] = useState(song?.url ?? "");
  const [title, setTitle] = useState(song?.title ?? "");
  const [artist, setArtist] = useState(song?.artist ?? "");
  const [genre, setGenre] = useState(song?.genre ?? "");
  const [tags, setTags] = useState<string[]>(song?.tags ?? []);
  const [tagText, setTagText] = useState("");
  const [who, setWho] = useState(song?.who ?? "");
  const [note, setNote] = useState(song?.note ?? "");
  const [folder, setFolder] = useState(song?.folder_id == null ? "" : String(song.folder_id));
  const [thumb, setThumb] = useState(song ? thumbOf(song) : "");
  const [touched, setTouched] = useState({ title: !!song, artist: !!song });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);

  // 링크를 붙여 넣으면 잠시 뒤 제목·가수·표지를 알아서 채운다(직접 고친 칸은 건드리지 않는다).
  const touchedNow = useRef(touched);
  touchedNow.current = touched;
  useEffect(() => {
    const p = parseLink(url);
    if (!p || p.url === song?.url) return;
    let live = true;
    setThumb(p.provider === "youtube" ? `https://i.ytimg.com/vi/${p.id}/mqdefault.jpg` : "");
    const timer = setTimeout(async () => {
      const m = await lookupMeta(p); // 못 읽어도 빈 값이 오니, 직접 적으면 된다
      if (!live) return;
      if (!touchedNow.current.title && m.title) setTitle(m.title);
      if (!touchedNow.current.artist && m.artist) setArtist(m.artist);
      if (p.provider !== "youtube") setThumb(m.thumb);
    }, 500);
    return () => { live = false; clearTimeout(timer); };
  }, [url, song?.url]);

  const addTag = (raw: string) => {
    const t = raw.trim().replace(/^#+/, "").slice(0, 20);
    if (t && !tags.includes(t) && tags.length < 8) setTags([...tags, t]);
    setTagText("");
    return t ? [...new Set([...tags, t])] : tags;
  };
  const onTagKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return; // 한글 입력 중 Enter 는 글자 확정이다
    if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(tagText); }
    else if (e.key === "Backspace" && !tagText && tags.length) setTags(tags.slice(0, -1));
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!parseLink(url)) return setError("노래 링크를 붙여 넣어 주세요");
    if (!genre) return setError("장르를 하나 골라 주세요");
    setBusy(true);
    setError("");
    const body = { url: url.trim(), title: title.trim(), artist: artist.trim(), genre, tags: addTag(tagText), who: who.trim(), note: note.trim(), thumb };
    try {
      if (song) {
        await adminApi.editSong(song.id, { ...body, folder_id: folder === "" ? null : Number(folder) });
        onDone("저장했어요");
      } else {
        await addSong(body);
        onDone("추천했어요");
      }
    } catch (err) {
      setError(ownerApiError(err));
      setBusy(false);
    }
  }

  async function remove() {
    if (!song) return;
    if (!armed) return setArmed(true);
    setBusy(true);
    try { await adminApi.deleteSong(song.id); onDone("지웠어요"); } catch (err) { setError(ownerApiError(err)); setBusy(false); }
  }

  const suggestions = popularTags.filter(t => !tags.includes(t) && !GENRES.includes(t)).slice(0, 8);

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <div className="flex items-end gap-3">
        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-media bg-ground-2 text-ink-3">
          {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : <Music2 size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <Field label="링크 *">
            <input value={url} onChange={e => setUrl(e.target.value)} inputMode="url" autoComplete="off" placeholder="유튜브 · 스포티파이 · 사운드클라우드 · mp3 주소" className="px-3" />
          </Field>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="제목"><input value={title} onChange={e => { setTitle(e.target.value); setTouched(t => ({ ...t, title: true })); }} maxLength={100} className="px-3" /></Field>
        <Field label="가수"><input value={artist} onChange={e => { setArtist(e.target.value); setTouched(t => ({ ...t, artist: true })); }} maxLength={60} className="px-3" /></Field>
      </div>

      <div className="grid gap-1.5" role="group" aria-label="장르">
        <span className="text-step--1 text-ink-3">장르 *</span>
        <div className="flex flex-wrap gap-1.5">
          {(admin && genre && !GENRES.includes(genre) ? [...GENRES, genre] : GENRES).map(g => (
            <button key={g} type="button" aria-pressed={genre === g} onClick={() => setGenre(g)}
              className={`h-9 rounded-full border px-3.5 text-step--1 ${genre === g ? "border-ink bg-ink text-on-accent" : "border-line text-ink-2 hover:border-line-strong"}`}>{g}</button>
          ))}
        </div>
      </div>

      <div className="grid gap-1.5">
        <label htmlFor="tag-input" className="text-step--1 text-ink-3">태그</label>
        <div className="flex flex-wrap items-center gap-1.5 rounded-control border border-line px-2 py-1.5 focus-within:border-line-strong">
          {tags.map(t => (
            <span key={t} className="flex items-center gap-1 rounded-full bg-ground-2 py-0.5 pl-2.5 pr-1 text-step--1 text-ink-2">
              {t}
              <button type="button" aria-label={`${t} 태그 빼기`} onClick={() => setTags(tags.filter(x => x !== t))} className="grid size-5 place-items-center rounded-full hover:bg-line"><X size={12} /></button>
            </span>
          ))}
          <input id="tag-input" value={tagText} onChange={e => setTagText(e.target.value)} onKeyDown={onTagKey} onBlur={() => tagText && addTag(tagText)}
            placeholder={tags.length ? "" : "시험기간, 새벽, 운동…"} maxLength={20} className="bare min-w-24 flex-1 px-1" />
        </div>
        {suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {suggestions.map(t => <Chip key={t} onClick={() => addTag(t)}>{t}</Chip>)}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field label="닉네임"><input value={who} onChange={e => setWho(e.target.value)} maxLength={20} className="px-3" /></Field>
        <Field label="한마디"><input value={note} onChange={e => setNote(e.target.value)} maxLength={80} className="px-3" /></Field>
      </div>

      {song && (
        <Field label="폴더">
          <select value={folder} onChange={e => setFolder(e.target.value)} className="px-3">
            <option value="">폴더 없음 (전체에만)</option>
            {folderOptions(folders).map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </Field>
      )}

      {error && <p className="text-step--1 text-danger" role="alert">{error}</p>}

      <div className="flex items-center justify-between">
        {song ? (
          <div className="flex items-center gap-2">
            <IconButton label={armed ? "한 번 더 누르면 지워요" : "노래 지우기"} onClick={remove} disabled={busy} className={armed ? "bg-danger/10 !text-danger" : ""}><Trash2 size={20} /></IconButton>
            {armed && <span className="text-step--1 text-danger">한 번 더 누르면 지워요</span>}
          </div>
        ) : <span />}
        <button aria-label={song ? "저장" : "추천하기"} title={song ? "저장" : "추천하기"} disabled={busy} className="grid size-12 place-items-center rounded-full bg-accent text-on-accent hover:opacity-90 disabled:opacity-50">
          <Check size={22} />
        </button>
      </div>
    </form>
  );
}
