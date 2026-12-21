// 첫 화면 하나로 모든 일을 한다: 폴더(왼쪽) · 검색과 태그(위) · 노래 목록(가운데) · 재생 바(아래).
// 관리자 로그인은 화면에 보이지 않는다: 로고를 5번 연달아 누르거나 /admin 주소로 들어오면 비밀번호 창이 열리고,
// 로그인하면 같은 화면에 고치기 · 폴더 편집 · 끌어서 옮기기가 켜진다.
import { useEffect, useMemo, useRef, useState } from "react";
import { FolderPlus, LockOpen, Menu, Music2, Pencil, Plus, RefreshCw, Search, X } from "lucide-react";
import { FolderForm, LoginForm } from "../components/AdminForms";
import { FolderTree } from "../components/FolderTree";
import { Player } from "../components/Player";
import { SongForm } from "../components/SongForm";
import { SongRow } from "../components/SongRow";
import { Chip, IconButton, Sheet } from "../components/ui";
import { content } from "../content";
import { ownerApiError } from "../lib/errors";
import { adminApi, folderLabel, useAdmin, useLibrary, type Folder, type Song } from "../lib/library";
import { tagsOf } from "../lib/songs";

type Open =
  | { kind: "add" }
  | { kind: "edit"; song: Song }
  | { kind: "folder"; folder?: Folder; parent: number | null }
  | { kind: "login" }
  | null;

export default function Home({ startLogin = false }: { startLogin?: boolean }) {
  const lib = useLibrary();
  const { admin, login, logout } = useAdmin();

  const [folder, setFolder] = useState<number | null>(null); // null = 전체
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [nowId, setNowId] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [open, setOpen] = useState<Open>(startLogin ? { kind: "login" } : null);
  const [drawer, setDrawer] = useState(false);
  const [toast, setToast] = useState("");

  const say = (m: string) => { setToast(m); setTimeout(() => setToast(""), 2500); };

  // 관리자 창 열기: 로고를 3초 안에 5번 누른다
  const taps = useRef<number[]>([]);
  const tapLogo = () => {
    const now = Date.now();
    taps.current = [...taps.current.filter(t => now - t < 3000), now];
    if (taps.current.length >= 5) { taps.current = []; if (!admin) setOpen({ kind: "login" }); }
  };
  useEffect(() => { if (admin && open?.kind === "login") setOpen(null); }, [admin, open]);

  // 폴더가 지워져 보고 있던 폴더가 없어지면 전체로 돌아간다
  useEffect(() => {
    if (folder !== null && lib.folders.length && !lib.folders.some(f => f.id === folder)) setFolder(null);
  }, [folder, lib.folders]);

  // 각 폴더와 그 안쪽 폴더들의 번호 모음
  const family = useMemo(() => {
    const all = new Map<number, Set<number>>();
    const walk = (id: number): Set<number> => {
      const s = new Set([id]);
      for (const k of lib.folders.filter(f => f.parent_id === id)) walk(k.id).forEach(x => s.add(x));
      all.set(id, s);
      return s;
    };
    lib.folders.filter(f => f.parent_id === null).forEach(f => walk(f.id));
    return all;
  }, [lib.folders]);

  const counts = useMemo(() => {
    const m = new Map<number | null, number>([[null, lib.songs.length]]);
    for (const [id, ids] of family) m.set(id, lib.songs.filter(s => s.folder_id !== null && ids.has(s.folder_id)).length);
    return m;
  }, [lib.songs, family]);

  // 검색은 폴더와 상관없이 전부에서, 폴더를 고르면 그 폴더와 안쪽 폴더의 노래만
  const needle = q.trim().toLowerCase();
  const scope = needle || folder === null ? lib.songs : lib.songs.filter(s => s.folder_id !== null && family.get(folder)?.has(s.folder_id));
  const found = needle ? scope.filter(s => [s.title, s.artist, s.who, s.note, ...tagsOf(s)].join(" ").toLowerCase().includes(needle)) : scope;
  const visible = picked.length ? found.filter(s => picked.every(t => tagsOf(s).includes(t))) : found;

  const tagList = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of found) for (const t of tagsOf(s)) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ko"));
  }, [found]);
  const popularTags = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of lib.songs) for (const t of s.tags) m.set(t, (m.get(t) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  }, [lib.songs]);

  const now = lib.songs.find(s => s.id === nowId) ?? null;
  const play = (s: Song) => { setNowId(s.id); setPlaying(true); };
  const step = (dir: 1 | -1) => {
    if (!visible.length) return;
    const i = visible.findIndex(s => s.id === nowId);
    const pick = shuffle && visible.length > 1
      ? visible.filter(s => s.id !== nowId)[Math.floor(Math.random() * (visible.length - 1))]
      : visible[(i + dir + visible.length) % visible.length];
    play(pick);
  };

  const pickFolder = (id: number | null) => { setFolder(id); setPicked([]); setQ(""); setDrawer(false); };
  const toggleTag = (t: string) => setPicked(p => (p.includes(t) ? p.filter(x => x !== t) : [...p, t]));
  const done = (message: string) => { setOpen(null); say(message); void lib.reload(); };
  const moveSong = async (songId: number, folderId: number | null) => {
    try { await adminApi.editSong(songId, { folder_id: folderId, ...(folderId === null ? {} : { genre: folderLabel(lib.folders, folderId) }) }); say("옮겼어요"); void lib.reload(); } catch (e) { say(ownerApiError(e)); }
  };

  const reorderFolders = async (ids: number[]) => {
    lib.setFolderOrder(ids);
    try { await adminApi.reorderFolders(ids); say("순서를 바꿨어요"); } catch (e) { say(ownerApiError(e)); }
    void lib.reload();
  };

  const current = folder === null ? null : lib.folders.find(f => f.id === folder) ?? null;
  const title = needle ? "검색 결과" : current?.name ?? "전체";

  const sidebar = (
    <>
      <div className="mb-3 flex items-center justify-between pl-2">
        <button type="button" onClick={tapLogo} className="flex select-none items-center gap-2.5" aria-label={content.short}>
          <Music2 size={20} /><b className="text-step-0 tracking-heading">{content.short}</b>
        </button>
        {admin && <IconButton label="새 폴더" onClick={() => setOpen({ kind: "folder", parent: folder })}><FolderPlus size={18} /></IconButton>}
      </div>
      <FolderTree folders={lib.folders} counts={counts} active={folder} admin={admin} onPick={pickFolder}
        onEdit={f => { setDrawer(false); setOpen({ kind: "folder", folder: f, parent: f.parent_id }); }} onDropSong={moveSong} onReorder={reorderFolders} />
    </>
  );

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      <aside className={`sticky top-0 hidden h-dvh overflow-y-auto border-r border-line px-3 py-5 md:block ${now ? "pb-72" : ""}`}>{sidebar}</aside>

      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/30" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto bg-surface px-3 py-5 shadow-3">{sidebar}</aside>
        </div>
      )}

      <main className={`mx-auto w-full max-w-4xl px-gutter pt-4 md:pt-6 ${now ? "pb-28" : "pb-12"}`}>
        <button type="button" onClick={tapLogo} className="mb-3 flex select-none items-center gap-2 md:hidden" aria-label={content.title}>
          <Music2 size={18} /><b className="tracking-heading">{content.title}</b>
        </button>

        <div className="flex items-center gap-2 sm:gap-3">
          <IconButton label="폴더 열기" onClick={() => setDrawer(true)} className="md:hidden"><Menu size={20} /></IconButton>
          <label className="flex h-11 min-w-0 flex-1 items-center gap-3 rounded-full bg-ground-2 px-4">
            <Search size={18} className="shrink-0 text-ink-3" />
            <input value={q} onChange={e => { setQ(e.target.value); setPicked([]); }} placeholder="곡 · 가수 · 태그" aria-label="검색" className="bare w-full" />
            {q && <button type="button" aria-label="검색어 지우기" onClick={() => setQ("")} className="text-ink-3 hover:text-ink"><X size={16} /></button>}
          </label>
          {admin && <IconButton label="관리자 로그아웃" onClick={() => { logout(); say("관리자에서 나왔어요"); }}><LockOpen size={20} /></IconButton>}
          <button type="button" aria-label="노래 추천하기" title="노래 추천하기" onClick={() => setOpen({ kind: "add" })} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent hover:opacity-90"><Plus size={22} /></button>
        </div>

        <div className="mt-7 flex items-center gap-1">
          <h1 className="truncate text-step-2 font-semibold tracking-heading">{title}</h1>
          <span className="ml-2 text-step-0 tabular-nums text-ink-3">{visible.length}</span>
          {admin && current && !needle && <IconButton label="폴더 고치기" onClick={() => setOpen({ kind: "folder", folder: current, parent: current.parent_id })}><Pencil size={16} /></IconButton>}
        </div>

        {tagList.length > 0 && (
          <div className="no-scrollbar fade-end -mx-gutter mt-3 flex gap-1.5 overflow-x-auto px-gutter pb-1" role="group" aria-label="태그로 거르기">
            {picked.length > 0 && <IconButton label="태그 모두 해제" onClick={() => setPicked([])} className="!size-7 bg-ground-2"><X size={14} /></IconButton>}
            {tagList.slice(0, 40).map(([t, n]) => <Chip key={t} active={picked.includes(t)} onClick={() => toggleTag(t)}>{t} <span className="opacity-60">{n}</span></Chip>)}
          </div>
        )}

        {lib.error ? (
          <div className="mt-16 grid justify-items-center gap-3 text-center text-ink-2">
            <p>목록을 불러오지 못했어요.</p>
            <IconButton label="다시 불러오기" onClick={() => void lib.reload()} className="bg-ground-2"><RefreshCw size={18} /></IconButton>
          </div>
        ) : lib.loading ? (
          <p className="mt-16 text-center text-ink-3" role="status">불러오고 있어요…</p>
        ) : visible.length === 0 ? (
          <p className="mt-16 text-center text-ink-3">{lib.songs.length === 0 ? content.empty : "조건에 맞는 노래가 없어요."}</p>
        ) : (
          <ul className="mt-3">
            {visible.map(s => (
              <SongRow key={s.id} song={s} current={s.id === nowId} playing={playing} admin={admin} picked={picked}
                onPlay={() => (s.id === nowId ? setPlaying(!playing) : play(s))} onEdit={() => setOpen({ kind: "edit", song: s })} onTag={toggleTag} />
            ))}
          </ul>
        )}
      </main>

      {now && <Player song={now} playing={playing} setPlaying={setPlaying} shuffle={shuffle} onShuffle={() => setShuffle(v => !v)} onPrev={() => step(-1)} onNext={() => step(1)} onClose={() => { setNowId(null); setPlaying(false); }} />}

      {open?.kind === "add" && <Sheet title="노래 추천" onClose={() => setOpen(null)}><SongForm folders={lib.folders} foldersState={lib.error ? "error" : lib.loading ? "loading" : "ready"} popularTags={popularTags} onDone={done} /></Sheet>}
      {open?.kind === "edit" && <Sheet title="노래 고치기" onClose={() => setOpen(null)}><SongForm song={open.song} folders={lib.folders} foldersState={lib.error ? "error" : lib.loading ? "loading" : "ready"} popularTags={popularTags} onDone={done} /></Sheet>}
      {open?.kind === "folder" && <Sheet title={open.folder ? "폴더 고치기" : "새 폴더"} onClose={() => setOpen(null)}><FolderForm folder={open.folder} parentId={open.parent} folders={lib.folders} onDone={done} onReorder={reorderFolders} /></Sheet>}
      {open?.kind === "login" && <Sheet title="관리자" onClose={() => setOpen(null)}><LoginForm onLogin={login} onDone={() => { setOpen(null); say("관리자로 들어왔어요"); }} /></Sheet>}

      {toast && <p role="status" className="fixed inset-x-0 bottom-28 z-50 mx-auto w-fit max-w-[90vw] rounded-full bg-ink px-4 py-2 text-step--1 text-on-accent shadow-3">{toast}</p>}
    </div>
  );
}
