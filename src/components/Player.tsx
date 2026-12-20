// 아래 재생 바. 유튜브는 공식 플레이어 API 로, mp3 같은 오디오 파일은 <audio> 로 직접 조작하고
// (일시정지·이어 듣기·막대 이동), 스포티파이·사운드클라우드·애플뮤직은 끼워 넣은 플레이어를 그대로 보여 준다.
import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Music2, Pause, Play, Shuffle, SkipBack, SkipForward, X } from "lucide-react";
import type { Song } from "../lib/library";
import { embedOf, parseLink, thumbOf } from "../lib/songs";
import { IconButton } from "./ui";

declare global { interface Window { YT?: any; onYouTubeIframeAPIReady?: () => void } }

/** 유튜브 플레이어 스크립트를 한 번만 불러온다. */
function loadYouTube(): Promise<any> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  return new Promise(resolve => {
    const before = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { before?.(); resolve(window.YT); };
    if (!document.getElementById("yt-api")) {
      const s = Object.assign(document.createElement("script"), { id: "yt-api", src: "https://www.youtube.com/iframe_api" });
      document.head.append(s);
    }
  });
}

type Props = {
  song: Song;
  playing: boolean;
  setPlaying: (v: boolean) => void;
  shuffle: boolean;
  onShuffle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
};

export function Player({ song, playing, setPlaying, shuffle, onShuffle, onPrev, onNext, onClose }: Props) {
  const parsed = useMemo(() => parseLink(song.url), [song.url]);
  const kind = parsed?.provider ?? "link";
  const embed = parsed ? embedOf(parsed) : null;

  const yt = useRef<any>(null);
  const ytReady = useRef(false);
  const ytBox = useRef<HTMLDivElement>(null);
  const wantId = useRef("");
  const audio = useRef<HTMLAudioElement>(null);
  const [time, setTime] = useState({ pos: 0, dur: 0 });
  const [failed, setFailed] = useState(false); // 퍼가기가 막힌 영상이나 열리지 않는 파일
  useEffect(() => setFailed(false), [song.id]);

  // 곡이 끝났을 때 항상 "지금 화면 기준의 다음 곡"으로 넘어가도록 최신 함수를 들고 있는다.
  const next = useRef(onNext);
  useEffect(() => { next.current = onNext; });

  // 곡이 바뀔 때: 유튜브 곡이면 플레이어를 만들거나 새 영상으로 바꾸고, 아니면 멈춘다.
  useEffect(() => {
    if (kind !== "youtube" || !parsed) { yt.current?.stopVideo?.(); return; }
    wantId.current = parsed.id;
    let stale = false;
    loadYouTube().then(YT => {
      if (stale) return;
      if (yt.current) { if (ytReady.current) yt.current.loadVideoById(wantId.current); return; }
      const el = document.createElement("div");
      ytBox.current?.append(el);
      yt.current = new YT.Player(el, {
        width: "100%", height: "100%",
        playerVars: { playsinline: 1, rel: 0 },
        events: {
          onReady: (e: any) => { ytReady.current = true; e.target.loadVideoById(wantId.current); },
          onError: () => { setFailed(true); setPlaying(false); },
          onStateChange: (e: any) => {
            if (e.data === 0) next.current();
            else if (e.data === 1) { setFailed(false); setPlaying(true); }
            else if (e.data === 2) setPlaying(false);
          },
        },
      });
    });
    return () => { stale = true; };
  }, [kind, parsed?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // 닫을 때 유튜브 플레이어를 없애 소리가 남지 않게 한다.
  useEffect(() => () => { yt.current?.destroy?.(); yt.current = null; ytReady.current = false; }, []);

  // 유튜브 재생 위치는 알림이 없어서 0.5초마다 읽는다.
  useEffect(() => {
    if (kind !== "youtube") return;
    const timer = setInterval(() => {
      const p = yt.current;
      if (p?.getCurrentTime) setTime({ pos: p.getCurrentTime() || 0, dur: p.getDuration() || 0 });
    }, 500);
    return () => clearInterval(timer);
  }, [kind]);

  useEffect(() => { if (kind !== "youtube" && kind !== "audio") setTime({ pos: 0, dur: 0 }); }, [song.id, kind]);

  const canControl = (kind === "youtube" || kind === "audio") && !failed;
  const toggle = () => {
    if (kind === "youtube") playing ? yt.current?.pauseVideo?.() : yt.current?.playVideo?.();
    else if (kind === "audio") playing ? audio.current?.pause() : void audio.current?.play();
  };
  const seek = (sec: number) => {
    if (kind === "youtube") yt.current?.seekTo?.(sec, true);
    else if (audio.current) audio.current.currentTime = sec;
    setTime(t => ({ ...t, pos: sec }));
  };

  const thumb = thumbOf(song);
  const pct = time.dur ? Math.min(100, (time.pos / time.dur) * 100) : 0;

  return (
    <>
      {/* 영상·끼워 넣은 플레이어 칸(큰 화면에서는 왼쪽 폴더 아래). 유튜브 약관상 영상은 화면에 보이게 둔다. */}
      <div className={`fixed bottom-24 right-3 z-20 w-64 overflow-hidden rounded-card bg-ink shadow-3 md:left-3 md:right-auto md:w-60 ${kind === "youtube" || embed ? "" : "hidden"}`}>
        <div ref={ytBox} className={`aspect-video w-full [&_iframe]:size-full ${kind === "youtube" ? "" : "hidden"}`} />
        {embed && <iframe key={song.id} src={embed.src} title={song.title} height={embed.height} loading="lazy" allow="autoplay; encrypted-media; clipboard-write" className="block w-full border-0" />}
      </div>

      {kind === "audio" && (
        <audio
          key={song.id} ref={audio} src={song.url} autoPlay
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => next.current()} onError={() => { setFailed(true); setPlaying(false); }}
          onTimeUpdate={e => setTime({ pos: e.currentTarget.currentTime || 0, dur: e.currentTarget.duration || 0 })}
        />
      )}

      <footer className="fixed inset-x-0 bottom-0 z-30 flex h-20 items-center gap-3 border-t border-line bg-surface/95 px-3 backdrop-blur sm:gap-4 sm:px-gutter">
        {canControl && (
          <div className="absolute inset-x-0 -top-px h-1 bg-line">
            <div className="h-full bg-live" style={{ width: `${pct}%` }} />
            <input type="range" aria-label="재생 위치" min={0} max={Math.max(1, Math.floor(time.dur))} value={Math.floor(time.pos)} onChange={e => seek(Number(e.target.value))}
              className="absolute inset-x-0 -top-2 h-5 w-full cursor-pointer opacity-0" />
          </div>
        )}
        <span className="hidden size-12 shrink-0 place-items-center overflow-hidden rounded-media bg-ground-2 text-ink-3 sm:grid">
          {thumb ? <img src={thumb} alt="" className="size-full object-cover" /> : <Music2 size={18} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{song.title}</p>
          {failed
            ? <p className="truncate text-step--1 text-danger">여기서는 재생할 수 없어요. 새 창에서 열어 보세요.</p>
            : <p className="truncate text-step--1 text-ink-3">{song.artist || song.genre}</p>}
        </div>
        <IconButton label="무작위 재생" aria-pressed={shuffle} onClick={onShuffle} className={`hidden sm:grid ${shuffle ? "!text-live" : ""}`}><Shuffle size={18} /></IconButton>
        <IconButton label="이전 곡" onClick={onPrev} className="!size-9 sm:!size-10"><SkipBack size={20} /></IconButton>
        {canControl ? (
          <button type="button" aria-label={playing ? "일시정지" : "재생"} title={playing ? "일시정지" : "재생"} onClick={toggle} className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-on-accent hover:opacity-90">
            {playing ? <Pause size={20} /> : <Play size={20} />}
          </button>
        ) : kind === "link" || failed ? (
          <a href={song.url} target="_blank" rel="noreferrer" aria-label="새 창에서 열기" title="새 창에서 열기" className="grid size-12 shrink-0 place-items-center rounded-full bg-accent text-on-accent hover:opacity-90"><ExternalLink size={20} /></a>
        ) : null}
        <IconButton label="다음 곡" onClick={onNext} className="!size-9 sm:!size-10"><SkipForward size={20} /></IconButton>
        <IconButton label="플레이어 닫기" onClick={onClose} className="!size-9 sm:!size-10"><X size={18} /></IconButton>
      </footer>
    </>
  );
}
