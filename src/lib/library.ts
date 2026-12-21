// 노래·폴더 목록을 불러오고, 추천 보내기와 관리자 로그인·편집을 한곳에 모았다. 모두 Supabase 에 직접 말한다.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AppError, LOGIN_LOST } from "./errors";
import { lookupMeta } from "./lookup";
import { parseLink } from "./songs";
import { ADMIN_EMAIL, SONG_FILE_BUCKET, SONG_FILE_PREFIX, supabase } from "./supabase";

export type Song = {
  id: number; url: string; provider: string; title: string; artist: string; genre: string;
  tags: string[]; folder_id: number | null; thumb: string; who: string; note: string; created_at: string;
};
export type Folder = { id: number; name: string; parent_id: number | null };
export type SongInput = { url: string; title: string; artist: string; tags: string[]; who: string; note: string };
type SongPatch = Partial<SongInput> & { folder_id?: number | null; genre?: string; thumb?: string };

const GENRE_SEP = " - ";

/** 폴더의 이름 길: 바깥 폴더부터 " - " 로 이어 붙인다(예: "록 - 얼터너티브"). 없는 폴더면 빈 글자. */
export function folderLabel(folders: Folder[], id: number | null): string {
  const names: string[] = [];
  for (let cur = id, n = 0; cur !== null && n < 10; n++) {
    const f = folders.find(x => x.id === cur);
    if (!f) return "";
    names.unshift(f.name);
    cur = f.parent_id;
  }
  return names.join(GENRE_SEP);
}

/** 같은 바깥 폴더 안에 있는 폴더들(화면에 보이는 순서). */
const siblingIds = (folders: Folder[], id: number) => {
  const parent = folders.find(f => f.id === id)?.parent_id ?? null;
  return folders.filter(f => f.parent_id === parent).map(f => f.id);
};

/** 폴더 하나를 다른 폴더(같은 바깥 폴더 안) 앞이나 뒤로 옮긴 새 순서. 옮길 수 없거나 그대로면 null. */
export function placeFolder(folders: Folder[], id: number, targetId: number, place: "before" | "after"): number[] | null {
  const all = siblingIds(folders, id);
  if (id === targetId || !all.includes(targetId)) return null;
  const rest = all.filter(x => x !== id);
  rest.splice(rest.indexOf(targetId) + (place === "after" ? 1 : 0), 0, id);
  return rest.every((x, i) => x === all[i]) ? null : rest;
}

/** 폴더를 한 칸 위(-1)나 아래(1)로 옮긴 새 순서. 맨 끝이면 null. */
export function stepFolder(folders: Folder[], id: number, dir: -1 | 1): number[] | null {
  const all = siblingIds(folders, id);
  const i = all.indexOf(id), j = i + dir;
  if (i < 0 || j < 0 || j >= all.length) return null;
  const next = [...all];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** 장르로 고를 수 있는 폴더: 안쪽 폴더가 없는 폴더만, 폴더 나무 순서대로. 안쪽 폴더가 있으면 "바깥 - 안쪽" 으로 적는다. */
export function genreOptions(folders: Folder[], also?: number | null): { id: number; label: string }[] {
  const out: { id: number; label: string }[] = [];
  const walk = (parent: number | null) => {
    for (const f of folders.filter(x => x.parent_id === parent)) {
      if (!folders.some(x => x.parent_id === f.id) || f.id === also) out.push({ id: f.id, label: folderLabel(folders, f.id) });
      walk(f.id);
    }
  };
  walk(null);
  return out;
}

/** Supabase 가 돌려준 오류를 화면 문장으로 바꿔 던진다. */
function fail(e: { code?: string; message?: string } | null): never {
  if (e?.code === "23505") throw new AppError("이미 있는 노래 링크예요");
  if (e?.code === "42501") throw new AppError(LOGIN_LOST);
  if (e?.code === "23514") throw new AppError("입력한 값이 너무 길어요");
  if (e?.code === "P0001" && e.message) throw new AppError(e.message);
  if (/fetch|network/i.test(e?.message ?? "")) throw new AppError("네트워크에 연결할 수 없어요");
  throw new AppError("잠시 뒤 다시 시도해 주세요");
}

/** 태그: 앞의 #은 떼고, 중복은 빼고, 여덟 개까지. */
export function cleanTags(list: string[]): string[] {
  const out: string[] = [];
  for (const t of list) {
    const s = t.trim().replace(/^#+/, "").trim().slice(0, 20);
    if (s && !out.includes(s)) out.push(s);
  }
  return out.slice(0, 8);
}

export function useLibrary() {
  const [data, setData] = useState<{ songs: Song[]; folders: Folder[] } | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      const [s, f] = await Promise.all([
        supabase.from("songs").select("*").order("id", { ascending: false }).limit(1000),
        supabase.from("folders").select("id, name, parent_id").order("sort").order("id"),
      ]);
      if (s.error || f.error) throw new Error("load");
      setData({ songs: s.data as Song[], folders: f.data as Folder[] });
      setError("");
    } catch { setError("목록을 불러오지 못했어요"); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);
  // 폴더를 끌어 순서를 바꿨을 때, 서버 답을 기다리지 않고 화면의 순서를 먼저 바꾼다
  const setFolderOrder = useCallback((ids: number[]) => setData(d => {
    if (!d) return d;
    const wanted = new Set(ids);
    const slots = d.folders.flatMap((f, i) => (wanted.has(f.id) ? [i] : []));
    const byId = new Map(d.folders.map(f => [f.id, f]));
    const folders = [...d.folders];
    ids.forEach((id, k) => { if (byId.has(id) && slots[k] !== undefined) folders[slots[k]] = byId.get(id)!; });
    return { ...d, folders };
  }), []);
  // 장르는 노래가 들어 있는 폴더의 이름 길을 따른다(폴더 이름을 바꾸거나 옮겨도 바로 따라간다)
  const songs = useMemo(
    () => (data?.songs ?? []).map(s => (s.folder_id === null ? s : { ...s, genre: folderLabel(data!.folders, s.folder_id) || s.genre })),
    [data],
  );
  return { songs, folders: data?.folders ?? [], loading: !data && !error, error, reload, setFolderOrder };
}

const isAdmin = (s: Session | null) => s?.user.app_metadata?.role === "admin";

/** 관리자 로그인 상태. 비밀번호가 맞는지는 Supabase 가 확인하고, 로그인은 이 탭에만 남는다. */
export function useAdmin() {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setAdmin(isAdmin(data.session)));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setAdmin(isAdmin(session)));
    return () => data.subscription.unsubscribe();
  }, []);
  const login = async (password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: ADMIN_EMAIL, password });
    if (error || !isAdmin(data.session)) { if (data?.session) await supabase.auth.signOut(); return false; }
    setAdmin(true);
    return true;
  };
  const logout = () => { setAdmin(false); void supabase.auth.signOut(); };
  return { admin, login, logout };
}

/** 고치거나 지운 줄이 하나도 없으면: 로그인이 풀렸거나 이미 없는 것이다. */
async function nothingChanged(what: string): Promise<never> {
  const { data } = await supabase.auth.getSession();
  throw new AppError(isAdmin(data.session) ? `없는 ${what}예요` : LOGIN_LOST);
}

export const adminApi = {
  async editSong(id: number, patch: SongPatch) {
    const row: Record<string, unknown> = {};
    if (patch.url !== undefined) {
      const p = parseLink(patch.url);
      if (!p) throw new AppError("노래 링크를 확인해 주세요");
      row.url = p.url;
      row.provider = p.provider;
      if (patch.thumb !== undefined) row.thumb = p.provider === "youtube" ? "" : patch.thumb;
    }
    if (patch.title !== undefined) {
      const title = patch.title.trim().slice(0, 100);
      if (!title) throw new AppError("제목을 적어 주세요");
      row.title = title;
    }
    if (patch.artist !== undefined) row.artist = patch.artist.trim().slice(0, 60);
    if (patch.genre !== undefined) row.genre = patch.genre.trim().slice(0, 80);
    if (patch.tags !== undefined) row.tags = cleanTags(patch.tags);
    if (patch.who !== undefined) row.who = patch.who.trim().slice(0, 20);
    if (patch.note !== undefined) row.note = patch.note.trim().slice(0, 80);
    if (patch.folder_id !== undefined) row.folder_id = patch.folder_id;
    const { data, error } = await supabase.from("songs").update(row).eq("id", id).select("id");
    if (error) fail(error);
    if (!data?.length) await nothingChanged("노래");
  },
  async deleteSong(id: number, url?: string) {
    const { data, error } = await supabase.from("songs").delete().eq("id", id).select("id");
    if (error) fail(error);
    if (!data?.length) await nothingChanged("노래");
    // 올려 둔 파일이었다면 보관함에서도 지운다(못 지워도 노래는 이미 지워졌으니 넘어간다)
    if (url?.startsWith(SONG_FILE_PREFIX)) await supabase.storage.from(SONG_FILE_BUCKET).remove([url.slice(SONG_FILE_PREFIX.length)]).catch(() => {});
  },
  async addFolder(name: string, parent_id: number | null) {
    const { error } = await supabase.from("folders").insert({ name: name.trim().slice(0, 30), parent_id });
    if (error) fail(error);
  },
  async editFolder(id: number, patch: { name?: string; parent_id?: number | null }) {
    const row: Record<string, unknown> = { ...patch };
    if (patch.name !== undefined) row.name = patch.name.trim().slice(0, 30);
    const { data, error } = await supabase.from("folders").update(row).eq("id", id).select("id");
    if (error) fail(error);
    if (!data?.length) await nothingChanged("폴더");
  },
  /** 같은 바깥 폴더 안의 폴더 번호를 새 표시 순서대로 보낸다. */
  async reorderFolders(ids: number[]) {
    const { error } = await supabase.rpc("reorder_folders", { p_ids: ids });
    if (error) fail(error);
  },
  async deleteFolder(id: number) {
    const { data, error } = await supabase.from("folders").delete().eq("id", id).select("id");
    if (error) fail(error);
    if (!data?.length) await nothingChanged("폴더");
  },
};

export const MAX_FILE_MB = 20;
const FILE_TYPES: Record<string, string> = { mp3: "audio/mpeg", m4a: "audio/mp4", aac: "audio/aac", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", flac: "audio/flac" };
const extOf = (name: string) => (name.split(".").pop() ?? "").toLowerCase();

/** 고른 파일을 올려도 되는지 미리 본다. 안 되면 화면에 보여 줄 문장을, 되면 빈 글자를 돌려준다. */
export function checkSongFile(file: File): string {
  if (!FILE_TYPES[extOf(file.name)]) return "mp3, m4a, wav, flac, ogg 같은 오디오 파일만 올릴 수 있어요";
  if (file.size > MAX_FILE_MB * 1024 * 1024) return `파일이 너무 커요. ${MAX_FILE_MB}MB 이하로 올려 주세요`;
  if (file.size === 0) return "빈 파일이에요. 다른 파일을 골라 주세요";
  return "";
}

/** 오디오 파일을 보관함에 올리고, 누구나 들을 수 있는 주소를 돌려준다. 파일 이름은 무작위로 새로 짓는다. */
export async function uploadSongFile(file: File): Promise<string> {
  const bad = checkSongFile(file);
  if (bad) throw new AppError(bad);
  const type = FILE_TYPES[extOf(file.name)];
  const name = `${crypto.randomUUID()}.${extOf(file.name)}`;
  const { error } = await supabase.storage.from(SONG_FILE_BUCKET).upload(name, new File([file], name, { type }), { contentType: type, cacheControl: "31536000" });
  if (error) {
    const m = error.message ?? "";
    if (/maximum allowed size|too large/i.test(m)) throw new AppError(`파일이 너무 커요. ${MAX_FILE_MB}MB 이하로 올려 주세요`);
    if (/mime|not supported/i.test(m)) throw new AppError("올릴 수 없는 파일이에요");
    if (/row-level security|unauthorized|403/i.test(m)) throw new AppError("파일을 너무 자주 올렸거나 저장 공간이 가득 찼어요. 잠시 뒤 다시 해 주세요");
    if (/fetch|network/i.test(m)) throw new AppError("네트워크에 연결할 수 없어요");
    throw new AppError("파일을 올리지 못했어요. 잠시 뒤 다시 시도해 주세요");
  }
  return supabase.storage.from(SONG_FILE_BUCKET).getPublicUrl(name).data.publicUrl;
}

/** 노래 추천(누구나). 제목을 비워 두면 링크에서 읽어 온 것을 쓴다. */
export async function addSong(input: SongInput & { folder_id: number | null; thumb?: string }) {
  const p = parseLink(input.url);
  if (!p) throw new AppError("노래 링크를 확인해 주세요");
  let { title, artist, thumb } = { title: input.title.trim(), artist: input.artist.trim(), thumb: input.thumb ?? "" };
  if (!title || !thumb) {
    const m = await lookupMeta(p);
    title ||= m.title;
    artist ||= m.artist;
    thumb ||= m.thumb;
  }
  if (!title) throw new AppError("제목을 적어 주세요");
  const { error } = await supabase.rpc("add_song", {
    p_url: p.url, p_provider: p.provider, p_title: title.slice(0, 100), p_artist: artist.slice(0, 60), p_folder_id: input.folder_id,
    p_tags: cleanTags(input.tags), p_thumb: p.provider === "youtube" ? "" : thumb, p_who: input.who.trim().slice(0, 20), p_note: input.note.trim().slice(0, 80),
  });
  if (error) fail(error);
}
