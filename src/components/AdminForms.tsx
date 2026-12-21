// 관리자 전용 양식: 로그인, 폴더 만들기·고치기.
import { useState, type FormEvent } from "react";
import { Check, ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { adminApi, stepFolder, type Folder } from "../lib/library";
import { ownerApiError } from "../lib/errors";
import { Field, IconButton } from "./ui";

export function LoginForm({ onLogin, onDone }: { onLogin: (password: string) => Promise<boolean>; onDone: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get("password") ?? "");
    if (!password) return setError("비밀번호를 적어 주세요");
    setBusy(true);
    if (await onLogin(password)) onDone();
    else { setError("비밀번호가 맞지 않아요"); setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <Field label="관리자 비밀번호">
        <input name="password" type="password" autoComplete="current-password" autoFocus className="px-3" aria-invalid={!!error} />
      </Field>
      {error && <p className="text-step--1 text-danger" role="alert">{error}</p>}
      <button aria-label="들어가기" title="들어가기" disabled={busy} className="ml-auto grid size-12 place-items-center rounded-full bg-accent text-on-accent disabled:opacity-50"><Check size={22} /></button>
    </form>
  );
}

/** 폴더에 담긴 폴더들(자기 자신과 그 안쪽 폴더는 옮길 곳 목록에서 뺀다). */
function movableTargets(folders: Folder[], selfId?: number) {
  const out: { id: number; label: string }[] = [];
  const walk = (parent: number | null, depth: number) => {
    for (const f of folders.filter(x => x.parent_id === parent && x.id !== selfId)) {
      out.push({ id: f.id, label: `${"　".repeat(depth)}${f.name}` });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 0);
  return out;
}

export function FolderForm({ folder, parentId, folders, onDone, onReorder }: { folder?: Folder; parentId: number | null; folders: Folder[]; onDone: (message: string) => void; onReorder: (ids: number[]) => void }) {
  const [name, setName] = useState(folder?.name ?? "");
  const [parent, setParent] = useState(String((folder ? folder.parent_id : parentId) ?? ""));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [armed, setArmed] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("폴더 이름을 적어 주세요");
    setBusy(true);
    const parent_id = parent === "" ? null : Number(parent);
    try {
      if (folder) await adminApi.editFolder(folder.id, { name: name.trim(), parent_id });
      else await adminApi.addFolder(name.trim(), parent_id);
      onDone(folder ? "저장했어요" : "폴더를 만들었어요");
    } catch (err) { setError(ownerApiError(err)); setBusy(false); }
  }
  async function remove() {
    if (!folder) return;
    if (!armed) return setArmed(true);
    setBusy(true);
    try { await adminApi.deleteFolder(folder.id); onDone("폴더를 지웠어요"); } catch (err) { setError(ownerApiError(err)); setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <Field label="이름"><input value={name} onChange={e => setName(e.target.value)} maxLength={30} autoFocus className="px-3" /></Field>
      <Field label="들어갈 폴더">
        <select value={parent} onChange={e => setParent(e.target.value)} className="px-3">
          <option value="">맨 위</option>
          {movableTargets(folders, folder?.id).map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      </Field>
      {folder && (() => {
        // 끌어서 바꾸기 어려운 화면(휴대폰)에서도 순서를 바꿀 수 있게 한 칸씩 옮기는 버튼. 같은 바깥 폴더 안에서만 움직인다.
        const up = stepFolder(folders, folder.id, -1), down = stepFolder(folders, folder.id, 1);
        return (
          <div className="flex items-center justify-between" role="group" aria-label="표시 순서">
            <span className="text-step--1 text-ink-3">표시 순서</span>
            <div className="flex gap-1">
              <IconButton label="한 칸 위로" disabled={!up || busy} onClick={() => up && onReorder(up)} className="bg-ground-2"><ChevronUp size={20} /></IconButton>
              <IconButton label="한 칸 아래로" disabled={!down || busy} onClick={() => down && onReorder(down)} className="bg-ground-2"><ChevronDown size={20} /></IconButton>
            </div>
          </div>
        );
      })()}
      {error && <p className="text-step--1 text-danger" role="alert">{error}</p>}
      {folder && armed && <p className="text-step--1 text-ink-2">안의 노래는 지워지지 않고 위 폴더로 올라가요.</p>}
      <div className="flex items-center justify-between">
        {folder ? (
          <IconButton label={armed ? "한 번 더 누르면 지워요" : "폴더 지우기"} onClick={remove} disabled={busy} className={armed ? "bg-danger/10 !text-danger" : ""}><Trash2 size={20} /></IconButton>
        ) : <span />}
        <button aria-label="저장" title="저장" disabled={busy} className="grid size-12 place-items-center rounded-full bg-accent text-on-accent disabled:opacity-50"><Check size={22} /></button>
      </div>
    </form>
  );
}
