import { useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, CircleCheck, FileText, Layers, Plus } from 'lucide-react';
import type { AppNote, AppProject, AppReminder, AppTask, HabitLogStatus } from '../lib/types';
import type { CalendarBirthdayItem, CalendarHabitOccurrence } from './CalendarView';

type DayItems = {
  tasks: AppTask[];
  notes: AppNote[];
  reminders: AppReminder[];
  projects: AppProject[];
  birthdays: CalendarBirthdayItem[];
  habits: CalendarHabitOccurrence[];
};

interface MobileCalendarProps {
  desktop?: boolean;
  month: string;
  days: { date: Date; dateString: string; dayNumber: number; isCurrentMonth: boolean }[];
  itemsByDate: Map<string, DayItems>;
  dailyNotes: ReadonlySet<string>;
  selected: string;
  today: string;
  unscheduledCount: number;
  pick: (date: Date, key: string) => void;
  moveMonth: (offset: number) => void;
  goToday: () => void;
  openUnscheduled: () => void;
  openDailyNote: () => Promise<void>;
  addTask: () => void;
  editTask: (task: AppTask) => void;
  openNote?: (id: string) => void;
  toggleHabit?: (id: string, date: string, status?: HabitLogStatus) => Promise<void>;
  openPerson?: (person: CalendarBirthdayItem['person']) => void;
}

const tabs = [
  { id: 'all', label: 'Todo', icon: CalendarDays },
  { id: 'note', label: 'Nota diaria', icon: FileText },
  { id: 'tasks', label: 'Tareas', icon: CircleCheck },
  { id: 'agenda', label: 'Agenda', icon: Layers },
] as const;
const action = 'min-h-11 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 text-sm font-semibold text-violet-300 hover:bg-violet-500/20';
const item = 'block w-full rounded-xl border border-[#303046] bg-[#1b1b27] px-3 py-2.5 text-left text-sm';

export function MobileCalendar(props: MobileCalendarProps) {
  const [tab, setTab] = useState<typeof tabs[number]['id']>('all');
  const heading = useRef<HTMLHeadingElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const day = props.itemsByDate.get(props.selected);
  const selectedLabel = new Date(props.selected + 'T12:00:00').toLocaleDateString('es-CO', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
  });
  const hasAgenda = !!(day?.reminders.length || day?.notes.length || day?.projects.length ||
    day?.habits.length || day?.birthdays.length);

  async function dailyAction() {
    if (pending) return;
    setPending(true);
    setError('');
    try { await props.openDailyNote(); }
    catch { setError('No se pudo abrir la nota diaria. Inténtalo de nuevo.'); }
    finally { setPending(false); }
  }

  return (
    <div className={props.desktop
      ? 'min-h-0 flex-1 overflow-y-auto p-4 xl:p-6'
      : 'flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-3 pb-7 pt-[max(0.75rem,env(safe-area-inset-top,0px))] lg:hidden'}>
      <div className={props.desktop ? 'mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,1fr)_minmax(15rem,20rem)] items-start gap-5' : 'mx-auto w-full max-w-xl'}>
        {!props.desktop && <div className="flex items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-lg font-semibold"><CalendarDays className="size-5 text-violet-400" /> Calendario</h1>
          <button type="button" className="min-h-11 rounded-xl px-3 text-sm font-medium text-violet-300 hover:bg-violet-500/10" onClick={props.goToday}>Hoy</button>
        </div>}
        <section aria-label="Mes" className={`mt-2 rounded-2xl border border-[#2e2e41] bg-[#181822] px-2 pb-2 ${props.desktop ? 'col-start-2 row-start-1' : ''}`}>
          <div className="flex items-center justify-between px-1">
            <button type="button" className="grid size-11 place-items-center rounded-xl hover:bg-[#272737]" aria-label="Mes anterior" onClick={() => props.moveMonth(-1)}><ChevronLeft className="size-5" /></button>
            <h2 className="text-sm font-semibold">{props.month}</h2>
            <button type="button" className="grid size-11 place-items-center rounded-xl hover:bg-[#272737]" aria-label="Mes siguiente" onClick={() => props.moveMonth(1)}><ChevronRight className="size-5" /></button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center">
            {['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'].map(label => (
              <span key={label} className="pb-1 text-[11px] font-medium text-gray-400">{label}</span>
            ))}
            {props.days.map(date => {
              const items = props.itemsByDate.get(date.dateString);
              const hasItems = !!(items?.tasks.length || items?.notes.length || items?.reminders.length ||
                items?.birthdays.length || items?.habits.length || items?.projects.length || props.dailyNotes.has(date.dateString));
              const active = date.dateString === props.selected;
              return (
                <button key={date.dateString} type="button" aria-pressed={active}
                  aria-current={date.dateString === props.today ? 'date' : undefined}
                  aria-label={date.date.toLocaleDateString('es-CO', {dateStyle: 'full'}) + (hasItems ? ', con elementos' : '')}
                  onClick={() => {
                    setError('');
                    setTab('all');
                    props.pick(date.date, date.dateString);
                    if (!props.desktop) heading.current?.scrollIntoView({ block: 'nearest' });
                  }}
                  className={`relative grid min-h-10 min-w-0 place-items-center rounded-xl text-sm sm:min-h-11 ${active ? 'bg-violet-600 font-semibold text-white' : date.dateString === props.today ? 'border border-violet-500/60 text-violet-300' : date.isCurrentMonth ? 'text-gray-200 hover:bg-[#262638]' : 'text-gray-500 hover:bg-[#262638]'}`}>
                  {date.dayNumber}
                  {hasItems && <span aria-hidden="true" className={`absolute bottom-1 size-1 rounded-full ${active ? 'bg-white' : 'bg-violet-400'}`} />}
                </button>
              );
            })}
          </div>
        </section>
        <section aria-label="Fecha seleccionada" className={props.desktop ? 'col-start-1 row-start-1 min-w-0' : 'mt-4'}>
          <h2 ref={heading} className={`font-semibold first-letter:uppercase ${props.desktop ? 'text-2xl xl:text-3xl' : 'text-base'}`}>{selectedLabel}</h2>
          <div role="group" aria-label="Contenido del día" className="mb-4 mt-3 grid grid-cols-4 gap-1 rounded-xl border border-[#2e2e41] bg-[#181822] p-1">
            {tabs.map(({id,label,icon: Icon}) => (
              <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}
                className={`flex min-h-11 items-center justify-center gap-1 rounded-lg px-1 text-xs font-medium ${tab === id ? 'bg-violet-500/20 text-violet-200' : 'text-gray-300 hover:bg-[#252535]'}`}>
                <Icon className="size-4 shrink-0" />{label}
              </button>
            ))}
          </div>
          {(tab === 'all' || tab === 'note') && (
            <section className="mb-5 space-y-2">
              <h3 className="text-sm font-semibold text-gray-200">Nota diaria</h3>
              <button type="button" disabled={pending} onClick={dailyAction} className={action + ' flex w-full items-center justify-center gap-2 disabled:opacity-50'}>
                {props.dailyNotes.has(props.selected) ? <FileText className="size-4" /> : <Plus className="size-4" />}
                {pending ? 'Abriendo…' : props.dailyNotes.has(props.selected) ? 'Abrir nota diaria' : 'Nota diaria'}
              </button>
              {error && <p role="alert" className="mt-2 text-sm text-red-300">{error}</p>}
            </section>
          )}
          {(tab === 'all' || tab === 'tasks') && (
            <section className="mb-5 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="mr-auto text-sm font-semibold text-gray-200">Tareas</h3>
                <button type="button" className={action + ' inline-flex items-center gap-1'} onClick={props.addTask}><Plus className="size-4" />Tarea</button>
                {!props.desktop && props.unscheduledCount > 0 && <button type="button" className="min-h-11 rounded-xl px-2 text-sm text-gray-300 hover:bg-[#272737]" onClick={props.openUnscheduled}>Sin fecha ({props.unscheduledCount})</button>}
              </div>
              {day?.tasks.length ? day.tasks.map(task => (
                <button type="button" className={item} key={task.id} onClick={() => props.editTask(task)}>
                  <span className={task.status === 'completed' ? 'line-through text-gray-400' : 'text-gray-100'}>{task.title}</span>
                  <span className="ml-2 text-xs text-gray-400">Editar</span>
                </button>
              )) : <p className="rounded-xl bg-[#181822] px-3 py-4 text-sm text-gray-400">Sin tareas en esta fecha.</p>}
            </section>
          )}
          {(tab === 'agenda' || (tab === 'all' && hasAgenda)) && (
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-gray-200">Agenda</h3>
              {day?.reminders.map(reminder => (
                <div className={item} key={reminder.id}>{new Date(reminder.remind_at).toLocaleTimeString('es-CO', {hour: '2-digit', minute: '2-digit'})} · {reminder.title}</div>
              ))}
              {day?.notes.map(note => (
                <button type="button" className={item} key={note.id} onClick={() => props.openNote?.(note.id)}>{note.title}</button>
              ))}
              {day?.projects.map(project => <div className={item} key={project.id}>Proyecto · {project.title}</div>)}
              {day?.birthdays.map(birthday => (
                <button type="button" className={item} key={birthday.id} onClick={() => props.openPerson?.(birthday.person)}>Cumpleaños · {birthday.person.title}</button>
              ))}
              {day?.habits.map(entry => (
                <button type="button" className={item} key={entry.id} aria-pressed={entry.status === 'completed'}
                  onClick={() => props.toggleHabit?.(entry.habit.id, entry.dateKey)}>
                  {entry.status === 'completed' ? '✓ ' : ''}Hábito · {entry.habit.title}
                </button>
              ))}
              {!hasAgenda && <p className="rounded-xl bg-[#181822] px-3 py-4 text-sm text-gray-400">Sin elementos de agenda para esta fecha.</p>}
            </section>
          )}
        </section>
      </div>
    </div>
  );
}
