// 왼쪽 폴더 나무. 안쪽 폴더는 접고 펼 수 있고, 관리자는 노래를 끌어다 폴더에 놓거나 폴더를 끌어 순서를 바꿀 수 있다.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Folder as FolderIcon, FolderOpen, Library, Pencil } from "lucide-react";
import { placeFolder, type Folder } from "../lib/library";

type Props = {
  folders: Folder[];
  counts: Map<number | null, number>;
  active: number | null;
  admin: boolean;
  onPick: (id: number | null) => void;
  onEdit: (folder: Folder) => void;
  onDropSong: (songId: number, folderId: number | null) => void;
  onReorder: (ids: number[]) => void;
};

export function FolderTree({ folders, counts, active, admin, onPick, onEdit, onDropSong, onReorder }: Props) {
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [over, setOver] = useState<number | null | undefined>(undefined);
  // 폴더를 끌고 있는 동안: 끄는 폴더와, 놓으면 들어갈 자리(그 폴더의 위나 아래 줄)
  const [dragging, setDragging] = useState<number | null>(null);
  const [slot, setSlot] = useState<{ id: number; place: "before" | "after" } | null>(null);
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
  // 노래를 폴더에 놓기
  const songDrop = (folderId: number | null) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(folderId); },
    onDragLeave: () => setOver(undefined),
    onDrop: (e: React.DragEvent) => drop(e, folderId),
  });
  // 폴더를 끄는 중에는 노래 놓기에 반응하지 않는다
  const dropProps = (folderId: number | null) => {
    if (!admin) return {};
    const d = songDrop(folderId);
    return {
      onDragOver: (e: React.DragEvent) => { if (dragging === null) d.onDragOver(e); },
      onDragLeave: d.onDragLeave,
      onDrop: (e: React.DragEvent) => { if (dragging === null) d.onDrop(e); },
    };
  };

  // 폴더를 끌어 순서 바꾸기: 같은 바깥 폴더 안의 폴더 줄 위쪽 절반에 놓으면 앞으로, 아래쪽 절반이면 뒤로.
  // 자리가 안 바뀌거나 다른 바깥 폴더 안의 폴더면 null(놓을 수 없다).
  const placeOf = (e: React.DragEvent, id: number): { place: "before" | "after"; ids: number[] } | null => {
    if (dragging === null) return null;
    const r = e.currentTarget.getBoundingClientRect();
    const place = e.clientY < r.top + r.height / 2 ? "before" : "after";
    const ids = placeFolder(folders, dragging, id, place);
    return ids ? { place, ids } : null;
  };
  const folderRowProps = (f: Folder) => {
    if (!admin) return {};
    return {
      draggable: true,
      onDragStart: (e: React.DragEvent) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/folder", String(f.id)); setDragging(f.id); },
      onDragEnd: () => { setDragging(null); setSlot(null); },
      onDragOver: (e: React.DragEvent) => {
        if (dragging === null) return dropProps(f.id).onDragOver?.(e);
        const hit = placeOf(e, f.id);
        if (!hit) return setSlot(null);
        e.preventDefault();
        setSlot(s => (s?.id === f.id && s.place === hit.place ? s : { id: f.id, place: hit.place }));
      },
      onDragLeave: () => { setOver(undefined); setSlot(s => (s?.id === f.id ? null : s)); },
      onDrop: (e: React.DragEvent) => {
        if (dragging === null) return dropProps(f.id).onDrop?.(e);
        const hit = placeOf(e, f.id);
        e.preventDefault();
        setDragging(null);
        setSlot(null);
        if (hit) onReorder(hit.ids);
      },
    };
  };

  const row = "flex h-10 items-center rounded-control text-ink-2";
  const node = (f: Folder, depth: number): ReactNode => {
    const kids = folders.filter(x => x.parent_id === f.id);
    const isOpen = open.has(f.id);
    const isActive = active === f.id;
    return (
      <li key={f.id}>
        <div className={`group ${row} ${isActive ? "bg-ground-2 text-ink" : "hover:bg-ground-2"} ${over === f.id ? "ring-2 ring-live" : ""} ${dragging === f.id ? "opacity-40" : ""} ${slot?.id === f.id ? (slot.place === "before" ? "shadow-[inset_0_2px_0_0_var(--color-live)]" : "shadow-[inset_0_-2px_0_0_var(--color-live)]") : ""}`}
          style={{ paddingLeft: depth * 14 }} {...folderRowProps(f)}>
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
