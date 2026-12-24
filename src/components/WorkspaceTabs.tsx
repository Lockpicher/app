import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Columns2, FileText, FolderKanban, House, Pin, Plus, Search, X } from 'lucide-react';
import type { AppNote, AppProject } from '../lib/types';
import './workspaceTabs.css';

export type TabKey = `note:${string}` | `project:${string}`;
export type WorkspaceTab = { key: TabKey; pinned: boolean };
type Props = {
  account: string;
  notes: AppNote[];
  projects: AppProject[];
  active?: TabKey;
  secondary?: string;
  focused?: string;
  navigate: (key?: TabKey, promote?: boolean) => Promise<boolean>;
  split: (id?: string) => Promise<boolean>;
  newNote: () => void;
  home: boolean;
  focusMode: boolean;
};
const noteKey = (id: string): TabKey => `note:${id}`;
function readTabs(key: string): WorkspaceTab[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(data)) return [];
    return data.filter(
      (t, i) =>
        typeof t?.key === 'string' &&
        /^(note|project):.+/.test(t.key) &&
        data.findIndex((x) => x?.key === t.key) === i,
    );
  } catch {
    return [];
  }
}
export function WorkspaceTabs(p: Props) {
  const key = 'konnect.tabs.v1.' + p.account;
  const [tabs, setTabs] = useState(() => readTabs(key));
  const [query, setQuery] = useState('');
  const picker = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const titles = new Map<TabKey, string>();
  p.notes.forEach((n) => titles.set(noteKey(n.id), n.title || 'Sin título'));
  p.projects.forEach((pr) => titles.set(`project:${pr.id}`, pr.title));
  const primary = p.active && titles.has(p.active) ? p.active : undefined;
  const side = p.secondary ? noteKey(p.secondary) : undefined;
  const active = side && p.secondary === p.focused ? side : primary;
  useEffect(() => {
    setTabs((prev) => {
      const next = [...prev];
      for (const id of [primary, side])
        if (id && !next.some((t) => t.key === id)) next.push({ key: id, pinned: false });
      return next.length === prev.length ? prev : next;
    });
  }, [primary, side]);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(tabs));
    } catch {}
  }, [tabs, key]);
  const shown = tabs.filter((t) => titles.has(t.key)).sort((a, b) => Number(b.pinned) - Number(a.pinned));
  useEffect(() => {
    list.current
      ?.querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active, shown.length]);
  async function close(id: TabKey) {
    if (id === side) {
      if (!(await p.split())) return;
    } else if (id === primary) {
      const i = shown.findIndex((t) => t.key === id);
      if (!(await p.navigate(side || shown[i + 1]?.key || shown[i - 1]?.key, true))) return;
    }
    setTabs((old) => old.filter((t) => t.key !== id));
  }
  function choose() {
    setQuery('');
    picker.current?.showModal();
  }
  const choices = p.notes
    .filter(
      (n) =>
        noteKey(n.id) !== primary &&
        !n.is_archived &&
        n.para_category !== 'archive' &&
        (n.title || 'Sin título').toLowerCase().includes(query.toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(shown.some((t) => t.key === noteKey(b.id))) -
          Number(shown.some((t) => t.key === noteKey(a.id))) ||
        Date.parse(b.updated_at) - Date.parse(a.updated_at),
    );
  if (p.focusMode || (!shown.length && !primary)) return null;
  return (
    <div className="workspace-tabs">
      <button title="Inicio" aria-current={p.home ? 'page' : undefined} onClick={() => p.navigate()}>
        <House />
      </button>
      <div className="workspace-strip" ref={list}>
        {shown.map((t) => (
          <div
            key={t.key}
            className={'workspace-tab' + (t.key === primary || t.key === side ? ' opened' : '')}
            aria-current={active === t.key ? 'page' : undefined}
          >
            <button className="tab-link" title={titles.get(t.key)} onClick={() => p.navigate(t.key)}>
              {t.key.startsWith('note:') ? <FileText /> : <FolderKanban />}
              <span>{titles.get(t.key)}</span>
            </button>
            <button
              title={t.pinned ? 'Desfijar' : 'Fijar'}
              aria-pressed={t.pinned}
              className="tab-pin"
              onClick={() =>
                setTabs((old) => old.map((x) => (x.key === t.key ? { ...x, pinned: !x.pinned } : x)))
              }
            >
              <Pin />
            </button>
            <button title="Cerrar pestaña" onClick={() => close(t.key)}>
              <X />
            </button>
          </div>
        ))}
      </div>
      <button title="Nueva nota" onClick={p.newNote}>
        <Plus />
      </button>
      {primary?.startsWith('note:') && (
        <button
          className="split-trigger"
          onClick={side ? () => p.split() : choose}
          title={side ? 'Cerrar panel derecho' : 'Abrir otra nota a la derecha'}
        >
          <Columns2 />
          {side ? 'Unir' : 'Dividir'}
        </button>
      )}
      <dialog ref={picker} aria-label="Abrir en paralelo" className="split-picker">
        <div>
          <strong>Abrir en paralelo</strong>
          <button title="Cerrar" onClick={() => picker.current?.close()}>
            <X />
          </button>
        </div>
        <label>
          <Search />
          <input placeholder="Buscar otra nota" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {choices.slice(0, 60).map((n) => (
          <button
            key={n.id}
            onClick={async () => {
              if (await p.split(n.id)) picker.current?.close();
            }}
          >
            <FileText />
            <span>{n.title || 'Sin título'}</span>
            <ArrowLeft style={{ transform: 'rotate(180deg)' }} />
          </button>
        ))}
        {!choices.length && <p>No hay más notas disponibles. Las notas protegidas se abren por separado.</p>}
      </dialog>
    </div>
  );
}
