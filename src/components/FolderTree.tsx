// 왼쪽 폴더 나무. 안쪽 폴더는 접고 펼 수 있고, 관리자는 노래를 끌어다 폴더에 놓을 수 있다.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Folder as FolderIcon, FolderOpen, Library, Pencil } from "lucide-react";
import type { Folder } from "../lib/library";

type Props = {
  folders: Folder[];
  counts: Map<number | null, number>;
  active: number | null;
  admin: boolean;
  onPick: (id: number | null) => void;
  onEdit: (folder: Folder) => void;
  onDropSong: (songId: number, folderId: number | null) => void;
};

export function FolderTree({ folders, counts, active, admin, onPick, onEdit, onDropSong }: Props) {
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [over, setOver] = useState<number | null | undefined>(undefined);
  const parentOf = new Map(folders.map(f => [f.id, f.parent_id]));

  // 고른 폴더가 안쪽에 있으면 바깥 폴더를 펼쳐 둔다
  useEffect(() => {
    const next = new Set<number>();
    for (let p = active === null ? null : parentOf.get(active) ?? null; p !== null; p = parentOf.get(p) ?? null) next.add(p);
    if (next.size) setOpen(o => new Set([...o, ...next]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, folders]);

  // 새로 만든 폴더가 보이도록 그 바깥 폴더를 펼친다(처음 불러올 때는 모두 접어 둔다)
  const seen = useRef<Set<number> | null>(null);
  useEffect(() => {
    // 처음 불러온 목록(seen 이 비어 있을 때)은 새 폴더가 아니니 접어 둔다
    const fresh = folders.filter(f => seen.current?.size && !seen.current.has(f.id) && f.parent_id !== null).map(f => f.parent_id as number);
    if (fresh.length) setOpen(o => new Set([...o, ...fresh]));
    seen.current = new Set(folders.map(f => f.id));
  }, [folders]);

  const drop = (e: React.DragEvent, folderId: number | null) => {
    e.preventDefault();
    setOver(undefined);
    const id = Number(e.dataTransfer.getData("text/song"));
    if (id) onDropSong(id, folderId);
  };
  const dropProps = (folderId: number | null) => admin ? {
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(folderId); },
    onDragLeave: () => setOver(undefined),
    onDrop: (e: React.DragEvent) => drop(e, folderId),
  } : {};

  const row = "flex h-10 items-center rounded-control text-ink-2";
  const node = (f: Folder, depth: number): ReactNode => {
    const kids = folders.filter(x => x.parent_id === f.id);
    const isOpen = open.has(f.id);
    const isActive = active === f.id;
    return (
      <li key={f.id}>
        <div className={`group ${row} ${isActive ? "bg-ground-2 text-ink" : "hover:bg-ground-2"} ${over === f.id ? "ring-2 ring-live" : ""}`} style={{ paddingLeft: depth * 14 }} {...dropProps(f.id)}>
          <button type="button" aria-label={isOpen ? "접기" : "펼치기"} aria-expanded={isOpen} disabled={!kids.length}
            onClick={() => setOpen(o => { const n = new Set(o); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n; })}
            className={`grid size-7 shrink-0 place-items-center ${kids.length ? "" : "invisible"}`}>
            <ChevronRight size={14} className={`transition-transform ${isOpen ? "rotate-90" : ""}`} />
          </button>
          <button type="button" onClick={() => { if (kids.length) setOpen(o => new Set(o).add(f.id)); onPick(f.id); }} aria-current={isActive} className="flex h-full min-w-0 flex-1 items-center gap-2.5 text-left">
            {isActive ? <FolderOpen size={18} className="shrink-0" /> : <FolderIcon size={18} className="shrink-0" />}
            <span className="truncate text-step--1">{f.name}</span>
          </button>
          <span className="px-2 text-step--1 tabular-nums text-ink-3">{counts.get(f.id) ?? 0}</span>
          {admin && <button type="button" aria-label={`${f.name} 폴더 고치기`} title="폴더 고치기" onClick={() => onEdit(f)} className="mr-1 grid size-8 place-items-center rounded-full text-ink-3 hover:bg-line hover:text-ink"><Pencil size={14} /></button>}
        </div>
        {kids.length > 0 && isOpen && <ul>{kids.map(k => node(k, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <nav aria-label="폴더">
      <div className={`${row} ${active === null ? "bg-ground-2 text-ink" : "hover:bg-ground-2"} ${over === null ? "ring-2 ring-live" : ""}`} {...dropProps(null)}>
        <button type="button" onClick={() => onPick(null)} aria-current={active === null} className="flex h-full min-w-0 flex-1 items-center gap-2.5 pl-7 text-left">
          <Library size={18} className="shrink-0" />
          <span className="truncate text-step--1">전체</span>
        </button>
        <span className="px-2 pr-3 text-step--1 tabular-nums text-ink-3">{counts.get(null) ?? 0}</span>
      </div>
      <ul className="mt-1">{folders.filter(f => f.parent_id === null).map(f => node(f, 0))}</ul>
    </nav>
  );
}
