// 링크에서 제목·가수·표지를 읽어 온다. 각 서비스가 공개한 oEmbed 주소만 부르고, 실패하면 빈 값을 돌려준다.
import type { Parsed } from "./songs";

export type Meta = { title: string; artist: string; thumb: string };

const OEMBED: Partial<Record<Parsed["provider"], (url: string) => string>> = {
  youtube: u => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(u)}`,
  spotify: u => `https://open.spotify.com/oembed?url=${encodeURIComponent(u)}`,
  soundcloud: u => `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(u)}`,
};

export async function lookupMeta(p: Parsed): Promise<Meta> {
  const none: Meta = { title: "", artist: "", thumb: "" };
  if (p.provider === "audio") {
    // 파일 이름을 제목으로: .../my_song.mp3 → my song
    let file = new URL(p.url).pathname.split("/").pop() ?? "";
    try { file = decodeURIComponent(file); } catch { /* 깨진 글자는 그대로 */ }
    return { ...none, title: file.replace(/\.[^.]+$/, "").replace(/_+/g, " ").trim().slice(0, 100) };
  }
  const make = OEMBED[p.provider];
  if (!make) return none;
  try {
    const r = await fetch(make(p.url), { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return none;
    const j = (await r.json()) as { title?: string; author_name?: string; thumbnail_url?: string };
    const artist = (j.author_name ?? "").replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/i, "").trim();
    let title = (j.title ?? "").trim();
    if (p.provider === "soundcloud" && artist) title = title.replace(new RegExp(`\\s+by\\s+${artist.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`), "");
    return { title: title.slice(0, 100), artist: artist.slice(0, 60), thumb: /^https:\/\//.test(j.thumbnail_url ?? "") ? j.thumbnail_url! : "" };
  } catch {
    return none;
  }
}
