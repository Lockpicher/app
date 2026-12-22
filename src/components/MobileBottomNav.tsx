import React, { useState, useRef, useEffect } from 'react';
import { 
  Home, 
  Calendar, 
  CheckSquare,
  Plus, 
  Search, 
  FileText, 
  SquareCheckBig,
  FolderKanban, 
  UserRound, 
  Boxes, 
  Layers, 
  BookOpen, 
  X,
  Sparkles,
  Menu,
  MoreHorizontal,
  Paperclip,
  Mic,
  Image as ImageIcon,
  Palette,
  Bookmark
} from 'lucide-react';
import { ViewMode } from '../lib/types';
import { useLiveDictation } from '../lib/useLiveDictation';

type CaptureKind = 'note' | 'task';
type CreateSurface = CaptureKind | 'options' | null;
type CaptureData = { title: string; content?: string; scheduledDate?: string };

interface MobileBottomNavProps {
  createSurface: CreateSurface;
  onChangeCreateSurface: (surface: CreateSurface) => void;
  captureDismissRef: React.MutableRefObject<(() => void) | null>;
  onCapture: (type: CaptureKind, data: CaptureData) => Promise<void>;
  currentView: ViewMode;
  onSelectView: (view: ViewMode) => void;
  onOpenQuickCreate: (type: 'note' | 'task' | 'page' | 'project' | 'notebook' | 'person' | 'object' | 'file' | 'media' | 'voice' | 'canvas' | 'bookmark') => void;
  onOpenSearch: () => void;
  onOpenMore?: () => void;
  isMoreOpen?: boolean;
  isEditorOpen?: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentView,
  onSelectView,
  onOpenQuickCreate,
  createSurface,
  onChangeCreateSurface,
  captureDismissRef,
  onCapture,
  onOpenSearch,
  onOpenMore,
  isMoreOpen = false,
  isEditorOpen = false
}) => {
  const isMenuOpen = createSurface === 'options';
  const closeMenu = () => onChangeCreateSurface(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close create menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        closeMenu();
      }
    };
    if (isMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isMenuOpen]);

  // Determine active states
  const isHomeActive = currentView === 'home';
  const isCalendarActive = currentView === 'calendar';
  const isTasksActive = currentView === 'tasks';

  // Creation options for Capacities-style "+" button (responsive grid)
  const createOptions: {
    id: 'note' | 'task' | 'voice' | 'file' | 'media' | 'notebook' | 'page' | 'project' | 'person' | 'object' | 'canvas' | 'bookmark';
    label: string;
    icon: any;
    color: string;
    bg: string;
  }[] = [
    {
      id: 'canvas',
      label: 'Nuevo Lienzo',
      icon: Palette,
      color: 'text-pink-400',
      bg: 'bg-pink-950/40 border-pink-800/40 hover:border-pink-600/50'
    },
    {
      id: 'bookmark',
      label: 'Guardar enlace',
      icon: Bookmark,
      color: 'text-cyan-400',
      bg: 'bg-cyan-950/40 border-cyan-800/40 hover:border-cyan-600/50'
    },
    {
      id: 'note',
      label: 'Nueva Nota',
      icon: FileText,
      color: 'text-purple-400',
      bg: 'bg-purple-950/40 border-purple-800/40 hover:border-purple-600/50'
    },
    {
      id: 'task',
      label: 'Nueva Tarea',
      icon: SquareCheckBig,
      color: 'text-amber-400',
      bg: 'bg-amber-950/40 border-amber-800/40 hover:border-amber-600/50'
    },
    {
      id: 'voice',
      label: 'Nueva nota de voz',
      icon: Mic,
      color: 'text-blue-400',
      bg: 'bg-blue-950/40 border-blue-800/40 hover:border-blue-600/50'
    },
    {
      id: 'media',
      label: 'Foto o Vídeo',
      icon: ImageIcon,
      color: 'text-rose-400',
      bg: 'bg-rose-950/40 border-rose-800/40 hover:border-rose-600/50'
    },
    {
      id: 'file',
      label: 'Adjuntar archivo',
      icon: Paperclip,
      color: 'text-cyan-400',
      bg: 'bg-cyan-950/40 border-cyan-800/40 hover:border-cyan-600/50'
    },
    {
      id: 'notebook',
      label: 'Nuevo Cuaderno',
      icon: BookOpen,
      color: 'text-emerald-400',
      bg: 'bg-emerald-950/40 border-emerald-800/40 hover:border-emerald-600/50'
    },
    {
      id: 'page',
      label: 'Nueva Página',
      icon: Layers,
      color: 'text-indigo-400',
      bg: 'bg-indigo-950/40 border-indigo-800/40 hover:border-indigo-600/50'
    },
    {
      id: 'project',
      label: 'Nuevo Proyecto',
      icon: FolderKanban,
      color: 'text-violet-400',
      bg: 'bg-violet-950/40 border-violet-800/40 hover:border-violet-600/50'
    },
    {
      id: 'person',
      label: 'Nuevo Contacto',
      icon: UserRound,
      color: 'text-teal-400',
      bg: 'bg-teal-950/40 border-teal-800/40 hover:border-teal-600/50'
    },
    {
      id: 'object',
      label: 'Nuevo Objeto',
      icon: Boxes,
      color: 'text-pink-400',
      bg: 'bg-pink-950/40 border-pink-800/40 hover:border-pink-600/50'
    }
  ];

  return (
    <>
      {(createSurface === 'note' || createSurface === 'task') && (
        <MobileCapture
          type={createSurface}
          changeSurface={onChangeCreateSurface}
          dismissRef={captureDismissRef}
          onSave={onCapture}
        />
      )}
      {/* Create Sheet / Menu Overlay for Mobile */}
      {isMenuOpen && (
        <div 
          className="konnect-mobile-sheet fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex flex-col justify-end lg:hidden animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de creación rápida"
        >
          <div 
            ref={menuRef}
            className="bg-[#181822] border-t border-[#2e2e42] rounded-t-3xl p-4 sm:p-5 shadow-2xl space-y-3 max-h-[85vh] overflow-y-auto"
            style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom, 0px))' }}
          >
            <div className="flex items-center justify-between pb-2 border-b border-[#252538]">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-blue-600 flex items-center justify-center text-white shadow-sm">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Crear Nuevo Elemento</h3>
                  <p className="text-[10px] text-gray-400">Selecciona qué deseas añadir a tu Segundo Cerebro</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => closeMenu()}
                className="p-1.5 rounded-lg text-gray-400 hover:text-white bg-[#20202e] border border-[#2c2c3e] transition"
                aria-label="Cerrar menú de creación"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {createOptions.map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      closeMenu();
                      onOpenQuickCreate(opt.id);
                    }}
                    className={`py-3.5 px-3 rounded-2xl border transition flex flex-col items-center justify-center text-center group active:scale-[0.97] min-h-[88px] ${opt.bg}`}
                    aria-label={`Crear ${opt.label}`}
                  >
                    <div className={`w-11 h-11 rounded-2xl bg-[#13131c] border border-white/10 flex items-center justify-center mb-2 shadow-sm group-hover:scale-105 transition-transform ${opt.color}`}>
                      <Icon className="w-6 h-6 stroke-[2]" />
                    </div>
                    <span className="font-semibold text-xs text-white leading-tight truncate max-w-full px-1">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Fixed Bottom Navigation Bar (64px + safe-area, 48px touch targets, 56px elevated FAB) */}
      <nav 
        className="konnect-bottom-nav lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#141419]/95 backdrop-blur-md border-t border-[#23232c] flex items-center justify-between px-3 shadow-2xl select-none"
        style={{
          paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          height: 'var(--konnect-nav-space)'
        }}
        aria-label="Navegación inferior"
      >
        {/* 1. Inicio */}
        <button
          type="button"
          onClick={() => onSelectView('home')}
          className={`flex flex-col items-center justify-center min-w-[48px] min-h-[48px] flex-1 py-1 transition active:scale-95 ${
            isHomeActive ? 'text-blue-400 font-bold' : 'text-gray-400 hover:text-gray-200'
          }`}
          aria-label="Ir a Inicio"
          aria-current={isHomeActive ? 'page' : undefined}
        >
          <Home className={`w-6 h-6 mb-1 ${isHomeActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
          <span className="text-[12px] leading-none">Inicio</span>
        </button>

        {/* 2. Calendario */}
        <button
          type="button"
          onClick={() => onSelectView('calendar')}
          className={`flex flex-col items-center justify-center min-w-[48px] min-h-[48px] flex-1 py-1 transition active:scale-95 ${
            isCalendarActive ? 'text-blue-400 font-bold' : 'text-gray-400 hover:text-gray-200'
          }`}
          aria-label="Ir a Calendario"
          aria-current={isCalendarActive ? 'page' : undefined}
        >
          <Calendar className={`w-6 h-6 mb-1 ${isCalendarActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
          <span className="text-[12px] leading-none">Calendario</span>
        </button>

        {/* 3. FAB Central Elevado (56px, elevado ~20px sobre la barra) */}
        <div className="flex-1 flex items-center justify-center">
          <button
            type="button"
            onClick={() => onChangeCreateSurface(createSurface ? null : 'note')}
            className="w-14 h-14 rounded-full bg-blue-600 hover:bg-blue-500 text-white flex items-center justify-center shadow-xl shadow-blue-900/50 active:scale-95 transition-transform transform -translate-y-5 border-2 border-[#141419]"
            title="Capturar una nota o tarea"
            aria-label="Crear nuevo elemento"
            aria-expanded={createSurface !== null}
            aria-haspopup="dialog"
          >
            <Plus className={`w-7 h-7 stroke-[2.5] transition-transform duration-200 ${createSurface ? 'rotate-45' : 'rotate-0'}`} />
          </button>
        </div>

        {/* 4. Tareas */}
        <button
          type="button"
          onClick={() => onSelectView('tasks')}
          className={`flex flex-col items-center justify-center min-w-[48px] min-h-[48px] flex-1 py-1 transition active:scale-95 ${
            isTasksActive ? 'text-blue-400 font-bold' : 'text-gray-400 hover:text-gray-200'
          }`}
          aria-label="Ir a Tareas"
          aria-current={isTasksActive ? 'page' : undefined}
        >
          <CheckSquare className={`w-6 h-6 mb-1 ${isTasksActive ? 'stroke-[2.5]' : 'stroke-2'}`} />
          <span className="text-[12px] leading-none">Tareas</span>
        </button>

        {/* 5. Más (reemplaza a Buscar y al menú hamburguesa) */}
        <button
          type="button"
          onClick={() => {
            if (onOpenMore) onOpenMore();
          }}
          className={`flex flex-col items-center justify-center min-w-[48px] min-h-[48px] flex-1 py-1 transition active:scale-95 ${
            isMoreOpen ? 'text-blue-400 font-bold' : 'text-gray-400 hover:text-gray-200'
          }`}
          aria-label="Abrir menú Más"
          aria-expanded={isMoreOpen}
        >
          <Menu className={`w-6 h-6 mb-1 ${isMoreOpen ? 'stroke-[2.5]' : 'stroke-2'}`} />
          <span className="text-[12px] leading-none">Más</span>
        </button>
      </nav>
    </>
  );
};

interface MobileCaptureProps {
  type: CaptureKind;
  changeSurface: (surface: CreateSurface) => void;
  dismissRef: React.MutableRefObject<(() => void) | null>;
  onSave: (type: CaptureKind, data: CaptureData) => Promise<void>;
}

function MobileCapture({type, changeSurface, dismissRef, onSave}: MobileCaptureProps) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [scheduledDate, setScheduledDate] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const dictation = useLiveDictation();
  const isDictating = dictation.status !== 'idle';
  const titleTooLong = title.trim().length > 250;
  const canSave = !isDictating && !titleTooLong && Boolean(title.trim() || (type === 'note' && content.trim()));

  function record() {
    if (isDictating) {
      dictation.stop();
      return;
    }
    const field = type === 'note' ? setContent : setTitle;
    void dictation.start(text => field(previous => previous.trimEnd() ? previous.trimEnd() + ' ' + text : text));
  }

  function leave(surface: CreateSurface) {
    if (saving.current) return;
    if ((title.trim() || content.trim() || scheduledDate || isDictating) && !window.confirm('¿Descartar esta captura sin guardar?')) return;
    changeSurface(surface);
  }

  useEffect(() => {
    const dismiss = () => leave(null);
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        dismiss();
      }
    };
    dismissRef.current = dismiss;
    window.addEventListener('keydown', handleEscape);
    return () => {
      if (dismissRef.current === dismiss) dismissRef.current = null;
      window.removeEventListener('keydown', handleEscape);
    };
  }, [title, content, scheduledDate, isDictating, dismissRef, changeSurface]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!canSave || saving.current) return;
    saving.current = true;
    setPending(true);
    setError('');
    try {
      await onSave(type, {
        title: title.trim(),
        content: type === 'note' ? content.trim() : undefined,
        scheduledDate: type === 'task' ? scheduledDate || undefined : undefined,
      });
      changeSurface(null);
    } catch {
      setError('No se pudo guardar. Tu captura sigue aquí para que puedas reintentar.');
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  const field = 'w-full min-h-11 rounded-xl border border-[#34344a] bg-[#12121a] px-3 py-2 text-base text-gray-100';
  return (
    <div className="konnect-mobile-sheet fixed inset-0 z-[70] flex flex-col justify-end bg-black/60 lg:hidden"
      role="dialog" aria-modal="true" aria-labelledby="quick-capture-title"
      onClick={event => { if (event.target === event.currentTarget) leave(null); }}>
      <form onSubmit={submit}
        className="flex max-h-full min-h-0 flex-col rounded-t-3xl border border-[#2e2e42] bg-[#181822] text-gray-100">
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#29293a] px-4 py-2">
          <h2 id="quick-capture-title" className="text-sm font-semibold">Captura rápida</h2>
          <button type="button" disabled={pending} onClick={() => leave(null)}
            aria-label="Cerrar captura" className="grid size-11 place-items-center rounded-lg text-gray-300 hover:bg-[#29293a]">
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-4 py-3">
          <div className="flex gap-2" aria-label="Tipo de captura">
            {(['note', 'task'] as const).map(kind => (
              <button key={kind} type="button" disabled={pending || isDictating} aria-pressed={type === kind}
                onClick={() => {setError(''); changeSurface(kind)}}
                className={`min-h-11 rounded-xl px-4 text-sm font-medium ${kind === type ? 'bg-violet-600 text-white' : 'border border-[#34344a] text-gray-300'}`}>
                {kind === 'note' ? 'Nota' : 'Tarea'}
              </button>
            ))}
          </div>
          <label className="block space-y-1 text-xs text-gray-300">
            <span>{type === 'note' ? 'Título opcional' : 'Título'}</span>
            <input autoFocus={type === 'task'} className={field} value={title} maxLength={250}
              required={type === 'task'} disabled={pending} onChange={event => setTitle(event.target.value)}
              placeholder={type === 'note' ? 'Título de la nota' : '¿Qué necesitas hacer?'} />
          </label>
          {type === 'note' ? (
            <label className="block space-y-1 text-xs text-gray-300">
              <span>Nota</span>
              <textarea autoFocus rows={3} className={field} value={content} disabled={pending}
                onChange={event => setContent(event.target.value)} placeholder="Escribe una idea o pega un enlace" />
            </label>
          ) : (
            <label className="block space-y-1 text-xs text-gray-300">
              <span>Día de ejecución opcional</span>
              <input type="date" className={field} value={scheduledDate} disabled={pending}
                onChange={event => setScheduledDate(event.target.value)} />
            </label>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" disabled={pending || dictation.status === 'finishing'} onClick={record}
              className={`inline-flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm font-semibold disabled:opacity-60 ${isDictating ? 'border-rose-600/70 text-rose-300' : 'border-[#34344a] text-violet-300'}`}>
              <Mic className="size-4" />
              {dictation.status === 'listening' ? 'Detener dictado'
                : dictation.status === 'starting' ? 'Cancelar conexión'
                : dictation.status === 'finishing' ? 'Terminando dictado…' : 'Dictar en vivo'}
            </button>
            {dictation.status === 'listening' && <span role="status" className="text-xs text-rose-300">Escuchando</span>}
          </div>
          {dictation.partial && <p className="break-words rounded-lg bg-[#12121a] p-3 text-sm text-gray-300">{dictation.partial}</p>}
          {dictation.error && <p role="alert" className="text-xs text-red-300">{dictation.error}</p>}
          {titleTooLong && <p role="alert" className="text-xs text-amber-300">Acorta el título a 250 caracteres para guardar.</p>}
          {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[#29293a] px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))]">
          <button type="button" disabled={pending} onClick={() => leave('options')}
            className="min-h-11 rounded-lg px-2 text-sm text-gray-300 hover:bg-[#29293a]">Más tipos</button>
          <button type="submit" disabled={pending || !canSave}
            className="min-h-11 rounded-xl bg-violet-600 px-4 text-sm font-semibold text-white disabled:opacity-50">
            {pending ? 'Guardando…' : 'Guardar en bandeja'}
          </button>
        </div>
      </form>
    </div>
  );
}
