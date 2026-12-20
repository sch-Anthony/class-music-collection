// 노래 링크 해석, 장르 목록, 표지 주소. 화면과 Worker 가 같이 쓴다(그래서 브라우저·Worker 전용 API 를 쓰지 않는다).

export type Provider = "youtube" | "spotify" | "soundcloud" | "apple" | "audio" | "link";
export type Parsed = { provider: Provider; id: string; url: string };

/** 노래를 추천할 때 고르는 장르. 처음 열 때 같은 이름의 폴더도 만들어진다. */
export const GENRES = ["K-POP", "팝", "힙합", "R&B", "발라드", "록", "인디", "일렉트로닉", "재즈", "클래식", "OST", "기타"];

const AUDIO_FILE = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i;
const YT_HOSTS = ["youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com"];

const youtube = (id: string | null | undefined): Parsed | null =>
  id && /^[\w-]{11}$/.test(id) ? { provider: "youtube", id, url: `https://www.youtube.com/watch?v=${id}` } : null;

/** 붙여넣은 주소가 어떤 노래 링크인지 알아낸다. 주소가 아니면 null, 처음 보는 사이트면 provider 가 "link". */
export function parseLink(raw: string): Parsed | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  const [, a, b] = u.pathname.split("/");

  if (host === "youtu.be") { const p = youtube(a); if (p) return p; }
  if (YT_HOSTS.includes(host)) {
    const p = u.pathname === "/watch" ? youtube(u.searchParams.get("v")) : ["shorts", "embed", "live", "v"].includes(a) ? youtube(b) : null;
    if (p) return p;
  }
  if (host === "open.spotify.com") {
    const m = u.pathname.match(/\/(track|album|playlist|episode|show)\/([A-Za-z0-9]+)/);
    if (m) return { provider: "spotify", id: `${m[1]}/${m[2]}`, url: `https://open.spotify.com/${m[1]}/${m[2]}` };
  }
  if (host === "soundcloud.com" && u.pathname.split("/").filter(Boolean).length >= 2) {
    const url = `https://soundcloud.com${u.pathname}`;
    return { provider: "soundcloud", id: url, url };
  }
  if (host === "music.apple.com") return { provider: "apple", id: u.pathname + u.search, url: u.toString() };
  if (AUDIO_FILE.test(u.pathname)) return { provider: "audio", id: "", url: u.toString() };
  return { provider: "link", id: "", url: u.toString() };
}

/** 사이트 안에 끼워 넣어 재생하는 플레이어 주소와 높이(유튜브·오디오 파일은 따로 다룬다). */
export function embedOf(p: Parsed): { src: string; height: number } | null {
  if (p.provider === "spotify") return { src: `https://open.spotify.com/embed/${p.id}`, height: p.id.startsWith("track") ? 152 : 352 };
  if (p.provider === "soundcloud") return { src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(p.id)}&auto_play=true&visual=false&show_comments=false`, height: 166 };
  if (p.provider === "apple") return { src: `https://embed.music.apple.com${p.id}`, height: 175 };
  return null;
}

/** 목록에 보여 줄 표지. 유튜브는 주소로 만들고, 나머지는 저장해 둔 것을 쓴다. */
export function thumbOf(song: { url: string; thumb: string }): string {
  const p = parseLink(song.url);
  return p?.provider === "youtube" ? `https://i.ytimg.com/vi/${p.id}/mqdefault.jpg` : song.thumb;
}

/** 장르를 맨 앞에 둔 노래의 태그 전체(중복 없이). */
export const tagsOf = (s: { genre: string; tags: string[] }) => [...new Set([s.genre, ...s.tags].filter(Boolean))];
