// 노래 추천(누구나)과 노래 수정(관리자)에 같이 쓰는 양식.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Check, FileAudio, Music2, Trash2, Upload, X } from "lucide-react";
import { addSong, adminApi, checkSongFile, folderLabel, genreOptions, MAX_FILE_MB, uploadSongFile, type Folder, type Song } from "../lib/library";
import { lookupMeta } from "../lib/lookup";
import { parseLink, thumbOf } from "../lib/songs";
import { ownerApiError } from "../lib/errors";
import { Chip, Field, IconButton } from "./ui";

type Props = {
  song?: Song;            // 있으면 수정, 없으면 새 추천
  folders: Folder[];
  foldersState: "loading" | "error" | "ready"; // 폴더가 아직 안 왔는데 "폴더가 없다"고 말하지 않게
  popularTags: string[];  // 태그를 고르기 쉽게 보여 줄 자주 쓰인 태그
  onDone: (message: string) => void;
};

function GenreButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick}
      className={`h-9 rounded-full border px-3.5 text-step--1 ${active ? "border-ink bg-ink text-on-accent" : "border-line text-ink-2 hover:border-line-strong"}`}>{children}</button>
  );
}

const titleFromFile = (name: string) => name.replace(/\.[^.]+$/, "").replace(/_+/g, " ").trim().slice(0, 100);
const fileKey = (f: File) => `${f.name}:${f.size}:${f.lastModified}`;
const sizeText = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

export function SongForm({ song, folders, foldersState, popularTags, onDone }: Props) {
  const [url, setUrl] = useState(song?.url ?? "");
  const [title, setTitle] = useState(song?.title ?? "");
  const [artist, setArtist] = useState(song?.artist ?? "");
  const [folder, setFolder] = useState<number | null>(song?.folder_id ?? null); // 장르 = 폴더
  const [tags, setTags] = useState<string[]>(song?.tags ?? []);
  const [tagText, setTagText] = useState("");
  const [who, setWho] = useState(song?.who ?? "");
  const [note, setNote] = useState(song?.note ?? "");
  const [thumb, setThumb] = useState(song ? thumbOf(song) : "");
  const [touched, setTouched] = useState({ title: !!song, artist: !!song });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const uploaded = useRef<{ key: string; url: string } | null>(null); // 올린 뒤 추천이 실패해도 다시 올리지 않게 기억해 둔다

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

  const pickFile = (f: File | undefined) => {
    if (!f) return;
    const bad = checkSongFile(f);
    if (bad) return setError(bad);
    setError("");
    setFile(f);
    setUrl("");
    setThumb("");
    if (!touchedNow.current.title) setTitle(titleFromFile(f.name));
  };

  // 장르로 고를 수 있는 폴더(안쪽 폴더가 있으면 "바깥 - 안쪽"). 고치는 중인 노래가 이미 들어 있는 폴더는 늘 보인다.
  const options = genreOptions(folders, song?.folder_id);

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
    if (!file && !parseLink(url)) return setError("노래 링크를 붙여 넣거나 파일을 골라 주세요");
    if (folder === null && foldersState !== "ready" && !song) return setError("장르를 아직 불러오는 중이에요. 잠시 뒤 다시 눌러 주세요");
    if (folder === null && options.length && !(song && song.folder_id === null)) return setError("장르를 하나 골라 주세요");
    setBusy(true);
    setError("");
    try {
      let link = url.trim();
      if (file) {
        const key = fileKey(file);
        if (uploaded.current?.key !== key) uploaded.current = { key, url: await uploadSongFile(file) };
        link = uploaded.current.url;
      }
      const body = { url: link, title: title.trim() || (file ? titleFromFile(file.name) : ""), artist: artist.trim(), tags: addTag(tagText), who: who.trim(), note: note.trim(), thumb };
      if (song) {
        await adminApi.editSong(song.id, { ...body, folder_id: folder, genre: folder === null ? song.genre : folderLabel(folders, folder) });
        onDone("저장했어요");
      } else {
        await addSong({ ...body, folder_id: folder });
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
    try { await adminApi.deleteSong(song.id, song.url); onDone("지웠어요"); } catch (err) { setError(ownerApiError(err)); setBusy(false); }
  }

  const suggestions = popularTags.filter(t => !tags.includes(t)).slice(0, 8);

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <div className="flex items-end gap-3">
        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-media bg-ground-2 text-ink-3">
          {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : <Music2 size={20} />}
        </span>
        <div className="min-w-0 flex-1">
          <Field label="링크 *">
            <input value={url} onChange={e => setUrl(e.target.value)} inputMode="url" autoComplete="off" disabled={!!file}
              placeholder={file ? "고른 파일을 올려요" : "유튜브 · 스포티파이 · 사운드클라우드 · mp3 주소"} className="px-3 disabled:opacity-50" />
          </Field>
        </div>
      </div>

      {!song && (
        <div className="grid gap-1.5">
          <span className="text-step--1 text-ink-3">또는 파일 올리기</span>
          {file ? (
            <div className="flex h-12 items-center gap-2.5 rounded-control border border-line pl-3 pr-1">
              <FileAudio size={18} className="shrink-0 text-ink-2" />
              <span className="min-w-0 flex-1 truncate text-step--1">{file.name}</span>
              <span className="shrink-0 text-step--1 tabular-nums text-ink-3">{sizeText(file.size)}</span>
              <IconButton label="파일 빼기" onClick={() => setFile(null)} disabled={busy}><X size={18} /></IconButton>
            </div>
          ) : (
            <label className="flex min-h-12 cursor-pointer flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 rounded-control border border-dashed border-line px-3 py-2 text-step--1 text-ink-2 hover:border-line-strong focus-within:border-line-strong focus-within:ring-2 focus-within:ring-live">
              <Upload size={18} className="shrink-0" />
              <span>오디오 파일 고르기</span>
              <span className="text-ink-3">mp3 · m4a · wav · flac · ogg, {MAX_FILE_MB}MB 이하</span>
              <input type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac" className="sr-only" onChange={e => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="제목"><input value={title} onChange={e => { setTitle(e.target.value); setTouched(t => ({ ...t, title: true })); }} maxLength={100} className="px-3" /></Field>
        <Field label="가수"><input value={artist} onChange={e => { setArtist(e.target.value); setTouched(t => ({ ...t, artist: true })); }} maxLength={60} className="px-3" /></Field>
      </div>

      <div className="grid gap-1.5" role="group" aria-label="장르">
        <span className="text-step--1 text-ink-3">{options.length || song || foldersState !== "ready" ? "장르 *" : "장르"}</span>
        {options.length || song ? (
          <div className="flex flex-wrap gap-1.5">
            {song && <GenreButton active={folder === null} onClick={() => setFolder(null)}>폴더 없음</GenreButton>}
            {options.map(o => <GenreButton key={o.id} active={folder === o.id} onClick={() => setFolder(o.id)}>{o.label}</GenreButton>)}
          </div>
        ) : (
          <p className="text-step--1 text-ink-3" role="status">
            {foldersState === "loading" ? "장르를 불러오고 있어요…" : foldersState === "error" ? "장르를 불러오지 못했어요. 창을 닫고 다시 열어 주세요." : "아직 폴더가 없어요. 폴더가 생기면 여기서 장르로 고를 수 있어요."}
          </p>
        )}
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

      {error && <p className="text-step--1 text-danger" role="alert">{error}</p>}
      {busy && file && !error && <p className="text-step--1 text-ink-3" role="status">파일을 올리고 있어요…</p>}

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
