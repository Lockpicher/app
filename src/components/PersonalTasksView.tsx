import { useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, ListChecks, Pencil, Plus } from 'lucide-react';
import type { AppTask } from '../lib/types';

interface Props {
  tasks: AppTask[];
  createdTaskId: string | null;
  onCreate: (task: Partial<AppTask>) => Promise<AppTask | null>;
  onUpdate: (id: string, task: Partial<AppTask>) => Promise<void>;
  onEdit: (task: AppTask) => void;
}

export function PersonalTasksView({ tasks, createdTaskId, onCreate, onUpdate, onEdit }: Props) {
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const [error, setError] = useState('');
  const personal = tasks.filter(task => !task.parent_task_id);
  const pending = personal.filter(task => task.status !== 'completed' && task.status !== 'cancelled');
  const closed = personal.filter(task => task.status === 'completed' || task.status === 'cancelled');
  const created = personal.find(task => task.id === createdTaskId);

  async function add(event: FormEvent) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      const task = await onCreate({ title: cleanTitle, status: 'todo', priority: 'medium' });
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
        <button type="button" aria-label={`Editar ${task.title}`} onClick={() => onEdit(task)}
          className="grid size-10 shrink-0 place-items-center rounded-lg text-gray-400 hover:bg-white/10 hover:text-white">
          <Pencil className="size-4" />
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
