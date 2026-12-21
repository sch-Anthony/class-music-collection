// 노래와 폴더를 담아 두는 Supabase. 아래 주소와 키는 브라우저에 두어도 되는 공개 키다
// (누구나 읽고 추천만 할 수 있고, 고치고 지우는 것은 관리자 로그인이 있어야 열린다).
import { createClient } from "@supabase/supabase-js";

const URL = "https://exyfjsykysymuszrxrye.supabase.co";
const PUBLISHABLE_KEY = "sb_publishable_GNr-wzQZJ6zM8aIKd0S3-Q_qOLKIfNf";

/** 올린 노래 파일이 놓이는 보관함 이름과, 그 파일을 들을 때 쓰는 주소의 앞부분. */
export const SONG_FILE_BUCKET = "song-files";
export const SONG_FILE_PREFIX = `${URL}/storage/v1/object/public/${SONG_FILE_BUCKET}/`;

/** 관리자 계정의 이메일. 화면에는 비밀번호만 묻고, 이 주소는 코드가 대신 보낸다. */
export const ADMIN_EMAIL = "admin@class-music.invalid";

// 로그인은 이 탭에만 둔다(탭을 닫으면 풀린다). 저장소가 막힌 브라우저에서는 메모리에만 둔다.
const memory = new Map<string, string>();
const tabStorage = {
  getItem: (k: string) => { try { return sessionStorage.getItem(k); } catch { return memory.get(k) ?? null; } },
  setItem: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { memory.set(k, v); } },
  removeItem: (k: string) => { try { sessionStorage.removeItem(k); } catch { memory.delete(k); } },
};

export const supabase = createClient(URL, PUBLISHABLE_KEY, {
  auth: { storage: tabStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});
