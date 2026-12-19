import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { AppNote, AppNotebook } from './types';
import { auth } from './auth';
import { db } from './insforge';
import { eligible, offlineStore, overlay, type Draft, type Snapshot } from './noteStore';

export function useNoteSync(owner: string, editing: boolean, notes: AppNote[], books: AppNotebook[],
  setNotes: Dispatch<SetStateAction<AppNote[]>>, setBooks: Dispatch<SetStateAction<AppNotebook[]>>) {
  const [notice, warn] = useState('');
  const [pending, setPending] = useState<Draft[]>([]);
  const [conflict, setConflict] = useState<Draft>();
  const alive = useRef(true);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const deferred = useRef(false);
  const running = useRef<Promise<void> | null>(null);
  const store = offlineStore(owner);
  const current = () => owner && alive.current && auth.accountId === owner;
  const versions = useRef(new Map<string,string>());
  const serial = async (fn: () => Promise<void>) => {
    if (navigator.locks) await navigator.locks.request('konnect-notes:' + owner, fn);
    else await fn();
  };
  const update = (note: AppNote) => {
    versions.current.set(note.id, note.updated_at);
    setNotes(prev => prev.map(n => n.id === note.id ? note : n));
  };
  async function restore() {
    try {
      const cached = await store.read();
      if (!current()) return;
      setPending(cached.drafts);
      setBooks(cached.notebooks);
      setNotes(overlay(cached.notes, cached.drafts));
      warn('Copia local · Sin conexión al servidor');
    } catch { warn('No se pudo leer la copia local'); }
  }
  async function install(snapshot: Snapshot) {
    if (!current()) return;
    const drafts = await store.drafts().catch(() => [] as Draft[]);
    if (!current()) return;
    setConflict(undefined);
    const safe = drafts.filter(d => {
      if (d.creating && eligible(d.note, snapshot.notebooks)) return true;
      const remote = snapshot.notes.find(n => n.id === d.note.id);
      return remote && eligible(remote, snapshot.notebooks) && eligible(d.note, snapshot.notebooks);
    });
    setPending(drafts);
    setBooks(snapshot.notebooks);
    versions.current.clear();
    setNotes(overlay(snapshot.notes, safe));
    warn('');
    await store.replace(snapshot).catch(() => warn('Caché local no disponible'));
    return drafts;
  }
  async function flush(drafts: Draft[], snapshot: Snapshot) {
    for (const draft of drafts) {
      if (!current() || !navigator.onLine) return;
      const {note, base, changes} = draft;
      const remote = snapshot.notes.find(n => n.id === note.id);
      const canWrite = draft.creating ? !remote : remote && eligible(remote, snapshot.notebooks)
        && base && remote.updated_at === base;
      if (!canWrite || !eligible(note, snapshot.notebooks)) {
        setConflict(draft);
        continue;
      }
      if (!current()) return;
      const result = draft.creating
        ? await db.createNote({...changes, id: note.id})
        : await db.updateNote(note.id, changes, base);
      if (!current()) return;
      if (!result) { setConflict(draft); continue; }
      update(result);
      await store.finish(note.id, eligible(result, snapshot.notebooks) ? result : undefined);
      setPending(prev => prev.filter(d => d.note.id !== note.id));
    }
  }
  function refresh() {
    if (running.current) return running.current;
    running.current = serial(async () => {
      if (!current()) return;
      if (editingRef.current) {
        deferred.current = true;
        warn('La sincronización continuará al salir de la nota');
        return;
      }
      if (!navigator.onLine) return restore();
      try {
        const [notebooks, notes] = await Promise.all([db.getNotebooks(), db.getNotes()]);
        if (!current()) return;
        if (editingRef.current) { deferred.current = true; return; }
        if (!notebooks.length && !notes.length && (await store.drafts().catch(() => null))?.length === 0 && current()) {
          const first = await db.createNotebook({ name: 'Mi Primer Cuaderno', description: 'Cuaderno principal',
            cover_type: 'gallery', cover_url: 'classic-minimal', color: '#3b82f6', is_default: true, is_archived: false });
          if (first) notebooks.push(first);
        }
        const snapshot = {notes, notebooks};
        const drafts = await install(snapshot);
        if (drafts?.length) await flush(drafts, snapshot);
      } catch {
        if (!notes.length && !books.length) await restore();
        warn('Sincronización pendiente · Reintenta cuando haya conexión');
      }
    }).finally(() => { running.current = null; });
    return running.current;
  }
  useEffect(() => {
    if (!editing && owner && navigator.onLine && (deferred.current || pending.length > 0)) {
      deferred.current = false;
      void refresh();
    }
  }, [editing, owner, pending.length]);
  useEffect(() => {
    alive.current = true;
    if (!owner) return;
    const online = () => { void refresh(); };
    const offline = () => warn('Sin conexión · Edición local de notas disponibles');
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      alive.current = false;
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, [owner, notes.length, books.length]);

  async function save(id: string, changes: Partial<AppNote>) {
    const note = notes.find(n => n.id === id);
    if (!note || !current()) throw new Error('La nota ya no está disponible');
    await serial(async () => {
      if (!current()) throw new Error('Sesión cerrada');
      const version = versions.current.get(id) || note.updated_at;
      if (!version) throw new Error('Esta nota no tiene una versión válida. Recarga la biblioteca.');
      if (changes.para_category !== undefined || changes.area_id !== undefined || changes.properties) {
        changes = {...changes, properties: {...note.properties, ...changes.properties}};
      }
      const cacheable = eligible(note, books) && eligible({...note, ...changes}, books);
      const queued = await store.pending(id).catch(() => undefined);
      if (!current()) throw new Error('Sesión cerrada');
      if (queued && !queued.creating && queued.base !== version)
        throw new Error('Resuelve primero la edición pendiente');
      if (queued && !cacheable)
        throw new Error('Sincroniza los cambios antes de proteger la nota');
      if (navigator.onLine && !queued) {
        try {
          const result = await db.updateNote(id, changes, version);
          if (!result) throw new Error('La nota cambió o se eliminó. Revisa tu copia antes de salir.');
          if (!current()) return;
          update(result);
          await store.finish(id, eligible(result, books) ? result : undefined)
            .catch(() => warn('No se actualizó la copia local'));
          return;
        } catch (error: any) {
          if (navigator.onLine && !/network|failed to fetch|timeout/i.test(error?.message || '')) throw error;
        }
      }
      if (!cacheable) throw new Error('Las notas protegidas requieren conexión');
      const draft = await store.queue({...note, updated_at: version}, changes);
      setPending(prev => [...prev.filter(d => d.note.id !== id), draft]);
      update(draft.note);
      warn('Guardado en este dispositivo');
    });
  }
  async function create(fields: Partial<AppNote>) {
    if (!current()) throw new Error('Sesión cerrada');
    if (navigator.onLine) {
      const created = await db.createNote(fields);
      if (created && eligible(created, books)) await store.finish(created.id, created)
        .catch(() => warn('No se actualizó la copia local'));
      return created;
    }
    const now = new Date().toISOString();
    const note: AppNote = {title: '', content: '', ...fields, id: crypto.randomUUID(), created_at: now, updated_at: now};
    if (!eligible(note, books)) throw new Error('El cuaderno requiere conexión');
    const draft = await store.queue(note, fields, true);
    setPending(prev => [...prev, draft]);
    warn('Nueva nota guardada en este dispositivo');
    return note;
  }
  async function discard() {
    if (!conflict || !window.confirm('¿Descartar esta edición local y usar la versión del servidor?')) return;
    if (!navigator.onLine) { warn('Conéctate para recuperar la versión del servidor'); return; }
    await store.finish(conflict.note.id);
    setConflict(undefined);
    await refresh();
  }
  async function cacheBooks(notebooks: AppNotebook[]) {
    await store.replace({notes, notebooks}).catch(() => warn('Error actualizando la caché local'));
  }
  return {notice, pending, conflict, refresh, save, create, cacheBooks, discard, forget: store.finish};
}
