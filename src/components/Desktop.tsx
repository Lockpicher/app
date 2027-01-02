import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  House,
  Inbox,
  Star,
  NotebookPen,
  BookOpen,
  PanelsTopLeft,
  Bookmark,
  FolderKanban,
  Layers,
  Library,
  Archive,
  SquareCheck,
  CalendarDays,
  Flame,
  Bell,
  Shapes,
  Sparkles,
  Network,
  History,
  HardDrive,
  Settings,
  PanelLeftOpen,
  PanelLeftClose,
  ChevronRight,
  ChevronDown,
  ChevronLeft,
  X,
  Pin,
  Link,
  ArrowUpRight,
  FileText,
  Check,
  Plus,
  Search,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Moon,
  Sun,
  Settings2,
  Mic,
  Paperclip,
  Trash2,
  Lock,
  type LucideIcon,
} from 'lucide-react';
import type { Sidebar } from './Sidebar';
import type { HomeView } from './HomeView';
import type { AppNote, AppNotebook, AppReminder, ViewMode } from '../lib/types';
import { useTheme } from '../lib/themeContext';
import { useAI } from '../context/AIContext';
import { reviewQueue } from '../lib/discovery';
import './desktop.css';

type SidebarProps = React.ComponentProps<typeof Sidebar>;
type HomeProps = React.ComponentProps<typeof HomeView>;
type Identity = { account: string; displayName: string };
type HomeExtras = Identity & {
  books: AppNotebook[];
  reminders: AppReminder[];
  openReminders: () => void;
  openProject: (id: string) => void;
  voice: () => void;
};
const widgets = [
  'Continuar donde lo dejaste',
  'Notas recientes',
  'Proyectos activos',
  'Agenda',
  'Mis tareas',
  'Hábitos',
  'Ideas para retomar',
  'Recordatorios',
];
const defaults = {
  dense: false,
  width: 244,
  hidden: [7],
  order: [
    [3, 4, 0, 1],
    [2, 5, 6, 7],
  ],
  closed: ['Productividad', 'Conocimiento', 'Inteligencia', 'Sistema'],
  pins: [] as string[],
  nav: [] as string[],
};
type Layout = typeof defaults;
const Preferences = React.createContext({ layout: defaults, patch: (_v: Partial<Layout>) => {} });
export function DesktopPreferences({ account, children }: { account: string; children: React.ReactNode }) {
  const key = 'konnect.desktop.v2.' + account;
  const [layout, set] = useState<Layout>(() => {
    try {
      const saved = localStorage.getItem(key);
      if (saved) return { ...defaults, ...JSON.parse(saved) };
      const previous = localStorage.getItem('konnect.desktop.v1.' + account);
      if (!previous) return defaults;
      const previousLayout = JSON.parse(previous);
      const previousDefaultOrder = [[0, 1, 2], [3, 4, 5, 6, 7]];
      const keptOrder = previousLayout.order &&
        JSON.stringify(previousLayout.order) !== JSON.stringify(previousDefaultOrder)
        ? previousLayout.order
        : defaults.order;
      return { ...defaults, ...previousLayout, closed: defaults.closed, order: keptOrder };
    } catch {
      return defaults;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(layout));
    } catch {}
  }, [layout, key]);
  const value = useMemo(
    () => ({ layout, patch: (v: Partial<Layout>) => set((old) => ({ ...old, ...v })) }),
    [layout],
  );
  return <Preferences.Provider value={value}>{children}</Preferences.Provider>;
}
const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);
function Popup({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div onClick={(e) => e.stopPropagation()}>
        <div className="title">
          <h2>{title}</h2>
          <button className="tiny" aria-label="Cerrar" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
type Item = {
  id: string;
  title: string;
  icon: LucideIcon;
  action: () => void;
  count?: number;
  active?: boolean;
};
export function DesktopSidebar(p: SidebarProps & Identity) {
  const { layout: l, patch } = React.useContext(Preferences);
  const { toggleAIDrawer } = useAI();
  const [menu, setMenu] = useState<Item | null>(null);
  const [create, setCreate] = useState(false);
  const mini = p.isCollapsed;
  const item = (id: ViewMode, title: string, icon: LucideIcon, count?: number): Item => ({
    id,
    title,
    icon,
    count,
    active: p.currentView === id,
    action: () => p.onSelectView(id),
  });
  const groups: [string, Item[]][] = [
    [
      'Principal',
      [
        item('home', 'Inicio', House),
        item('para_inbox', 'Bandeja de entrada', Inbox, p.counts.inbox),
        item('tasks', 'Tareas', SquareCheck),
        item('calendar', 'Calendario', CalendarDays),
      ],
    ],
    [
      'Mi espacio',
      [
        item('all_notes', 'Notas', NotebookPen),
        item('notebooks', 'Cuadernos', BookOpen),
        item('canvases', 'Lienzos', PanelsTopLeft),
        item('bookmarks', 'Marcadores', Bookmark),
        item('favorites', 'Favoritos', Star),
      ],
    ],
    [
      'Organización',
      [
        item('projects', 'Proyectos', FolderKanban),
        item('para_areas', 'Áreas', Layers),
        item('para_resources', 'Recursos', Library),
        item('para_archives', 'Archivo', Archive),
      ],
    ],
    [
      'Productividad',
      [
        item('habits', 'Hábitos', Flame),
        item('journal', 'Diario', BookOpen),
        item('reminders', 'Recordatorios', Bell, p.counts.reminders),
      ],
    ],
    [
      'Conocimiento',
      [
        {
          id: 'objects',
          title: 'Todos los objetos',
          icon: Shapes,
          action: () => p.onSelectObjectType?.('all'),
          active: p.currentView === 'objects' && p.activeObjectType === 'all',
        },
        ...(p.objectTypes || []).map((t) => ({
          id: 'type-' + t.id,
          title: t.name,
          icon: Shapes,
          active: p.currentView === 'objects' && p.activeObjectType === t.id,
          action: () => p.onSelectObjectType?.(t.id),
        })),
      ],
    ],
    [
      'Inteligencia',
      [
        { id: 'ai', title: 'Asistente IA', icon: Sparkles, action: toggleAIDrawer },
        item('graph', 'Grafo', Network),
        item('para_review', 'Revisión', History),
      ],
    ],
    [
      'Sistema',
      [
        item('files', 'Archivos', HardDrive),
        { id: 'account', title: 'Mi cuenta', icon: Settings, action: () => p.onOpenAuth?.() },
      ],
    ],
  ];
  const list = groups.flatMap((g) => g[1]);
  const rank = (x: Item) => (l.nav.includes(x.id) ? l.nav.indexOf(x.id) : list.indexOf(x) + l.nav.length);
  function link(x: Item, group: Item[], pinned = false) {
    return (
      <button
        key={(pinned ? 'pin-' : '') + x.id}
        className={x.active ? 'active' : ''}
        aria-current={x.active ? 'page' : undefined}
        title={x.title}
        onClick={x.action}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu(x);
        }}
        draggable={!pinned}
        onDragStart={(e) => e.dataTransfer.setData('text/plain', x.id)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const id = e.dataTransfer.getData('text/plain');
          if (id === x.id || !group.some((t) => t.id === id)) return;
          const nav = [...list].sort((a, b) => rank(a) - rank(b)).map((t) => t.id);
          const target = nav.indexOf(x.id);
          nav.splice(nav.indexOf(id), 1);
          nav.splice(target, 0, id);
          patch({ nav });
        }}
      >
        <x.icon />
        <span className="ellipsize">{x.title}</span>
        {!!x.count && <span className="counter">{x.count}</span>}
        {pinned && !mini && <Pin />}
      </button>
    );
  }
  const actions: [string, LucideIcon, (() => void) | undefined][] = [
    ['Nota', NotebookPen, p.onNewNote],
    ['Nota de voz', Mic, p.onNewVoiceNote],
    ['Lista de tareas', SquareCheck, p.onNewTaskNote],
    ['Cuaderno', BookOpen, p.onNewNotebook],
    ['Lienzo', PanelsTopLeft, p.onNewCanvas],
    ['Adjuntar archivo', Paperclip, p.onUploadFile],
  ];
  return (
    <div
      className={'kd railShell ' + (mini ? 'narrow ' : '') + (l.dense ? 'dense' : '')}
      style={{ '--width': l.width + 'px' } as React.CSSProperties}
    >
      <aside className="rail">
        <div className="logo between">
          <div className="inlineRow">
            <svg className="mark" viewBox="0 0 32 32" role="img" aria-label="Konnect">
              <defs>
                <linearGradient id="konnect-mark-gradient" x1="3" y1="2" x2="29" y2="30" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#9b7bff" />
                  <stop offset="1" stopColor="#4b8dff" />
                </linearGradient>
              </defs>
              <rect x="1" y="1" width="30" height="30" rx="8.5" fill="url(#konnect-mark-gradient)" />
              <path d="M9 7v18M9 16 23 7M9 16l14 9" fill="none" stroke="#fff" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="9" cy="7" r="1.4" fill="#fff" />
              <circle cx="23" cy="7" r="1.4" fill="#dce9ff" />
              <circle cx="23" cy="25" r="1.4" fill="#dce9ff" />
            </svg>
            <b>Konnect</b>
          </div>
          <button
            className="tiny"
            onClick={p.onToggleCollapse}
            title={mini ? 'Expandir menú' : 'Plegar menú'}
          >
            {mini ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </div>
        <nav className="sidebody">
          <div className="quick">
            <button className="primary" title="Crear" onClick={() => setCreate(true)}>
              <Plus />
              <span>Crear</span>
            </button>
            <button title="Buscar" onClick={p.onOpenQuickSwitcher}>
              <Search />
              <span>Buscar</span>
            </button>
          </div>
          {groups.map(([title, group], i) => (
            <section key={title}>
              {i > 0 && (
                <button
                  className="label"
                  aria-expanded={!l.closed.includes(title)}
                  onClick={() => patch({ closed: toggle(l.closed, title) })}
                >
                  {title}
                  {l.closed.includes(title) ? <ChevronRight /> : <ChevronDown />}
                </button>
              )}
              {(mini || !l.closed.includes(title)) &&
                group.sort((a, b) => rank(a) - rank(b)).map((x) => link(x, group))}
              {i === 0 && !mini && list.filter((x) => l.pins.includes(x.id)).map((x) => link(x, [], true))}
            </section>
          ))}
          {!mini &&
            p.notes
              .filter((n) => n.is_pinned && !n.is_archived)
              .map((n) => (
                <button key={n.id} onClick={() => p.onSelectNote(n.id)} title={n.title}>
                  <Pin />
                  <span className="ellipsize">{n.title || 'Sin título'}</span>
                </button>
              ))}
        </nav>
        <div className="profile">
          <button onClick={p.onOpenAuth} title="Mi cuenta">
            <div className="avatar">
              {p.displayName
                .split(' ')
                .map((w) => w[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </div>
            <span className="expand ellipsize">
              {p.displayName}
              <small style={{ display: 'block' }}>Espacio personal</small>
            </span>
            <Settings />
          </button>
        </div>
        {!mini && (
          <div
            id="grip"
            role="separator"
            aria-label="Ancho del menú"
            aria-orientation="vertical"
            tabIndex={0}
            aria-valuenow={l.width}
            aria-valuemin={206}
            aria-valuemax={330}
            onKeyDown={(e) => {
              if (['ArrowLeft', 'ArrowRight'].includes(e.key))
                patch({ width: Math.min(330, Math.max(206, l.width + (e.key === 'ArrowLeft' ? -10 : 10))) });
            }}
            onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                patch({ width: Math.min(330, Math.max(206, e.clientX)) });
            }}
          />
        )}
      </aside>
      {menu && (
        <Popup title={menu.title} close={() => setMenu(null)}>
          <button
            className="outlined"
            onClick={() => {
              patch({ pins: toggle(l.pins, menu.id) });
              setMenu(null);
            }}
          >
            <Pin />
            {l.pins.includes(menu.id) ? 'Desfijar acceso' : 'Fijar acceso'}
          </button>
          <p className="hint">Arrastra los accesos dentro de cada grupo para ordenarlos.</p>
        </Popup>
      )}
      {create && (
        <Popup title="Crear" close={() => setCreate(false)}>
          {actions.map(
            ([name, Icon, run]) =>
              run && (
                <button
                  key={name}
                  className="row"
                  onClick={() => {
                    setCreate(false);
                    run();
                  }}
                >
                  <Icon />
                  {name}
                </button>
              ),
          )}
        </Popup>
      )}
    </div>
  );
}

const Wave = React.memo(function Wave() {
  return (
    <svg viewBox="0 0 720 158" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <radialGradient id="kd-glow">
          <stop stopColor="#8254eb" stopOpacity=".2" />
          <stop offset="1" stopColor="#8254eb" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="410" cy="82" rx="300" ry="82" fill="url(#kd-glow)" />
      {Array.from({ length: 57 }, (_, j) => {
        const points = [];
        for (let x = 0; x <= 720; x += 4) {
          const y =
            98 +
            Math.sin(x / 79 + j * 0.041) * 24 +
            Math.cos(x / 44 - j * 0.026) * 15 +
            Math.sin(x / 155 + 2) * 16 +
            j * 0.62 -
            51 * Math.exp(-(((x - 468 - j * 1.5) / 90) ** 2));
          points.push(x + ',' + y.toFixed(2));
        }
        return (
          <polyline
            key={j}
            points={points.join(' ')}
            stroke={'hsl(' + (246 + j * 0.54) + ' 84% ' + (67 + j * 0.33) + '%)'}
            opacity={0.26 + Math.sin(j * 0.12) * 0.15}
            strokeWidth=".8"
            fill="none"
          />
        );
      })}
    </svg>
  );
});
function Cover({ i }: { i: number }) {
  const [a, b, c, d, e] = [
    ['#332456', '#9378df', '#ebcfdd', '#6450a0', '#352853'],
    ['#0c353e', '#418887', '#cce7ce', '#206165', '#123d4b'],
    ['#703f46', '#d08360', '#ffe3ac', '#a45041', '#622e39'],
  ][i];
  return (
    <svg aria-hidden="true" viewBox="0 0 300 140" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={'kd-cover' + i} x2=".4" y2="1">
          <stop stopColor={a} />
          <stop offset="1" stopColor={b} />
        </linearGradient>
      </defs>
      <rect width="300" height="140" fill={'url(#kd-cover' + i + ')'} />
      {i === 0 ? (
        <>
          <circle cx="194" cy="52" r="30" fill={c} />
          <path fill="#aa90d4" d="M0 91 40 66 73 81 114 51 174 91 248 60 300 70V140H0Z" />
          <path fill={d} d="M0 65 46 81 108 98 184 74 246 91 300 66V140H0Z" />
          <path fill={e} d="M0 96Q64 82 135 112T300 77V140H0Z" />
        </>
      ) : i === 1 ? (
        Array.from({ length: 30 }, (_, j) => (
          <path
            key={j}
            d={
              'M-5 ' +
              (20 + j * 4) +
              ' C85 ' +
              (180 + j * 3) +
              ' 144 ' +
              (-100 + j * 7) +
              ' 315 ' +
              (36 + j * 4)
            }
            stroke={c}
            opacity=".49"
            strokeWidth="1.2"
            fill="none"
          />
        ))
      ) : (
        <>
          <circle cx="110" cy="61" r="37" fill={c} />
          <path fill="#efb17e" d="M0 110Q100 50 300 77V140H0Z" />
          <path fill={d} d="M0 65Q115 117 300 60V140H0Z" />
          <path fill={e} d="M0 141Q155 52 300 103V140H0Z" />
        </>
      )}
    </svg>
  );
}
const dateKey = (d: Date) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join(
    '-',
  );
const dateLabel = (d: Date, opts: Intl.DateTimeFormatOptions) => d.toLocaleDateString('es-CO', opts);
function Customize({ close }: { close: () => void }) {
  const { layout: l, patch } = React.useContext(Preferences);
  const { preference, setTheme } = useTheme();
  function move(c: number, j: number, step: number) {
    const order = l.order.map((xs) => [...xs]),
      a = order[c];
    if (!step) order[1 - c].push(a.splice(j, 1)[0]);
    else [a[j], a[j + step]] = [a[j + step], a[j]];
    patch({ order });
  }
  return (
    <Popup title="Personalizar inicio" close={close}>
      <div className="between">
        <b>Apariencia</b>
        <div>
          {(['dark', 'light', 'black', 'minimal', 'system'] as const).map((v, i) => (
            <button key={v} className={v === preference ? 'on' : ''} onClick={() => setTheme(v)}>
              {['Oscuro', 'Claro', 'Negro OLED', 'Minimal', 'Sistema'][i]}
            </button>
          ))}
        </div>
      </div>
      <label className="row">
        <input type="checkbox" checked={l.dense} onChange={() => patch({ dense: !l.dense })} />
        Vista compacta
      </label>
      <p className="hint">Usa las flechas para ordenar los bloques o cambiar de columna.</p>
      {l.order.map((a, c) => (
        <div key={c}>
          <h3>Columna {c ? 'derecha' : 'izquierda'}</h3>
          {a.map((i, j) => (
            <div key={i} className="row">
              <label className="expand inlineRow">
                <input
                  type="checkbox"
                  checked={!l.hidden.includes(i)}
                  onChange={() => patch({ hidden: toggle(l.hidden, i) })}
                />
                {widgets[i]}
              </label>
              <button className="tiny" title="Subir" disabled={!j} onClick={() => move(c, j, -1)}>
                <ArrowUp />
              </button>
              <button
                className="tiny"
                title="Bajar"
                disabled={j === a.length - 1}
                onClick={() => move(c, j, 1)}
              >
                <ArrowDown />
              </button>
              <button className="tiny" title="Cambiar de columna" onClick={() => move(c, j, 0)}>
                {c ? <ArrowLeft /> : <ArrowRight />}
              </button>
            </div>
          ))}
        </div>
      ))}
      <div className="between">
        <button className="muted" onClick={() => patch(defaults)}>
          Restablecer diseño
        </button>
        <button className="primary" onClick={close}>
          Listo
        </button>
      </div>
    </Popup>
  );
}

export function DesktopHome(p: HomeProps & HomeExtras) {
  const { layout: l } = React.useContext(Preferences);
  const { theme, toggleTheme } = useTheme();
  const { toggleAIDrawer } = useAI();
  const [custom, setCustom] = useState(false);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const [day, setDay] = useState(0);
  const at = (offset: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
  const start = day - ((at(day).getDay() + 6) % 7),
    selected = dateKey(at(day)),
    today = dateKey(now);
  const [input, setInput] = useState(''),
    [kind, setKind] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [pending, setPending] = useState('');
  const capture = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = input.trim();
    if (!title || busy) return;
    if (kind === 2 && !/^https?:\/\/[^\s]+$/i.test(title)) {
      setError('Pega un enlace que empiece por https:// o http://');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await p.onQuickCapture?.(kind === 1 ? 'task' : 'note', { title });
      setInput('');
    } catch {
      setError('No se pudo guardar. Conservamos el texto para que puedas reintentar.');
    } finally {
      setBusy(false);
    }
  };
  const time = (s: string) => {
    const diff = Math.max(0, Math.floor((+now - Date.parse(s)) / 60000));
    return diff < 1
      ? 'Ahora'
      : diff < 60
        ? 'Hace ' + diff + ' min'
        : diff < 1440
          ? 'Hace ' + Math.floor(diff / 60) + ' h'
          : dateLabel(new Date(s), { day: 'numeric', month: 'short' });
  };
  const recent = useMemo(
    () =>
      p.notes
        .filter((n) => !n.is_archived && n.para_category !== 'archive')
        .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)),
    [p.notes],
  );
  const book = (n: AppNote) => p.books.find((b) => b.id === n.notebook_id)?.name || 'Sin cuaderno';
  const notes = (items: AppNote[]) =>
    items.map((n, i) => (
      <div key={n.id} className="row">
        <span className={'tile t' + (i % 3)}>
          {n.is_locked ? <Lock /> : n.note_type === 'audio' ? <Mic /> : <FileText />}
        </span>
        <button className="expand" onClick={() => p.onOpenNote(n)}>
          <span className="ellipsize">{n.title || 'Sin título'}</span>
          <small className="ellipsize">{book(n)}</small>
        </button>
        <small>{time(n.updated_at)}</small>
        <button
          className={n.is_favorite ? 'starred accent' : 'tiny'}
          title={n.is_favorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
          onClick={() => p.onToggleFavoriteNote(n)}
        >
          <Star />
        </button>
        {p.onDeleteNote && (
          <button className="tiny" title="Eliminar nota" onClick={() => p.onDeleteNote?.(n.id)}>
            <Trash2 />
          </button>
        )}
      </div>
    ));
  const ideas = useMemo(
    () =>
      l.hidden.includes(6)
        ? []
        : reviewQueue(recent)
            .slice(0, 3)
            .map((x) => x.note),
    [recent, l.hidden, today],
  );
  const projects = p.projects.filter(
    (x) => !x.is_archived && x.status !== 'completed' && x.status !== 'cancelled',
  );
  const iso = now.getDay() || 7;
  const habits = (p.habits || []).filter(
    (h) =>
      !h.is_archived &&
      (!h.start_date || h.start_date <= today) &&
      (!h.end_date || h.end_date >= today) &&
      (h.frequency === 'daily' ||
        (h.frequency === 'custom'
          ? h.frequency_days?.includes(iso)
          : h.frequency === 'weekdays'
            ? iso <= 5
            : iso > 5)),
  );
  const logged = new Set(
    p.habitLogs?.filter((x) => x.date === today && x.status === 'completed').map((x) => x.habit_id),
  );
  const active = p.tasks.filter((t) => t.status !== 'cancelled' && t.status !== 'completed');
  const taskDay = (t: HomeProps['tasks'][number]) => (t.scheduled_date || t.due_date || '').slice(0, 10);
  const tasks = [
    ...active.sort((a, b) => (taskDay(a) || 'z').localeCompare(taskDay(b) || 'z')),
    ...p.tasks.filter(
      (t) => t.completed_at && dateKey(new Date(t.completed_at)) === today && t.status === 'completed',
    ),
  ].slice(0, 6);
  const reminders = p.reminders
    .filter((r) => r.status === 'pending')
    .sort((a, b) => a.remind_at.localeCompare(b.remind_at));
  const events = [
    ...active
      .filter((t) => taskDay(t) === selected)
      .map((t) => ({
        id: 't' + t.id,
        title: t.title,
        subtitle: p.projects.find((pr) => pr.id === t.project_id)?.title || 'Tarea',
        time: (t.scheduled_date || t.due_date || '').split('T')[1]?.slice(0, 5) || 'Día',
        open: () => p.onOpenTask(t),
      })),
    ...reminders
      .filter((r) => dateKey(new Date(r.remind_at)) === selected)
      .map((r) => ({
        id: 'r' + r.id,
        title: r.title,
        subtitle: 'Recordatorio',
        time: new Date(r.remind_at).toLocaleTimeString('es-CO', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }),
        open: p.openReminders,
      })),
  ].sort((a, b) => a.time.localeCompare(b.time));
  const empty = (text: string) => <p className="empty">{text}</p>;
  const bar = (pct: number) => (
    <div className="bar">
      <i style={{ width: pct + '%' }} />
    </div>
  );
  const check = (id: string, done: boolean, title: string, run: () => Promise<void> | undefined) => (
    <button
      aria-label={title}
      aria-pressed={done}
      disabled={!!pending}
      className={'check ' + (done ? 'done' : '')}
      onClick={async () => {
        setPending(id);
        try {
          await run();
        } finally {
          setPending('');
        }
      }}
    >
      {done && <Check />}
    </button>
  );
  function widget(i: number) {
    let tools: React.ReactNode, body: React.ReactNode;
    const more = (view: Parameters<HomeProps['onNavigateToView']>[0], text = 'Ver todas') => (
      <button onClick={() => p.onNavigateToView(view)}>
        {text}
        <ArrowUpRight />
      </button>
    );
    switch (i) {
      case 0:
        tools = more('all_notes');
        body = recent.length ? (
          <div className="covers">
            {recent.slice(0, 3).map((n, j) => (
              <button key={n.id} className="cover" onClick={() => p.onOpenNote(n)}>
                <Cover i={j} />
                <div>
                  <b>
                    {n.is_locked && <Lock />} {n.title || 'Sin título'}
                  </b>
                  <small className="ellipsize">
                    {book(n)} · {time(n.updated_at)}
                  </small>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <button className="outlined" onClick={p.onNewNote}>
            <Plus />
            Crear mi primera nota
          </button>
        );
        break;
      case 1:
        tools = (
          <button title="Buscar notas" onClick={p.onOpenSearch}>
            <Search />
          </button>
        );
        body = recent.length > 3 ? notes(recent.slice(3, 7)) : empty('Las siguientes notas aparecerán aquí.');
        break;
      case 2:
        tools = more('projects', 'Ver todos');
        body = projects.length ? (
          <div className="projects">
            {projects.slice(0, 4).map((pr, j) => {
              const linked = p.tasks.filter((t) => t.project_id === pr.id && t.status !== 'cancelled');
              const pct = linked.length
                ? Math.round((linked.filter((t) => t.status === 'completed').length * 100) / linked.length)
                : 0;
              return (
                <div className="row" key={pr.id}>
                  <span className={'tile t' + (j % 3)}>
                    <FolderKanban />
                  </span>
                  <button className="expand" onClick={() => p.openProject(pr.id)}>
                    {pr.title}
                    {linked.length > 0 && bar(pct)}
                  </button>
                  <small>{linked.length ? pct + '%' : 'Sin tareas'}</small>
                </div>
              );
            })}
          </div>
        ) : (
          empty('Sin proyectos activos.')
        );
        break;
      case 3:
        tools = (
          <div className="inlineRow" style={{ gap: 0 }}>
            <button title="Semana anterior" onClick={() => setDay(day - 7)}>
              <ChevronLeft />
            </button>
            <button onClick={() => setDay(0)}>Hoy</button>
            <button title="Semana siguiente" onClick={() => setDay(day + 7)}>
              <ChevronRight />
            </button>
          </div>
        );
        body = (
          <>
            <div className="between" style={{ margin: '-6px 0 9px' }}>
              <small className="dayCaption">{dateLabel(at(day), { month: 'long', year: 'numeric' })}</small>
              <button
                className="tiny"
                title="Abrir calendario"
                onClick={() => p.onNavigateToView('calendar')}
              >
                <CalendarDays />
              </button>
            </div>
            <div className="week">
              {Array.from({ length: 7 }, (_, j) => (
                <button
                  key={j}
                  className={start + j === day ? 'primary' : ''}
                  onClick={() => setDay(start + j)}
                  title={dateLabel(at(start + j), { dateStyle: 'full' })}
                >
                  <small>{'LMXJVSD'[j]}</small>
                  {at(start + j).getDate()}
                </button>
              ))}
            </div>
            <div>
              {events.length
                ? events.map((e) => (
                    <button className="event" key={e.id} onClick={e.open}>
                      <time>{e.time}</time>
                      <span className="expand">
                        {e.title}
                        <small>{e.subtitle}</small>
                      </span>
                    </button>
                  ))
                : empty('Sin tareas ni recordatorios para este día.')}
            </div>
          </>
        );
        break;
      case 4:
      case 5: {
        const isTask = i === 4,
          total = isTask ? tasks.length : habits.length;
        const done = isTask
          ? tasks.filter((t) => t.status === 'completed').length
          : habits.filter((h) => logged.has(h.id)).length;
        tools = (
          <div className="inlineRow">
            <small>
              {done} de {total}
            </small>
            <button
              title={isTask ? 'Crear tarea' : 'Ver hábitos'}
              onClick={isTask ? p.onNewTask : () => p.onNavigateToView('habits')}
            >
              {isTask ? <Plus /> : <ArrowUpRight />}
            </button>
          </div>
        );
        body = total ? (
          <>
            {bar((done / total) * 100)}
            {isTask
              ? tasks.map((t) => (
                  <div key={t.id} className="row">
                    {check(t.id, t.status === 'completed', t.title, () => p.onToggleTaskComplete(t))}
                    <button className="expand" onClick={() => p.onOpenTask(t)}>
                      {t.title}
                    </button>
                    {taskDay(t) && t.status !== 'completed' && (
                      <small style={{ color: taskDay(t) <= today ? 'var(--orange)' : undefined }}>
                        {taskDay(t) === today ? 'Hoy' : taskDay(t) < today ? 'Atrasada' : taskDay(t).slice(5)}
                      </small>
                    )}
                    {p.onDeleteTask && (
                      <button title="Eliminar tarea" className="tiny" onClick={() => p.onDeleteTask?.(t.id)}>
                        <Trash2 />
                      </button>
                    )}
                  </div>
                ))
              : habits.map((h) => (
                  <div key={h.id} className="row">
                    {check(h.id, logged.has(h.id), h.title, () => p.onToggleHabitLog?.(h.id, today))}
                    <button className="expand" onClick={() => p.onNavigateToView('habits')}>
                      {h.title}
                    </button>
                  </div>
                ))}
          </>
        ) : (
          empty(isTask ? 'No hay tareas pendientes.' : 'Sin hábitos programados para hoy.')
        );
        break;
      }
      case 6:
        body = ideas.length ? notes(ideas) : empty('No hay repasos pendientes.');
        break;
      case 7:
        tools = (
          <button onClick={p.openReminders}>
            Ver todos
            <ArrowUpRight />
          </button>
        );
        body = reminders.length
          ? reminders.slice(0, 5).map((r) => (
              <button className="row" key={r.id} onClick={p.openReminders}>
                <Bell />
                <span className="expand ellipsize">{r.title}</span>
                <small>{dateLabel(new Date(r.remind_at), { day: 'numeric', month: 'short' })}</small>
              </button>
            ))
          : empty('Sin recordatorios pendientes.');
        break;
    }
    return (
      <section key={i} className={i === 0 ? 'recents' : 'panel'}>
        <div className="title">
          <h2>{widgets[i]}</h2>
          {tools}
        </div>
        {body}
      </section>
    );
  }
  return (
    <div className={'kd dashboard ' + (l.dense ? 'dense' : '')}>
      <header>
        <div className="inlineRow crumb">
          <span className="muted">Mi espacio</span>
          <ChevronRight />
          <b>Inicio</b>
        </div>
        <button className="search" onClick={p.onOpenSearch}>
          <Search />
          Buscar en Konnect<kbd>Ctrl K</kbd>
        </button>
        <div className="inlineRow">
          <button className="tiny" title="Cambiar tema" onClick={toggleTheme}>
            {theme === 'dark' ? <Sun /> : <Moon />}
          </button>
          <button className="tiny" title="Recordatorios" onClick={p.openReminders}>
            <Bell />
          </button>
          <button className="assistant on" onClick={toggleAIDrawer}>
            <Sparkles />
            <span>Asistente IA</span>
          </button>
        </div>
      </header>
      <div className="workspace">
        <div className="hero">
          <Wave />
          <div className="expand">
            <div className="date">{dateLabel(now, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
            <h1 className="ellipsize">
              {now.getHours() < 12 ? 'Buenos días' : now.getHours() < 18 ? 'Buenas tardes' : 'Buenas noches'},{' '}
              {p.displayName.split(' ')[0]}
              <span className="accent">.</span>
            </h1>
          </div>
          <button className="outlined" onClick={() => setCustom(true)}>
            <Settings2 />
            Personalizar
          </button>
        </div>
        <form className="capture" onSubmit={capture}>
          <input
            disabled={busy}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setError('');
            }}
            placeholder={
              ['Escribe una idea o pega un enlace…', '¿Qué necesitas hacer?', 'Pega una dirección web…'][kind]
            }
            aria-label="Captura rápida"
          />
          <div className="between">
            <div className="inlineRow">
              {[NotebookPen, SquareCheck, Link].map((Icon, j) => (
                <button
                  key={j}
                  type="button"
                  className={kind === j ? 'on' : 'muted'}
                  aria-pressed={kind === j}
                  onClick={() => {
                    setKind(j);
                    setError('');
                  }}
                >
                  <Icon />
                  {['Nota', 'Tarea', 'Enlace'][j]}
                </button>
              ))}
              <button type="button" className="tiny" onClick={p.voice} title="Grabar nota de voz">
                <Mic />
              </button>
            </div>
            <button className="primary" disabled={busy}>
              {busy ? 'Guardando…' : 'Capturar'}
              <ArrowUpRight />
            </button>
          </div>
          {error && (
            <p role="alert" style={{ color: 'var(--orange)' }}>
              {error}
            </p>
          )}
        </form>
        <div className="columns">
          {l.order.map((a, c) => (
            <div className="stack" key={c}>
              {a.every((i) => l.hidden.includes(i)) ? (
                <button className="outlined" onClick={() => setCustom(true)}>
                  + Añadir bloque
                </button>
              ) : (
                a.filter((i) => !l.hidden.includes(i)).map(widget)
              )}
            </div>
          ))}
        </div>
      </div>
      {custom && <Customize close={() => setCustom(false)} />}
    </div>
  );
}
