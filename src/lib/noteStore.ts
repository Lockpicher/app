import type { AppNote, AppNotebook } from './types';

export function eligible(note: AppNote, notebooks: AppNotebook[]) {
  return !note.is_locked && !note.password_hash && !note.properties?.is_locked &&
    !note.properties?.password_hash && (!note.notebook_id ||
      notebooks.some(b => b.id === note.notebook_id && !b.is_locked && !b.password_hash));
}

export type Draft = { creating?: boolean; base: string; note: AppNote; changes: Partial<AppNote> };
export type Snapshot = { notes: AppNote[]; notebooks: AppNotebook[] };

let connection: Promise<IDBDatabase> | undefined;
function database() {
  return connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open('konnect-notes-v1', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('notes');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

// Resolve only after the entire transaction has committed.
async function transact<T>(owner: string, mode: IDBTransactionMode,
  action: (store: IDBObjectStore, done: (value: T) => void) => void) {
  if (!owner) throw new Error('Falta la cuenta');
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction('notes', mode);
    let value: T;
    tx.oncomplete = () => resolve(value);
    tx.onabort = () => reject(tx.error || new Error('No se pudo guardar en este dispositivo'));
    action(tx.objectStore('notes'), result => { value = result; });
  });
}

export function offlineStore(owner: string) {
  const range = (kind: string) => IDBKeyRange.bound([owner, kind], [owner, kind, []]);
  return {
    read: () => transact<Snapshot & { drafts: Draft[] }>(owner, 'readonly', (s, done) => {
      const notes = s.getAll(range('note'));
      const books = s.get([owner, 'books']);
      const drafts = s.getAll(range('draft'));
      drafts.onsuccess = () => done({ notes: notes.result, notebooks: books.result || [], drafts: drafts.result });
    }),
    replace: ({notes, notebooks}: Snapshot) => transact<void>(owner, 'readwrite', s => {
      s.delete(range('note'));
      s.put(notebooks.filter(b => !b.is_locked && !b.password_hash), [owner, 'books']);
      for (const n of notes) if (eligible(n, notebooks)) s.put(n, [owner, 'note', n.id]);
    }),
    queue: (note: AppNote, changes: Partial<AppNote>, creating = false) =>
      transact<Draft>(owner, 'readwrite', (s, done) => {
        const key = [owner, 'draft', note.id];
        const req = s.get(key);
        req.onsuccess = () => {
          const prev: Draft | undefined = req.result;
          const draft = { creating: prev?.creating ?? creating, base: prev?.base || note.updated_at, note: {...(prev?.note || note), ...changes},
            changes: {...prev?.changes, ...changes} };
          s.put(draft, key);
          done(draft);
        };
      }),
    drafts: () => transact<Draft[]>(owner, 'readonly', (s, done) => {
      const req = s.getAll(range('draft'));
      req.onsuccess = () => done(req.result);
    }),
    pending: (id: string) => transact<Draft | undefined>(owner, 'readonly', (s, done) => {
      const req = s.get([owner, 'draft', id]);
      req.onsuccess = () => done(req.result);
    }),
    finish: (id: string, note?: AppNote) => transact<void>(owner, 'readwrite', s => {
      s.delete([owner, 'draft', id]);
      if (note) s.put(note, [owner, 'note', id]);
      else s.delete([owner, 'note', id]);
    })
  };
}

export function overlay(notes: AppNote[], drafts: Draft[]) {
  const byId = new Map(notes.map(n => [n.id, n]));
  for (const draft of drafts) {
    const current = byId.get(draft.note.id);
    if (!current || current.updated_at === draft.base) byId.set(draft.note.id, draft.note);
  }
  return [...byId.values()];
}
