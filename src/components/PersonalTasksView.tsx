import { useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, ListChecks, Pencil, Plus, Trash2 } from 'lucide-react';
import type { AppObject, AppTask } from '../lib/types';

interface Props {
  tasks: AppTask[];
  lists: AppObject[];
  onCreateList: (title: string) => Promise<AppObject | null>;
  createdTaskId: string | null;
  onCreate: (task: Partial<AppTask>) => Promise<AppTask | null>;
  onUpdate: (id: string, task: Partial<AppTask>) => Promise<void>;
  onEdit: (task: AppTask) => void;
  onDelete: (id: string) => Promise<void>;
}

export function PersonalTasksView({ tasks, lists, onCreateList, createdTaskId, onCreate, onUpdate, onEdit, onDelete }: Props) {
  const [selectedList, setSelectedList] = useState('all');
  const [newListOpen, setNewListOpen] = useState(false);
  const [listTitle, setListTitle] = useState('');
  const [listError, setListError] = useState('');
  const [creatingList, setCreatingList] = useState(false);
  const listInFlight = useRef(false);
  const knownListIds = new Set(lists.map(list => list.id));
  const activeList = selectedList === 'unassigned' || knownListIds.has(selectedList) ? selectedList : 'all';
  function taskListId(task: AppTask) {
    const value = task.properties?.personal_list_id;
    return typeof value === 'string' && knownListIds.has(value) ? value : 'unassigned';
  }

  async function createList(event: FormEvent) {
    event.preventDefault();
    const name = listTitle.trim();
    if (!name || listInFlight.current) return;
    if (lists.some(list => list.title.localeCompare(name, 'es', { sensitivity: 'base' }) === 0)) {
      setListError('Ya tienes una lista con ese nombre.');
      return;
    }
    listInFlight.current = true;
    setCreatingList(true);
    setListError('');
    try {
      const list = await onCreateList(name);
      if (!list) throw new Error();
      setSelectedList(list.id);
      setListTitle('');
      setNewListOpen(false);
    } catch {
      setListError('No se pudo guardar la lista. Inténtalo de nuevo.');
    } finally {
      listInFlight.current = false;
      setCreatingList(false);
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
          <h1 id="personal-tasks-heading" className="text-xl font-semibold text-white">Tareas</h1>
          <span className="ml-auto text-sm text-gray-400">{pending.length} pendientes</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Mostrar lista" value={activeList} onChange={event => setSelectedList(event.target.value)}
            className="min-h-10 min-w-0 max-w-full flex-1 rounded-lg border border-[#343448] bg-[#191923] px-3 text-sm text-gray-100">
            <option value="all">Todas las tareas</option>
            <option value="unassigned">Sin lista</option>
            {lists.map(list => <option key={list.id} value={list.id}>{list.title}</option>)}
          </select>
          <button type="button" aria-expanded={newListOpen} disabled={creatingList}
            onClick={() => { setNewListOpen(open => !open); setListError(''); }}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-violet-500/30 px-3 text-sm font-semibold text-violet-200 hover:bg-violet-500/15">
            <Plus className="size-4" />Nueva lista
          </button>
        </div>
        {newListOpen && (
          <form onSubmit={createList} className="flex flex-wrap gap-2">
            <input autoFocus aria-label="Nombre de la lista" placeholder="Ej. Compras" maxLength={80}
              value={listTitle} onChange={event => { setListTitle(event.target.value); setListError(''); }}
              className="min-h-10 min-w-0 flex-1 rounded-lg border border-[#343448] bg-[#191923] px-3 text-sm text-white" />
            <button type="submit" disabled={creatingList || !listTitle.trim()}
              className="rounded-lg bg-violet-600 px-3 text-sm font-semibold text-white disabled:opacity-40">
              {creatingList ? 'Guardando…' : 'Crear lista'}
            </button>
            {listError && <p role="alert" className="basis-full text-sm text-red-300">{listError}</p>}
          </form>
        )}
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
