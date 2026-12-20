// 노래·폴더 목록을 불러오고, 추천 보내기와 관리자 로그인·편집을 한곳에 모았다. 모두 Supabase 에 직접 말한다.
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { AppError, LOGIN_LOST } from "./errors";
import { lookupMeta } from "./lookup";
import { GENRES, parseLink } from "./songs";
import { ADMIN_EMAIL, supabase } from "./supabase";

export type Song = {
  id: number; url: string; provider: string; title: string; artist: string; genre: string;
  tags: string[]; folder_id: number | null; thumb: string; who: string; note: string; created_at: string;
};
export type Folder = { id: number; name: string; parent_id: number | null };
export type SongInput = { url: string; title: string; artist: string; genre: string; tags: string[]; who: string; note: string };
type SongPatch = Partial<SongInput> & { folder_id?: number | null; thumb?: string };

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
  return { songs: data?.songs ?? [], folders: data?.folders ?? [], loading: !data && !error, error, reload };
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
    if (patch.genre !== undefined) row.genre = patch.genre.trim().slice(0, 20);
    if (patch.tags !== undefined) row.tags = cleanTags(patch.tags);
    if (patch.who !== undefined) row.who = patch.who.trim().slice(0, 20);
    if (patch.note !== undefined) row.note = patch.note.trim().slice(0, 80);
    if (patch.folder_id !== undefined) row.folder_id = patch.folder_id;
    const { data, error } = await supabase.from("songs").update(row).eq("id", id).select("id");
    if (error) fail(error);
    if (!data?.length) await nothingChanged("노래");
  },
  async deleteSong(id: number) {
    const { data, error } = await supabase.from("songs").delete().eq("id", id).select("id");
    if (error) fail(error);
    if (!data?.length) await nothingChanged("노래");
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
  async deleteFolder(id: number) {
    const { data, error } = await supabase.from("folders").delete().eq("id", id).select("id");
    if (error) fail(error);
    if (!data?.length) await nothingChanged("폴더");
  },
};

/** 노래 추천(누구나). 제목을 비워 두면 링크에서 읽어 온 것을 쓴다. */
export async function addSong(input: SongInput & { thumb?: string }) {
  const p = parseLink(input.url);
  if (!p) throw new AppError("노래 링크를 확인해 주세요");
  if (!GENRES.includes(input.genre)) throw new AppError("장르를 골라 주세요");
  let { title, artist, thumb } = { title: input.title.trim(), artist: input.artist.trim(), thumb: input.thumb ?? "" };
  if (!title || !thumb) {
    const m = await lookupMeta(p);
    title ||= m.title;
    artist ||= m.artist;
    thumb ||= m.thumb;
  }
  if (!title) throw new AppError("제목을 적어 주세요");
  const { error } = await supabase.rpc("add_song", {
    p_url: p.url, p_provider: p.provider, p_title: title.slice(0, 100), p_artist: artist.slice(0, 60), p_genre: input.genre,
    p_tags: cleanTags(input.tags), p_thumb: p.provider === "youtube" ? "" : thumb, p_who: input.who.trim().slice(0, 20), p_note: input.note.trim().slice(0, 80),
  });
  if (error) fail(error);
}
