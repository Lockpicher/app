import { useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react';
import type { AppObject, AppTask } from '../lib/types';

interface Props {
  tasks: AppTask[];
  lists: AppObject[];
  onCreateList: (title: string) => Promise<AppObject | null>;
  onRenameList: (id: string, title: string) => Promise<void>;
  onDeleteList: (id: string) => Promise<void>;
  createdTaskId: string | null;
  onCreate: (task: Partial<AppTask>) => Promise<AppTask | null>;
  onUpdate: (id: string, task: Partial<AppTask>) => Promise<void>;
  onEdit: (task: AppTask) => void;
  onDelete: (id: string) => Promise<void>;
}

export function PersonalTasksView({ tasks, lists, onCreateList, onRenameList, onDeleteList, createdTaskId, onCreate, onUpdate, onEdit, onDelete }: Props) {
  const [selectedList, setSelectedList] = useState('all');
  const [listFormOpen, setListFormOpen] = useState(false);
  const [manageListsOpen, setManageListsOpen] = useState(false);
  const [listTitle, setListTitle] = useState('');
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [listError, setListError] = useState('');
  const [savingList, setSavingList] = useState(false);
  const listInFlight = useRef(false);
  const knownListIds = new Set(lists.map(list => list.id));
  const activeList = selectedList === 'unassigned' || knownListIds.has(selectedList) ? selectedList : 'all';

  function openListForm(list?: AppObject) {
    setEditingListId(list?.id ?? null);
    setListTitle(list?.title ?? '');
    setListError('');
    setListFormOpen(true);
  }

  async function deleteList(list: AppObject) {
    if (listInFlight.current || !window.confirm(`¿Eliminar la lista «${list.title}»? Sus tareas quedarán en «Sin lista».`)) return;
    listInFlight.current = true;
    setSavingList(true);
    setListError('');
    try {
      await onDeleteList(list.id);
      setSelectedList(previous => previous === list.id ? 'unassigned' : previous);
      if (editingListId === list.id) setListFormOpen(false);
    } catch {
      setListError('No se pudo eliminar la lista. Inténtalo de nuevo.');
    } finally {
      listInFlight.current = false;
      setSavingList(false);
    }
  }

  function taskListId(task: AppTask) {
    const value = task.properties?.personal_list_id;
    return typeof value === 'string' && knownListIds.has(value) ? value : 'unassigned';
  }

  async function saveList(event: FormEvent) {
    event.preventDefault();
    const name = listTitle.trim();
    if (!name || listInFlight.current) return;
    if (lists.some(list => list.id !== editingListId && list.title.localeCompare(name, 'es', { sensitivity: 'base' }) === 0)) {
      setListError('Ya tienes una lista con ese nombre.');
      return;
    }
    listInFlight.current = true;
    setSavingList(true);
    setListError('');
    try {
      if (editingListId) {
        await onRenameList(editingListId, name);
      } else {
        const list = await onCreateList(name);
        if (!list) throw new Error();
        setSelectedList(list.id);
      }
      setListTitle('');
      setListFormOpen(false);
    } catch {
      setListError('No se pudo guardar la lista. Inténtalo de nuevo.');
    } finally {
      listInFlight.current = false;
      setSavingList(false);
    }
  }
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState('');
  const personal = tasks.filter(task => !task.parent_task_id);
  const visible = activeList === 'all' ? personal : personal.filter(task => taskListId(task) === activeList);
  const pending = visible.filter(task => task.status !== 'completed' && task.status !== 'cancelled');
  const closed = visible.filter(task => task.status === 'completed' || task.status === 'cancelled');
  const created = visible.find(task => task.id === createdTaskId);

  async function add(event: FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      const task = await onCreate({
        title: cleanTitle, status: 'todo', priority: 'medium',
        ...(knownListIds.has(activeList) ? { properties: { personal_list_id: activeList } } : {}),
      });
      if (!task) throw new Error();
      setTitle(previous => previous.trim() === cleanTitle ? '' : previous);
    } catch {
      setError('No se pudo guardar la tarea. Inténtalo de nuevo.');
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  function renderTask(task: AppTask) {
    const closedTask = task.status === 'completed' || task.status === 'cancelled';
    const scheduled = task.scheduled_date || task.due_date;
    return (
      <li key={task.id} className="flex min-h-12 items-center gap-3 px-3">
        <input type="checkbox" className="size-5 shrink-0 accent-violet-500"
          aria-label={`${closedTask ? 'Reabrir' : 'Completar'} ${task.title}`} checked={closedTask}
          onChange={event => {
            const checked = event.target.checked;
            void onUpdate(task.id, { status: checked ? 'completed' : 'todo', completed_at: checked ? new Date().toISOString() : null });
          }} />
        <div className="min-w-0 flex-1 py-2">
          <span className={`block break-words text-sm ${closedTask ? 'text-gray-400 line-through' : 'text-gray-100'}`}>{task.title}</span>
          {scheduled && <span className="text-xs text-gray-400">{scheduled.slice(0, 10).split('-').reverse().join('/')}</span>}
        </div>
        {lists.length > 0 && (
          <select aria-label={`Lista de ${task.title}`} value={taskListId(task)}
            onChange={event => {
              const next = event.target.value;
              void onUpdate(task.id, { properties: { ...task.properties, personal_list_id: next === 'unassigned' ? null : next } });
            }}
            className="max-w-[7rem] min-w-0 rounded-lg border border-[#343448] bg-[#191923] px-1.5 py-2 text-xs text-gray-300 sm:max-w-[10rem]">
            <option value="unassigned">Sin lista</option>
            {lists.map(list => <option key={list.id} value={list.id}>{list.title}</option>)}
          </select>
        )}
        <button type="button" aria-label={`Editar ${task.title}`} onClick={() => onEdit(task)}
          className="grid size-10 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-white/10 hover:text-white">
          <Pencil className="size-4" />
        </button>
        <button type="button" aria-label={`Eliminar ${task.title}`} title="Eliminar tarea"
          onClick={() => {
            if (window.confirm(`¿Eliminar la tarea «${task.title}»?`)) void onDelete(task.id);
          }}
          className="grid size-9 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-red-500/10 hover:text-red-300">
          <Trash2 className="size-4" />
        </button>
      </li>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-[#14141c] px-4 pb-8 pt-4 sm:px-6 sm:pt-7">
      <section className="mx-auto w-full max-w-2xl space-y-4" aria-labelledby="personal-tasks-heading">
        <div className="flex items-center gap-2">
          <ListChecks className="size-5 text-violet-400" />
          <h1 id="personal-tasks-heading" className="text-xl font-semibold text-white">Tareas personales</h1>
          <span className="ml-auto text-sm text-gray-400">
            {pending.length} {pending.length === 1 ? 'pendiente' : 'pendientes'}
          </span>
        </div>
        <p className="text-xs text-gray-400">Las tareas vinculadas a proyectos se gestionan dentro de Proyectos.</p>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Mostrar lista" value={activeList} disabled={savingList}
            onChange={event => {
              setSelectedList(event.target.value);
              setListFormOpen(false);
              setListError('');
            }}
            className="min-h-10 min-w-0 max-w-full flex-1 rounded-lg border border-[#343448] bg-[#191923] px-3 text-sm text-gray-100">
            <option value="all">Todas las tareas</option>
            <option value="unassigned">Sin lista</option>
            {lists.map(list => <option key={list.id} value={list.id}>{list.title}</option>)}
          </select>
          <button type="button" aria-expanded={listFormOpen && !editingListId} disabled={savingList}
            onClick={() => openListForm()}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-violet-500/30 px-3 text-sm font-semibold text-violet-200 hover:bg-violet-500/15">
            <Plus className="size-4" />Nueva lista
          </button>
        </div>
        <div className="space-y-2">
          <button type="button" aria-expanded={manageListsOpen} aria-controls="personal-list-manager"
            onClick={() => setManageListsOpen(open => !open)}
            className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-[#343448] bg-[#191923] px-3 text-left text-sm font-semibold text-violet-200 hover:bg-violet-500/10">
            <span className="flex items-center gap-2"><ListChecks aria-hidden="true" className="size-4" />Administrar listas</span>
            <span className="text-xs font-normal text-gray-300">{lists.length} {lists.length === 1 ? 'lista' : 'listas'}</span>
          </button>
          {manageListsOpen && (
            <section id="personal-list-manager" aria-label="Administrar listas" className="rounded-xl border border-[#343448] bg-[#191923]">
              {lists.length === 0 ? (
                <div className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <p className="text-sm text-gray-300">Todavía no hay listas guardadas.</p>
                  <button type="button" disabled={savingList} onClick={() => openListForm()}
                    className="min-h-10 rounded-lg px-2 text-sm font-medium text-violet-200 hover:bg-violet-500/15">
                    Crear primera lista
                  </button>
                </div>
              ) : (
                <ul className="divide-y divide-[#343448]">
                  {lists.map(list => (
                    <li key={list.id} className="flex min-h-12 items-center gap-2 px-3">
                      <span className="min-w-0 flex-1 break-words py-2 text-sm text-white">{list.title}</span>
                      <button type="button" disabled={savingList} aria-label={`Renombrar ${list.title}`} title="Renombrar lista"
                        onClick={() => openListForm(list)}
                        className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs text-violet-200 hover:bg-violet-500/15">
                        <Pencil aria-hidden="true" className="size-4" /><span className="hidden sm:inline">Renombrar</span>
                      </button>
                      <button type="button" disabled={savingList} aria-label={`Eliminar lista ${list.title}`} title="Eliminar lista"
                        onClick={() => void deleteList(list)}
                        className="grid size-11 shrink-0 place-items-center rounded-lg text-red-300 hover:bg-red-500/10">
                        <Trash2 aria-hidden="true" className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </div>
        {listFormOpen && (
          <form onSubmit={saveList} className="flex flex-wrap gap-2">
            <input key={editingListId ?? 'new'} autoFocus aria-label="Nombre de la lista" placeholder="Ej. Compras" maxLength={80}
              value={listTitle} onChange={event => { setListTitle(event.target.value); setListError(''); }}
              className="min-h-10 min-w-0 flex-1 rounded-lg border border-[#343448] bg-[#191923] px-3 text-sm text-white" />
            <button type="submit" disabled={savingList || !listTitle.trim()}
              className="rounded-lg bg-violet-600 px-3 text-sm font-semibold text-white disabled:opacity-40">
              {savingList ? 'Guardando…' : editingListId ? 'Guardar nombre' : 'Crear lista'}
            </button>
            <button type="button" disabled={savingList} onClick={() => { setListFormOpen(false); setListError(''); }}
              className="min-h-10 rounded-lg px-2 text-xs text-gray-300 hover:bg-white/10">Cancelar</button>
          </form>
        )}
        {listError && <p role="alert" className="text-sm text-red-300">{listError}</p>}
        <form onSubmit={add} className="flex gap-2">
          <input aria-label="Nueva tarea" placeholder="Escribe un pendiente…" value={title} maxLength={250}
            onChange={event => setTitle(event.target.value)}
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-[#343448] bg-[#191923] px-3 text-sm text-white outline-none focus:border-violet-400" />
          <button type="submit" disabled={saving || !title.trim()}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl bg-violet-600 px-3 text-sm font-semibold text-white hover:bg-violet-500 disabled:opacity-40">
            <Plus className="size-4" />Agregar
          </button>
        </form>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        {created && <p role="status" className="flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 className="size-4" />Tarea creada · {created.title}</p>}
        {pending.length > 0 ? (
          <ul className="divide-y divide-[#2a2a39] rounded-xl border border-[#2a2a39] bg-[#191923]">{pending.map(renderTask)}</ul>
        ) : <p className="rounded-xl border border-[#2a2a39] p-4 text-sm text-gray-400">Sin tareas pendientes.</p>}
        {closed.length > 0 && (
          <details className="rounded-xl border border-[#2a2a39] bg-[#191923]">
            <summary className="cursor-pointer px-3 py-3 text-sm text-gray-300">Cerradas ({closed.length})</summary>
            <ul className="divide-y divide-[#2a2a39] border-t border-[#2a2a39]">{closed.map(renderTask)}</ul>
          </details>
        )}
      </section>
    </div>
  );
}
