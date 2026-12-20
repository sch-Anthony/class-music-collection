// 여러 곳에서 쓰는 작은 부품: 글자 없는 아이콘 버튼, 태그 칩, 재생 중 막대, 팝업(시트).
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { X } from "lucide-react";

/** 아이콘만 있는 버튼. 글자 대신 label 이 마우스를 올렸을 때의 설명과 화면 낭독에 쓰인다. */
export function IconButton({ label, className = "", children, ...rest }: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} title={label} className={`grid size-10 shrink-0 place-items-center rounded-full text-ink-2 hover:bg-ground-2 hover:text-ink disabled:opacity-40 ${className}`} {...rest}>
      {children}
    </button>
  );
}

export function Chip({ children, active, onClick }: { children: ReactNode; active?: boolean; onClick?: () => void }) {
  const cls = `shrink-0 rounded-full px-2.5 py-0.5 text-step--1 ${active ? "bg-ink text-on-accent" : "bg-ground-2 text-ink-2"}`;
  return onClick
    ? <button type="button" aria-pressed={active} onClick={onClick} className={`${cls} ${active ? "" : "hover:bg-line"}`}>{children}</button>
    : <span className={cls}>{children}</span>;
}

/** 재생 중인 곡에서 움직이는 막대 세 개 */
export function Bars({ className = "bg-white" }: { className?: string }) {
  return (
    <span className="flex h-4 items-end gap-[2px]" aria-hidden>
      {[0, 1, 2].map(i => <i key={i} className={`bar w-[3px] rounded-sm ${className}`} style={{ animationDelay: `${i * 0.18}s` }} />)}
    </span>
  );
}

/** 가운데(휴대폰에서는 아래)에서 열리는 팝업. Esc 나 바깥을 누르면 닫힌다. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onClose={onClose}
      onClick={e => { if (e.target === ref.current) onClose(); }}
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-surface p-0 text-ink shadow-3 backdrop:bg-black/30 sm:m-auto sm:max-w-[28rem] sm:rounded-2xl"
    >
      <div className="p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-step-1 font-semibold tracking-heading">{title}</h2>
          <IconButton label="닫기" onClick={onClose} className="-mr-2"><X size={20} /></IconButton>
        </div>
        {children}
      </div>
    </dialog>
  );
}

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="grid min-w-0 gap-1.5">
    <span className="text-step--1 text-ink-3">{label}</span>
    {children}
  </label>
);
