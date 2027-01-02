import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock3,
  FileText,
  Image as ImageIcon,
  Link2,
  Mic,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { AppNote } from '../lib/types';

interface JournalViewProps {
  notes: AppNote[];
  onOpenNote: (note: AppNote) => Promise<void> | void;
  onCreateNote: (note: Partial<AppNote>) => Promise<void>;
  onNavigateCalendar?: () => void;
}

type JournalRange = 'all' | 'today' | 'week' | 'month';

const pad = (value: number) => String(value).padStart(2, '0');
const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const fromDateKey = (value: string) => new Date(`${value}T12:00:00`);
const cleanText = (value: unknown) => String(value || '')
  .replace(/<br\s*\/?>/gi, ' ')
  .replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const dateLabel = (value: string, includeYear = false) => fromDateKey(value).toLocaleDateString('es-CO', {
  weekday: 'long', day: 'numeric', month: 'long', ...(includeYear ? { year: 'numeric' } : {})
});

const monthLabel = (date: Date) => date.toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });

const isJournalNote = (note: AppNote) => Boolean(
  note.properties?.daily_date ||
  note.category?.toLowerCase() === 'diario' ||
  note.properties?.journal_entry === true
);

const noteDate = (note: AppNote) => {
  const explicit = note.properties?.daily_date;
  if (typeof explicit === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(explicit)) return explicit;
  return note.created_at ? dateKey(new Date(note.created_at)) : null;
};

const noteSearchText = (note: AppNote) => cleanText([
  note.title,
  note.plain_text,
  note.content,
  note.summary,
  note.category,
  ...(note.tags || []),
  note.audio_transcription,
].join(' ')).toLowerCase();

export const JournalView: React.FC<JournalViewProps> = ({ notes, onOpenNote, onCreateNote, onNavigateCalendar }) => {
  const today = dateKey(new Date());
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(today);
  const [query, setQuery] = useState('');
  const [range, setRange] = useState<JournalRange>('all');
  const [creating, setCreating] = useState(false);

  const journalNotes = useMemo(() => notes.filter(note => !note.is_archived && isJournalNote(note)), [notes]);
  const notesByDate = useMemo(() => {
    const map = new Map<string, AppNote[]>();
    journalNotes.forEach(note => {
      const key = noteDate(note);
      if (!key) return;
      const current = map.get(key) || [];
      current.push(note);
      map.set(key, current);
    });
    return map;
  }, [journalNotes]);

  const visibleNotes = useMemo(() => {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (range === 'week') start.setDate(start.getDate() - 6);
    if (range === 'month') start.setDate(1);
    return journalNotes
      .filter(note => {
        const textMatches = !query.trim() || noteSearchText(note).includes(query.trim().toLowerCase());
        const key = noteDate(note);
        const dateMatches = range === 'all' || (key && fromDateKey(key) >= start && fromDateKey(key) <= now);
        return textMatches && dateMatches;
      })
      .sort((a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime());
  }, [journalNotes, query, range]);

  const selectedNotes = notesByDate.get(selectedDate) || [];
  const firstWeekday = new Date(month.getFullYear(), month.getMonth(), 1).getDay();
  const offset = (firstWeekday + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const calendarCells = Array.from({ length: Math.ceil((offset + daysInMonth) / 7) * 7 }, (_, index) => {
    const day = index - offset + 1;
    return day > 0 && day <= daysInMonth ? new Date(month.getFullYear(), month.getMonth(), day) : null;
  });

  const createEntry = async (date = selectedDate) => {
    setCreating(true);
    try {
      await onCreateNote({
        title: `Diario � ${dateLabel(date, true)}`,
        category: 'Diario',
        note_type: 'text',
        properties: { daily_date: date, journal_entry: true },
      });
    } finally {
      setCreating(false);
    }
  };

  const selectDate = (date: string) => {
    setSelectedDate(date);
    const dateNotes = notesByDate.get(date) || [];
    if (dateNotes.length === 1) void onOpenNote(dateNotes[0]);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-transparent px-3 py-4 sm:px-6 sm:py-6">
      <div className="mx-auto w-full max-w-6xl space-y-5">
        <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-violet-300">
              <BookOpen className="h-4 w-4" /> Diario
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Tu espacio para pensar</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-400">Escribe una entrada diaria, guarda el contexto y vuelve a encontrarlo por fecha, texto o v�nculo.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void createEntry(today)} disabled={creating} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-violet-500 px-4 text-sm font-semibold text-white shadow-lg shadow-violet-500/20 transition hover:bg-violet-400 disabled:opacity-60">
              <Plus className="h-4 w-4" /> Nueva entrada
            </button>
            {onNavigateCalendar && <button type="button" onClick={onNavigateCalendar} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08]"><CalendarDays className="h-4 w-4" /> Abrir calendario</button>}
          </div>
        </header>

        <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:flex-row sm:items-center">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar por fecha, texto, idea o etiqueta." className="h-10 w-full rounded-xl border border-white/10 bg-black/10 pl-9 pr-3 text-sm text-white outline-none placeholder:text-slate-500 focus:border-violet-400/60" />
          </div>
          <select value={range} onChange={event => setRange(event.target.value as JournalRange)} className="h-10 rounded-xl border border-white/10 bg-[#171722] px-3 text-sm text-slate-200 outline-none focus:border-violet-400/60">
            <option value="all">Todas las entradas</option><option value="today">Hoy</option><option value="week">�ltimos 7 d�as</option><option value="month">Este mes</option>
          </select>
          <span className="px-1 text-xs text-slate-500">{visibleNotes.length} {visibleNotes.length === 1 ? 'entrada' : 'entradas'}</span>
        </div>

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(300px,.9fr)]">
          <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
            <div className="mb-4 flex items-center justify-between">
              <button type="button" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.08] hover:text-white" aria-label="Mes anterior"><ChevronLeft className="h-4 w-4" /></button>
              <h2 className="text-sm font-semibold capitalize text-white">{monthLabel(month)}</h2>
              <button type="button" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.08] hover:text-white" aria-label="Mes siguiente"><ChevronRight className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-500">{['Lun', 'Mar', 'Mi�', 'Jue', 'Vie', 'S�b', 'Dom'].map(day => <span key={day} className="py-2">{day}</span>)}</div>
            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((date, index) => {
                if (!date) return <span key={`empty-${index}`} className="min-h-14 rounded-xl" />;
                const key = dateKey(date);
                const entries = notesByDate.get(key) || [];
                const active = selectedDate === key;
                return <button type="button" key={key} onClick={() => selectDate(key)} className={`relative flex min-h-14 flex-col items-center justify-center rounded-xl border text-sm transition ${active ? 'border-violet-400/80 bg-violet-500/20 text-white' : 'border-transparent text-slate-300 hover:border-white/10 hover:bg-white/[0.06]'} ${key === today ? 'font-bold' : ''}`}>
                  <span>{date.getDate()}</span>
                  {entries.length > 0 && <span className="mt-1 flex gap-0.5" aria-label={`${entries.length} entradas`}><span className="h-1.5 w-1.5 rounded-full bg-violet-400" />{entries.length > 1 && <span className="text-[9px] text-violet-300">+{entries.length - 1}</span>}</span>}
                </button>;
              })}
            </div>
            <div className="mt-4 flex items-center gap-2 border-t border-white/10 pt-3 text-xs text-slate-500"><span className="h-2 w-2 rounded-full bg-violet-400" /> D�as con entradas</div>
          </section>

          <section className="rounded-2xl border border-violet-400/20 bg-violet-500/[0.06] p-4 sm:p-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div><p className="text-xs font-semibold uppercase tracking-wide text-violet-300">D�a seleccionado</p><h2 className="mt-1 text-lg font-semibold capitalize text-white">{dateLabel(selectedDate)}</h2></div>
              <CalendarDays className="h-5 w-5 text-violet-300" />
            </div>
            {selectedNotes.length === 0 ? <div className="rounded-xl border border-dashed border-white/15 bg-black/10 p-5 text-center"><Sparkles className="mx-auto h-6 w-6 text-violet-300" /><p className="mt-2 text-sm text-slate-300">Todav�a no hay una entrada para este d�a.</p><button type="button" onClick={() => void createEntry()} disabled={creating} className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg bg-white/10 px-3 text-sm font-semibold text-white hover:bg-white/15 disabled:opacity-60"><Plus className="h-4 w-4" /> Escribir en el diario</button></div> : <div className="space-y-2">{selectedNotes.map(note => <JournalNoteButton key={note.id} note={note} onOpenNote={onOpenNote} />)}</div>}
          </section>
        </div>

        <section>
          <div className="mb-3 flex items-center justify-between"><h2 className="text-sm font-semibold text-white">Entradas recientes</h2><span className="text-xs text-slate-500">El contenido completo se abre en el editor de notas</span></div>
          {visibleNotes.length === 0 ? <div className="rounded-2xl border border-dashed border-white/10 bg-white/[0.02] p-8 text-center text-sm text-slate-500">No encontramos entradas con esos filtros.</div> : <div className="grid gap-3 md:grid-cols-2">{visibleNotes.map(note => <JournalNoteButton key={note.id} note={note} onOpenNote={onOpenNote} detailed />)}</div>}
        </section>
      </div>
    </div>
  );
};

const JournalNoteButton: React.FC<{ note: AppNote; onOpenNote: (note: AppNote) => Promise<void> | void; detailed?: boolean }> = ({ note, onOpenNote, detailed }) => {
  const key = noteDate(note);
  const excerpt = cleanText(note.plain_text || note.summary || note.content).slice(0, detailed ? 180 : 100);
  const hasAudio = Boolean(note.audio_url || note.audio_transcription);
  const hasImage = Boolean(note.thumbnail_url || /<img\b|image/i.test(note.content || ''));
  const hasLink = Boolean(note.properties?.links || /https?:\/\//i.test(note.content || ''));
  return <button type="button" onClick={() => void onOpenNote(note)} className="w-full rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left transition hover:border-violet-400/40 hover:bg-white/[0.06]">
    <div className="flex items-start gap-3"><div className="mt-0.5 rounded-lg bg-violet-500/15 p-2 text-violet-300"><FileText className="h-4 w-4" /></div><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-2 gap-y-1"><h3 className="truncate text-sm font-semibold text-white">{note.title || 'Entrada sin t�tulo'}</h3>{key && <span className="text-xs capitalize text-slate-500">{dateLabel(key)}</span>}</div>{excerpt && <p className="mt-1 line-clamp-2 text-sm leading-5 text-slate-400">{excerpt}</p>}<div className="mt-3 flex items-center gap-3 text-[11px] text-slate-500">{hasAudio && <span className="inline-flex items-center gap-1"><Mic className="h-3 w-3" /> Audio</span>}{hasImage && <span className="inline-flex items-center gap-1"><ImageIcon className="h-3 w-3" /> Imagen</span>}{hasLink && <span className="inline-flex items-center gap-1"><Link2 className="h-3 w-3" /> V�nculo</span>}<span className="ml-auto inline-flex items-center gap-1"><Clock3 className="h-3 w-3" /> Abrir</span></div></div></div>
  </button>;
};


