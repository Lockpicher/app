import './components/mobileWeb.css';
import { useMobileViewport } from './lib/useMobileViewport';
import { WorkspaceTabs, type TabKey } from './components/WorkspaceTabs';
import { transitionView } from './lib/viewMotion';
import React, { useState, useEffect, useMemo, useRef, Suspense, lazy } from 'react';
import { AppSkeletonScreen, EditorSkeleton } from './components/SkeletonLoader';

const RemindersView = lazy(() => import('./components/RemindersView').then(m => ({ default: m.RemindersView })));
import { PersonalTasksView } from './components/PersonalTasksView';
const TasksView = lazy(() => import('./components/TasksView').then(m => ({ default: m.TasksView })));
const ProjectsView = lazy(() => import('./components/ProjectsView').then(m => ({ default: m.ProjectsView })));
const ObjectsView = lazy(() => import('./components/ObjectsView').then(m => ({ default: m.ObjectsView })));
const GraphView = lazy(() => import('./components/GraphView').then(m => ({ default: m.GraphView })));
const StorageView = lazy(() => import('./components/StorageView').then(m => ({ default: m.StorageView })));
const FilesManagerView = lazy(() => import('./components/FilesManagerView').then(m => ({ default: m.FilesManagerView })));
const CalendarView = lazy(() => import('./components/CalendarView').then(m => ({ default: m.CalendarView })));
const ParaInboxView = lazy(() => import('./components/ParaInboxView').then(m => ({ default: m.ParaInboxView })));
const ParaAreasView = lazy(() => import('./components/ParaAreasView').then(m => ({ default: m.ParaAreasView })));
const ParaArchiveView = lazy(() => import('./components/ParaArchiveView').then(m => ({ default: m.ParaArchiveView })));
const ParaReviewView = lazy(() => import('./components/ParaReviewView').then(m => ({ default: m.ParaReviewView })));
const HabitsView = lazy(() => import('./components/HabitsView').then(m => ({ default: m.HabitsView })));
const JournalView = lazy(() => import('./components/JournalView').then(m => ({ default: m.JournalView })));
const CanvasesView = lazy(() => import('./components/CanvasesView').then(m => ({ default: m.CanvasesView })));
const CanvasEditor = lazy(() => import('./components/CanvasEditor').then(m => ({ default: m.CanvasEditor })));
const BookmarksView = lazy(() => import('./components/BookmarksView').then(m => ({ default: m.BookmarksView })));

import { DesktopHome, DesktopSidebar, DesktopPreferences } from './components/Desktop';
import { Sidebar } from './components/Sidebar';
import { NotebooksView } from './components/NotebooksView';
import { NotebookNotesGrid, type GalleryPosition } from './components/NotebookNotesGrid';
import { RichNoteEditor } from './components/RichNoteEditor';
import { HomeView } from './components/HomeView';
import { UniversalLinkItem } from './components/UniversalLinkSelectorModal';

import { NotebookModal } from './components/NotebookModal';

import { TaskModal } from './components/TaskModal';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';






import { QuickSwitcher } from './components/QuickSwitcher';
import { MobileBottomNav } from './components/MobileBottomNav';
import { MobileDrawer } from './components/MobileDrawer';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';
import { useTheme } from './lib/themeContext';







import { UploadModal } from './components/UploadModal';
import { AudioRecorderModal } from './components/AudioRecorderModal';
import { AuthModal } from './components/AuthModal';
import { PasswordUnlockModal } from './components/PasswordUnlockModal';
import { AIContextProvider } from './context/AIContext';
import { AIAssistantButton } from './components/AIAssistantButton';
import { AIAssistantDrawer } from './components/AIAssistantDrawer';
import { isNoteUnlocked, unlockNoteSession, isNotebookUnlocked, unlockNotebookSession, verifyPassword } from './lib/security';
import { auth, AuthUser, isUxReviewMode } from './lib/auth';
import { db, storage } from './lib/insforge';
import { reminderService } from './lib/reminders';
import { r2Storage } from './lib/r2Client';
import { registerServiceWorker, syncPersonBirthdayReminders } from './lib/birthdays';
import { 
  AppNotebook,
  AppNote, 
  AppReminder,
  AppProject, 
  AppTask, 
  AppObject, 
  AppLink, 
  AppAttachment, 
  AppFolder,
  AppArea,
  AppHabit,
  AppHabitLog,
  HabitLogStatus,
  PARACategory,
  TaskCategory,
  ViewMode,
  ObjectTypeDefinition,
  DEFAULT_OBJECT_TYPES,
  AppCanvas,
  AppBookmark,
  AppBookmarkCollection
} from './lib/types';
import { newTaskNote } from './lib/taskNote';
import { 
  Loader2, 
  Menu, 
  ChevronRight, 
  Book, 
  CheckSquare, 
  Calendar as CalendarIcon, 
  FolderKanban, 
  HardDrive,
  Sun,
  Moon,
  Plus,
  UploadCloud,
  Upload,
  CheckCircle2,
  Inbox,
  X
} from 'lucide-react';

import { apiCache } from './lib/apiCache';
import { useNoteSync } from './lib/useNoteSync';
import { eligible } from './lib/noteStore';

const desktopQuery = window.matchMedia('(min-width: 1024px)');
const isWideScreen = () => desktopQuery.matches;
function subscribeDesktop(listener: () => void) {
  desktopQuery.addEventListener('change', listener);
  return () => desktopQuery.removeEventListener('change', listener);
}

export function App() {
  const [session, setSession] = useState<AuthUser | null>();
  useEffect(() => {
    // Explicit temporary access for UX review. Normal visits still use the
    // regular authentication flow; the query flag is intentionally opt-in.
    if (isUxReviewMode()) {
      const unsubscribe = auth.onAuthStateChanged(user => setSession(user));
      return unsubscribe;
    }

    for (const type of ['notes','notebooks','canvases','tasks','projects']) {
      localStorage.removeItem('sc_cache_' + type);
    }
    let previous: string | undefined;
    const unsubscribe = auth.onAuthStateChanged(user => {
      if (!user || previous !== user.id) {
        apiCache.clear();
        sessionStorage.removeItem('sc_unlocked_notes_session');
        sessionStorage.removeItem('sc_unlocked_notebooks_session');
      }
      previous = user?.id;
      setSession(user);
    });
    const changed = (event: StorageEvent) => {
      if (event.key === 'sc_current_user' && event.oldValue !== event.newValue) location.reload();
    };
    window.addEventListener('storage', changed);
    return () => { unsubscribe(); window.removeEventListener('storage', changed); };
  }, []);
  return <Workspace key={session?.id || 'guest'} currentUser={session ?? null} isAuthChecking={session === undefined} />;
}

function Workspace({currentUser, isAuthChecking}: {currentUser: AuthUser | null; isAuthChecking: boolean}) {
  const { theme, toggleTheme } = useTheme();
  const [currentView, setCurrentView] = useState<ViewMode>(() => {
    try {
      if (typeof window !== 'undefined') {
        const saved = localStorage.getItem('sc_current_view');
        if (saved) return saved as ViewMode;
      }
    } catch {}
    return 'home';
  });
  const viewHistory = useRef<ViewMode[]>([currentView]);
  const androidBackPending = useRef(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stack = viewHistory.current;
    if (stack[stack.length - 1] !== currentView) {
      stack.push(currentView);
      if (stack.length > 50) stack.shift();
    }
  }, [currentView]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem('sc_current_view', currentView);
      }
    } catch {}
  }, [currentView]);

  // Core Data
  const [notebooks, setNotebooks] = useState<AppNotebook[]>([]);
  const [allNotes, setNotes] = useState<AppNote[]>([]);
  // List views only need identifying metadata for locked entries.
  const notes = useMemo(() => allNotes.map(n => eligible(n, notebooks) ? n : {
    id: n.id, title: n.title, content: '', notebook_id: n.notebook_id,
    is_locked: n.is_locked, password_hash: n.password_hash, is_archived: n.is_archived,
    created_at: n.created_at, updated_at: n.updated_at
  } as AppNote), [allNotes, notebooks]);
  const [reminders, setReminders] = useState<AppReminder[]>([]);
  const [projects, setProjects] = useState<AppProject[]>([]);
  const [tasks, setTasks] = useState<AppTask[]>([]);
  const [storedObjects, setObjects] = useState<AppObject[]>([]);
  const objects = useMemo(() => storedObjects.filter(item => item.object_type !== '__personal_task_list__'), [storedObjects]);
  const personalTaskLists = useMemo(() => storedObjects.filter(item => item.object_type === '__personal_task_list__'), [storedObjects]);
  const [links, setLinks] = useState<AppLink[]>([]);
  const [attachments, setAttachments] = useState<AppAttachment[]>([]);
  const [folders, setFolders] = useState<AppFolder[]>([]);
  const [categories, setCategories] = useState<TaskCategory[]>([]);
  const [areas, setAreas] = useState<AppArea[]>([]);
  const [habits, setHabits] = useState<AppHabit[]>([]);
  const [habitLogs, setHabitLogs] = useState<AppHabitLog[]>([]);
  const [canvases, setCanvases] = useState<AppCanvas[]>([]);
  const [bookmarks, setBookmarks] = useState<AppBookmark[]>([]);
  const [bookmarkCollections, setBookmarkCollections] = useState<AppBookmarkCollection[]>([]);
  const [bookmarkQuickCreate, setBookmarkQuickCreate] = useState(false);
  const [bookmarkQuickCreateUrl, setBookmarkQuickCreateUrl] = useState('');

  // Selection & Editor States
  const [selectedNotebookId, setSelectedNotebookId] = useState<string | null>(null);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const [isEditingNote, setIsEditingNote] = useState<boolean>(false);
  const [sharedNoteId, setSharedNoteId] = useState<string | null>(null);
  const galleryPositions = useRef(new Map<string, GalleryPosition>());
  const [selectedCanvasId, setSelectedCanvasId] = useState<string | null>(null);
  const [isEditingCanvas, setIsEditingCanvas] = useState<boolean>(false);
  const [isQuickSwitcherOpen, setIsQuickSwitcherOpen] = useState(false);

  // Objects & Entities active filter & custom types
  const [activeObjectType, setActiveObjectType] = useState<string>('all');
  const [objectToOpenId, setObjectToOpenId] = useState<string | null>(null);
  const [isObjectPageOpen, setIsObjectPageOpen] = useState(false);
  const [customObjectTypes, setCustomObjectTypes] = useState<ObjectTypeDefinition[]>([]);

  // Notebook creation modal from sidebar
  const [isNotebookModalOpen, setIsNotebookModalOpen] = useState(false);
  const [editingNotebook, setEditingNotebook] = useState<AppNotebook | null>(null);

  // Global Task Modal state (for HomeView and quick creation)
  const [isGlobalTaskModalOpen, setIsGlobalTaskModalOpen] = useState(false);
  const [globalEditingTask, setGlobalEditingTask] = useState<AppTask | null>(null);
  const [createdTaskId, setCreatedTaskId] = useState<string | null>(null);

  useEffect(() => {
    if (currentView !== 'tasks' && currentView !== 'projects' && currentView !== 'para_projects') setCreatedTaskId(null);
  }, [currentView]);
  const [targetProjectId, setTargetProjectId] = useState<string | null>(null);
  const [projectBoardId, setProjectBoardId] = useState<string | null>(null);
  const boardProject = projects.find(project => project.id === projectBoardId);

  useEffect(() => {
    if (currentView !== 'projects' && currentView !== 'para_projects') setProjectBoardId(null);
  }, [currentView]);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadAcceptFilter, setUploadAcceptFilter] = useState<string>('*/*');
  const [uploadTitleOverride, setUploadTitleOverride] = useState<string | undefined>(undefined);
  const [isGlobalVoiceModalOpen, setIsGlobalVoiceModalOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const sync = useNoteSync(currentUser?.id || '', isEditingNote, allNotes, notebooks, setNotes, setNotebooks);

  // Global Unlock Modal for locked notes
  const [lockedBook, setLockedBook] = useState<AppNotebook | null>(null);
  const [requestedNote, setRequestedNote] = useState<AppNote | null>(null);
  const [unlockTargetNote, setUnlockTargetNote] = useState<AppNote | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    const renew = () => r2Storage.syncSession().catch(() => {});
    const timer = window.setInterval(renew, 600000);
    return () => window.clearInterval(timer);
  }, [currentUser?.id]);

  // Responsive Sidebar States (Segundo Cerebro collapse & mobile drawer)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('segundo_cerebro_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const desktop = React.useSyncExternalStore(subscribeDesktop, isWideScreen);
  const hideMobileNav = !desktop && (
    isEditingNote || isEditingCanvas || isGlobalTaskModalOpen ||
    ((currentView === 'objects' || currentView === 'para_resources') && isObjectPageOpen)
  );
  useMobileViewport(!desktop);
  const Navigation = desktop ? DesktopSidebar : Sidebar;
  const StartPage = desktop ? DesktopHome : HomeView;
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [mobileCalendarDate, setMobileCalendarDate] = useState<string | null>(null);
  const [mobileCreate, setMobileCreate] = useState<'note' | 'task' | 'options' | null>(null);
  const dismissMobileCapture = useRef<(() => void) | null>(null);

  // Global Drag & Drop state
  const [isGlobalDragging, setIsGlobalDragging] = useState(false);
  const [isGlobalUploading, setIsGlobalUploading] = useState(false);
  const [globalUploadToast, setGlobalUploadToast] = useState<string | null>(null);
  const [shareToast, setShareToast] = useState<{ title: string; url?: string } | null>(null);
  const lastHandledShareRef = useRef<{ key: string; time: number }>({ key: '', time: 0 });
  const globalDragCounterRef = useRef(0);

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      try {
        localStorage.setItem('segundo_cerebro_collapsed', String(next));
      } catch {}
      return next;
    });
  };

  // Load initial data from InsForge in progressive stages for instant startup
  const loadData = async () => {
    try {
      // Si no hay datos en cach� a�n, mostrar estado de carga suave
      if (notes.length === 0 && canvases.length === 0 && notebooks.length === 0) {
        setLoading(true);
      }

      // Sincronizar cookie de sesi�n de medios R2 en segundo plano (sin bloquear las consultas a la DB)
      r2Storage.syncSession().catch(() => {});

      await sync.refresh();
      if (!currentUser || currentUser.id !== auth.accountId) return;
      if (navigator.onLine) db.getCanvases().then(setCanvases).catch(() => {});
      // Desactivar el cargador inmediatamente
      setLoading(false);

      // Phase 2: Transmitir los dem�s m�dulos de manera concurrente e independiente
      // para que ninguno bloquee a los dem�s
      if (!navigator.onLine) return;
      db.getProjects().then(setProjects).catch(() => {});
      db.getTasks().then(setTasks).catch(() => {});
      db.getObjects().then(setObjects).catch(() => {});
      db.getReminders().then(setReminders).catch(() => {});
      db.getAttachments().then(setAttachments).catch(() => {});
      db.getFileFolders().then(setFolders).catch(() => {});
      db.getTaskCategories().then(setCategories).catch(() => {});
      db.getCustomObjectTypes().then(setCustomObjectTypes).catch(() => {});
      db.getAreas().then(setAreas).catch(() => {});
      db.getHabits().then(setHabits).catch(() => {});
      db.getHabitLogs().then(setHabitLogs).catch(() => {});
      db.getBookmarks().then(setBookmarks).catch(() => {});
      db.getBookmarkCollections().then(setBookmarkCollections).catch(() => {});
      db.getLinks().then(setLinks).catch(() => {});

    } catch (err) {
      console.error('Error cargando datos de InsForge:', err);
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isAuthChecking) {
      if (currentUser) {
        loadData();
        registerServiceWorker().catch(() => {});
      } else {
        // Usuario desconectado: limpiar datos y no cargar nada
        setLoading(false);
        setNotebooks([]);
        setNotes([]);
        setReminders([]);
        setProjects([]);
        setTasks([]);
        setObjects([]);
        setLinks([]);
        setAttachments([]);
        setFolders([]);
        setHabits([]);
        setHabitLogs([]);
      }
    }
  }, [currentUser?.id, isAuthChecking]);

  // Keep the objects database in sync when another device creates or edits an entity.
  // The app is intentionally refreshed on focus and at a low frequency only while
  // the list is visible, so an open object editor is never overwritten mid-edit.
  useEffect(() => {
    if (!currentUser || isObjectPageOpen) return;

    let refreshInFlight = false;
    const refreshObjects = async () => {
      if (refreshInFlight || document.visibilityState === 'hidden') return;
      refreshInFlight = true;
      try {
        const freshObjects = await db.getObjects();
        setObjects(freshObjects);
      } catch (error) {
        console.warn('No se pudieron sincronizar los objetos en segundo plano:', error);
      } finally {
        refreshInFlight = false;
      }
    };

    const handleResume = () => {
      if (document.visibilityState === 'visible') void refreshObjects();
    };

    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);
    const interval = window.setInterval(refreshObjects, 30000);

    return () => {
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
      window.clearInterval(interval);
    };
  }, [currentUser?.id, isObjectPageOpen]);

  // Global Drag & Drop listener across the entire app
  useEffect(() => {
    const handleDragEnter = (e: DragEvent) => {
      e.preventDefault();
      if (currentView === 'files') return;
      if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
        globalDragCounterRef.current++;
        setIsGlobalDragging(true);
      }
    };

    const handleDragOver = (e: DragEvent) => {
      e.preventDefault();
      if (currentView === 'files') return;
      if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
        e.dataTransfer.dropEffect = 'copy';
        if (!isGlobalDragging) setIsGlobalDragging(true);
      }
    };

    const handleDragLeave = (e: DragEvent) => {
      e.preventDefault();
      if (currentView === 'files') return;
      if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
        globalDragCounterRef.current--;
        if (globalDragCounterRef.current <= 0) {
          globalDragCounterRef.current = 0;
          setIsGlobalDragging(false);
        }
      }
    };

    const handleDrop = async (e: DragEvent) => {
      e.preventDefault();
      globalDragCounterRef.current = 0;
      setIsGlobalDragging(false);

      if (currentView === 'files') return;

      const files = e.dataTransfer?.files;
      if (!files || files.length === 0) return;

      try {
        setIsGlobalUploading(true);
        const entityId = (isEditingNote && selectedNoteId) ? selectedNoteId : '00000000-0000-0000-0000-000000000000';
        const entityType = (isEditingNote && selectedNoteId) ? 'note' : 'files_manager';
        const targetPrefix = entityType === 'note' ? 'notes' : 'library';

        const fileList = Array.from(files);
        const results = await Promise.all(
          fileList.map(async (file) => {
            try {
              const res = await r2Storage.uploadFile(file, targetPrefix);
              const created = await db.recordAttachment({
                entity_id: entityId,
                entity_type: entityType,
                file_name: res.name,
                display_name: file.name,
                file_url: res.url,
                file_path: res.r2Key,
                r2_key: res.provider === 'r2' ? res.r2Key : undefined,
                bucket_name: res.provider === 'r2' ? 'cloudflare-r2' : 'app-storage',
                storage_provider: res.provider,
                file_size: res.size,
                mime_type: res.mime,
                migration_status: res.provider === 'r2' ? 'migrated' : 'pending'
              });

              if (created) {
                handleAttachmentCreated(created);
                return created;
              }
              return null;
            } catch (err) {
              console.error('Error subiendo archivo global:', file.name, err);
              return null;
            }
          })
        );
        const uploadedCount = results.filter(Boolean).length;

        setGlobalUploadToast(`�${uploadedCount} archivo(s) subido(s) a Cloudflare R2 con �xito!`);
        setTimeout(() => setGlobalUploadToast(null), 4000);
      } catch (err: any) {
        setGlobalUploadToast(`Error al subir: ${err.message}`);
        setTimeout(() => setGlobalUploadToast(null), 5000);
      } finally {
        setIsGlobalUploading(false);
      }
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', handleDrop);
    };
  }, [currentView, isEditingNote, selectedNoteId]);

  // Reminders scheduler listener
  useEffect(() => {
    if (reminders.length > 0) {
      reminderService.startListening(reminders, (r) => {
        // Notification triggered
        console.log('Recordatorio activado:', r.title);
      });
    }
    return () => {
      reminderService.stopListening();
    };
  }, [reminders]);

  // Native Android configuration (Capacitor)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    try {
      StatusBar.setStyle({ style: Style.Dark });
      StatusBar.setBackgroundColor({ color: '#090d16' });
    } catch {}

    const backListener = CapacitorApp.addListener('backButton', async () => {
      if (androidBackPending.current) return;
      androidBackPending.current = true;
      try {
        if (mobileCreate) {
          if (dismissMobileCapture.current) dismissMobileCapture.current();
          else setMobileCreate(null);
        } else if (isMobileMenuOpen) {
          setIsMobileMenuOpen(false);
        } else if (isNotebookModalOpen) {
          setIsNotebookModalOpen(false);
        } else if (isGlobalTaskModalOpen) {
          setIsGlobalTaskModalOpen(false);
        } else if (isQuickSwitcherOpen) {
          setIsQuickSwitcherOpen(false);
        } else if (isUploadModalOpen) {
          setIsUploadModalOpen(false);
        } else if (isGlobalVoiceModalOpen) {
          setIsGlobalVoiceModalOpen(false);
        } else if (isAuthModalOpen) {
          setIsAuthModalOpen(false);
        } else if (!window.dispatchEvent(new Event('konnect:android-back', { cancelable: true }))) {
          return;
        } else if (isEditingNote) {
          if (editorGuard.current && !await editorGuard.current()) return;
          const close = () => {
            setSelectedNoteId(null);
            setIsEditingNote(false);
          };
          if (sharedNoteId === selectedNoteId) transitionView(close);
          else close();
        } else if (isEditingCanvas) {
          setSelectedCanvasId(null);
          setIsEditingCanvas(false);
          setCurrentView('canvases');
        } else if (currentView === 'notebooks' && selectedNotebookId) {
          setSelectedNotebookId(null);
        } else if ((currentView === 'projects' || currentView === 'para_projects') && projectBoardId) {
          setProjectBoardId(null);
        } else {
          const stack = viewHistory.current;
          if (stack.length > 1) {
            stack.pop();
            setCurrentView(stack[stack.length - 1]);
          }
        }
      } finally {
        androidBackPending.current = false;
      }
    });

    return () => {
      backListener.then(l => l.remove());
    };
  }, [
    mobileCreate,
    isMobileMenuOpen,
    selectedNoteId,
    selectedCanvasId,
    isNotebookModalOpen,
    isGlobalTaskModalOpen,
    isQuickSwitcherOpen,
    isUploadModalOpen,
    currentView,
    sharedNoteId,
    isEditingNote,
    isEditingCanvas,
    selectedNotebookId,
    projectBoardId,
    isGlobalVoiceModalOpen,
    isAuthModalOpen
  ]);

  // Handle shared content from Android Native Share / Web Share Target
  const handleIncomingShare = async (shared: { text?: string; title?: string; url?: string }) => {
    const rawText = (shared.text || shared.url || '').trim();
    if (!rawText) return;

    // Extract HTTP/HTTPS URL
    const urlMatch = rawText.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
    let foundUrl = shared.url || (urlMatch ? urlMatch[0] : null);
    if (foundUrl) {
      // Strip trailing punctuation often appended by social apps
      foundUrl = foundUrl.replace(/[.,;:!?)]+$/, '');
    }

    const surroundingText = foundUrl ? rawText.replace(foundUrl, '').trim() : '';

    let title = (shared.title || '').trim();
    if (!title || title === rawText || title === foundUrl) {
      if (foundUrl) {
        try {
          const u = new URL(foundUrl);
          const domain = u.hostname.replace(/^www\./, '');
          if (domain.includes('instagram.com')) {
            title = surroundingText ? `Instagram: ${surroundingText.slice(0, 45)}` : 'Publicaci�n de Instagram';
          } else if (domain.includes('youtube.com') || domain.includes('youtu.be')) {
            title = surroundingText ? `YouTube: ${surroundingText.slice(0, 45)}` : 'Video de YouTube';
          } else if (domain.includes('tiktok.com')) {
            title = surroundingText ? `TikTok: ${surroundingText.slice(0, 45)}` : 'Video de TikTok';
          } else if (domain.includes('twitter.com') || domain.includes('x.com')) {
            title = surroundingText ? `X (Twitter): ${surroundingText.slice(0, 45)}` : 'Publicaci�n de X';
          } else if (domain.includes('facebook.com')) {
            title = surroundingText ? `Facebook: ${surroundingText.slice(0, 45)}` : 'Publicaci�n de Facebook';
          } else if (domain.includes('reddit.com')) {
            title = surroundingText ? `Reddit: ${surroundingText.slice(0, 45)}` : 'Publicaci�n de Reddit';
          } else if (domain.includes('linkedin.com')) {
            title = surroundingText ? `LinkedIn: ${surroundingText.slice(0, 45)}` : 'Publicaci�n de LinkedIn';
          } else {
            title = surroundingText ? `${domain}: ${surroundingText.slice(0, 40)}` : domain;
          }
        } catch {
          title = surroundingText ? surroundingText.slice(0, 45) : 'Enlace compartido';
        }
      } else {
        title = rawText.slice(0, 45);
      }
    }

    const targetNotebookId =
      selectedNotebookId ||
      notebooks.find(n => n.is_default)?.id ||
      notebooks[0]?.id ||
      null;

    let contentHtml = '';
    if (foundUrl) {
      contentHtml = `<p><a href="${foundUrl}" target="_blank" rel="noopener noreferrer"><strong>${title}</strong></a></p><p><a href="${foundUrl}">${foundUrl}</a></p>`;
      if (surroundingText) {
        contentHtml += `<blockquote style="border-left: 3px solid #3b82f6; padding-left: 8px; color: #9ca3af; margin: 8px 0;">${surroundingText.replace(/\n/g, '<br/>')}</blockquote>`;
      }
    } else {
      contentHtml = `<p>${rawText.replace(/\n/g, '<br/>')}</p>`;
    }

    try {
      const created = await sync.create({
        title: title || 'Enlace compartido',
        content: contentHtml,
        plain_text: rawText,
        notebook_id: targetNotebookId,
        note_type: 'text',
        category: 'Inbox',
        para_category: 'inbox',
        tags: ['inbox', 'compartido', 'redes-sociales']
      });

      // Also create a bookmark if it's a valid URL
      if (foundUrl) {
        try {
          const b = await db.createBookmark({
            title,
            url: foundUrl,
            description: surroundingText || (rawText !== foundUrl ? rawText : undefined),
            tags: ['inbox', 'compartido', 'redes-sociales']
          });
          if (b) setBookmarks(prev => [b, ...prev]);
        } catch (bErr) {
          console.error('Error guardando bookmark:', bErr);
        }
      }

      if (created) {
        setNotes(prev => [created, ...prev]);
        if (!editorGuard.current) { setCurrentView('para_inbox'); setSelectedNoteId(null); }
        setShareToast({ title: title || 'Enlace compartido', url: foundUrl || undefined });
        setTimeout(() => setShareToast(null), 5000);
      }
    } catch (err: any) {
      console.error('Error guardando elemento compartido en Inbox:', err);
    }
  };

  // Listener for Android Native Share & Web Share Target
  useEffect(() => {
    const processShare = (data: { text?: string; title?: string; url?: string }) => {
      const key = `${data.title || ''}::${data.text || ''}::${data.url || ''}`.trim();
      const now = Date.now();
      // Ignore identical triggers within 5 seconds to prevent multi-call Android delay duplicates
      if (!key || (key === lastHandledShareRef.current.key && now - lastHandledShareRef.current.time < 5000)) {
        return;
      }
      lastHandledShareRef.current = { key, time: now };
      handleIncomingShare(data);
    };

    // Register global function for direct invocation from MainActivity
    (window as any).__handleIncomingShare = processShare;

    // 1. Check if window has pending share from Android MainActivity
    if ((window as any).__PENDING_SHARED_CONTENT__) {
      processShare((window as any).__PENDING_SHARED_CONTENT__);
      (window as any).__PENDING_SHARED_CONTENT__ = null;
    }

    // 2. Listen to custom event emitted by Android MainActivity
    const onAndroidShare = (e: any) => {
      if (e.detail) {
        processShare(e.detail);
      }
    };
    window.addEventListener('appShareReceived', onAndroidShare);

    // 3. Web Share Target (PWA query parameters: ?title=...&text=...&url=...)
    try {
      const params = new URLSearchParams(window.location.search);
      const sharedUrl = params.get('url');
      const sharedText = params.get('text');
      const sharedTitle = params.get('title');
      if (sharedUrl || sharedText || sharedTitle) {
        processShare({
          title: sharedTitle || undefined,
          text: sharedText || undefined,
          url: sharedUrl || undefined
        });
        const newUrl = window.location.pathname;
        window.history.replaceState({}, '', newUrl);
      }
    } catch {}

    return () => {
      window.removeEventListener('appShareReceived', onAndroidShare);
      if ((window as any).__handleIncomingShare === processShare) {
        delete (window as any).__handleIncomingShare;
      }
    };
  }, [notebooks]);

  // Global Ctrl+K / Cmd+K listener & 'N' shortcut for new note
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsQuickSwitcherOpen(prev => !prev);
        return;
      }

      // Check if user pressed 'N' when not typing in an input/textarea/contenteditable
      if (
        (e.key === 'n' || e.key === 'N') &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        const target = e.target as HTMLElement | null;
        const isInput = target && (
          target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable ||
          target.closest('.ProseMirror')
        );
        if (!isInput && !isEditingNote && !isQuickSwitcherOpen) {
          e.preventDefault();
          handleNewNote({ note_type: 'text', title: 'Nueva Nota' });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEditingNote, isQuickSwitcherOpen]);

  // All entities for autocomplete & linking
  const allEntities = [
    ...notes.map(n => ({ id: n.id, title: n.title, type: 'note' })),
    ...projects.map(p => ({ id: p.id, title: p.title, type: 'project' })),
    ...tasks.map(t => ({ id: t.id, title: t.title, type: 'task' })),
    ...objects.map(o => ({ id: o.id, title: o.title, type: 'object' }))
  ];

  // ==========================================
  // NOTEBOOK ACTIONS
  // ==========================================
  const handleCreateNotebook = async (data: Partial<AppNotebook>) => {
    try {
      const created = await db.createNotebook(data);
      if (created) {
        setNotebooks(prev => [created, ...prev]);
      }
    } catch (err: any) {
      alert('Error creando cuaderno: ' + err.message);
    }
  };

  const handleUpdateNotebook = async (id: string, updates: Partial<AppNotebook>) => {
    try {
      if (updates.is_locked && sync.pending.some(d => d.note.notebook_id === id))
        throw new Error('Sincroniza el cuaderno antes de protegerlo');
      const updated = await db.updateNotebook(id, updates);
      if (updated) {
        setNotebooks(prev => prev.map(nb => nb.id === id ? updated : nb));
        await sync.cacheBooks(notebooks.map(nb => nb.id === id ? updated : nb));
      }
    } catch (err: any) {
      alert('Error actualizando cuaderno: ' + err.message);
    }
  };

  const handleDeleteNotebook = async (id: string) => {
    if (!window.confirm('�Eliminar este cuaderno? Las notas dentro de �l no se borrar�n pero quedar�n sin cuaderno.')) return;
    try {
      await db.deleteNotebook(id);
      setNotebooks(prev => prev.filter(nb => nb.id !== id));
      if (selectedNotebookId === id) {
        setSelectedNotebookId(null);
      }
    } catch (err: any) {
      alert('Error eliminando cuaderno: ' + err.message);
    }
  };

  const handleSelectNotebook = async (notebook: AppNotebook) => {
    if (editorGuard.current && !await editorGuard.current()) return;
    setSelectedNotebookId(notebook.id);
    setIsEditingNote(false);
  };

  // ==========================================
  // NOTES ACTIONS (Zoho Notebook style)
  // ==========================================
  const handleNewNote = async (initialData?: Partial<AppNote>) => {
    if (editorGuard.current && !await editorGuard.current()) return;
    try {
      // Determine default notebook
      const targetNotebookId = selectedNotebookId || 
        (notebooks.find(n => n.is_default)?.id) || 
        (notebooks[0]?.id) || 
        null;

      const created = await sync.create({
        title: initialData?.title || 'Nueva Nota',
        content: initialData?.content || '',
        plain_text: initialData?.plain_text || '',
        notebook_id: initialData?.notebook_id || targetNotebookId,
        note_type: initialData?.note_type || 'text',
        category: initialData?.category || 'General',
        tags: initialData?.tags || [],
        is_pinned: initialData?.is_pinned || false,
        is_favorite: initialData?.is_favorite || false,
        audio_url: initialData?.audio_url || null,
        audio_duration: initialData?.audio_duration || null,
        audio_transcription: initialData?.audio_transcription || null,
        thumbnail_url: initialData?.thumbnail_url || null,
        para_category: initialData?.para_category || 'inbox',
        properties: initialData?.properties
      });

      if (created) {
        setNotes(prev => [created, ...prev]);
        setSelectedNoteId(created.id);
        setIsEditingNote(true);
      }
    } catch (err: any) {
      alert('Error creando nota: ' + err.message);
    }
  };

  const leftGuard = useRef<(() => Promise<boolean>) | null>(null);
  const rightGuard = useRef<(() => Promise<boolean>) | null>(null);
  const editorGuard = useMemo(() => ({
    get current() {
      if (!leftGuard.current && !rightGuard.current) return null;
      return async () => {
        const results = await Promise.all([leftGuard.current?.(),rightGuard.current?.()]);
        return !results.includes(false);
      };
    }
  }), []);
  const [secondId,setSecondId] = useState<string>();
  const [focusedId,setFocusedId] = useState<string>();
  const [zen,setZen] = useState(false);
  const [ratio,setRatio] = useState(50);
  useEffect(()=>{
    if (!isEditingNote) {setSecondId(undefined);setZen(false)}
    setFocusedId(selectedNoteId || undefined);
  },[isEditingNote,selectedNoteId]);
  useEffect(()=>{
    if (!zen) return;
    const escape = (e:KeyboardEvent) => {
      if (e.key==='Escape' && !e.defaultPrevented) setZen(false);
    };
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[zen]);
  useEffect(()=>{
    if (currentView!=='projects' && currentView!=='para_projects') setTargetProjectId(null);
  },[currentView]);
  const handleOpenNote = async (note: AppNote, tile?: HTMLElement) => {
    if (editorGuard.current && !await editorGuard.current()) return;
    const book = notebooks.find(b => b.id === note.notebook_id);
    if (book?.is_locked && !isNotebookUnlocked(book.id)) {
      setLockedBook(book);
      setRequestedNote(note);
      return;
    }
    // Si la nota est� protegida con contrase�a y no ha sido desbloqueada en esta sesi�n, pedir clave
    if (note.notebook_id && !book) {
      alert('No se pudo comprobar el cuaderno de esta nota.');
      return;
    }
    if (note.is_locked && !isNoteUnlocked(note.id)) {
      setUnlockTargetNote(note);
      return;
    }
    if (secondId === note.id) {setFocusedId(note.id);return}
    const shared = !isEditingNote && !secondId && tile?.isConnected && !note.is_locked;
    const open = () => {
      setSharedNoteId(shared ? note.id : null);
      setFocusedId(note.id);
      setSelectedNoteId(note.id);
      setIsEditingNote(true);
    };
    if (tile?.isConnected) transitionView(open, shared ? tile : undefined);
    else open();
  };

  const handleCloseEditor = () => {
    if (secondId) {
      setSelectedNoteId(secondId);
      setSecondId(undefined);
    } else if (sharedNoteId === selectedNoteId && sharedNoteId) {
      transitionView(() => setIsEditingNote(false));
    } else setIsEditingNote(false);
  };

  const navigateWorkspace = async (view: ViewMode) => {
    if (editorGuard.current && !await editorGuard.current()) return;
    const update = () => {
      setSharedNoteId(null);
      setIsEditingNote(false);
      setIsEditingCanvas(false);
      if (view === 'notebooks') setSelectedNotebookId(null);
      setCurrentView(view);
    };
    if (view !== currentView || isEditingNote || isEditingCanvas) transitionView(update);
    else update();
  };

  const handleSaveNote = async (noteId: string, updates: Partial<AppNote>) => {
    try {
      await sync.save(noteId, updates);
      // If reminder was updated, reload reminders
      if (updates.reminder_at !== undefined) {
        const freshReminders = await db.getReminders();
        setReminders(freshReminders);
      }
    } catch (err: any) {
      console.error('Error guardando nota en backend:', err);
      // Propagate error so editor knows saving failed and can allow retry without losing text
      throw err;
    }
  };

  const handleDuplicateNote = async (noteId: string) => {
    try {
      const duplicated = await db.duplicateNote(noteId);
      if (duplicated) {
        setNotes(prev => [duplicated, ...prev]);
        setSelectedNoteId(duplicated.id);
        setIsEditingNote(true);
      }
    } catch (err: any) {
      alert('Error duplicando nota: ' + err.message);
    }
  };

  const handleDeleteNote = async (noteId: string, skipConfirm = false) => {
    if (!skipConfirm && !window.confirm('�Seguro que deseas eliminar esta nota permanentemente?')) return;
    try {
      if (sync.pending.some(d => d.note.id === noteId)) throw new Error('Sincroniza antes de eliminar');
      await db.deleteNote(noteId);
      await sync.forget(noteId).catch(() => {});
      setNotes(prev => prev.filter(n => n.id !== noteId));
      if (selectedNoteId === noteId) {
        setSelectedNoteId(secondId || null);
        setIsEditingNote(!!secondId);
      }
      if (selectedNoteId === noteId || secondId === noteId) setSecondId(undefined);
    } catch (err: any) {
      alert('Error eliminando nota: ' + err.message);
      throw err;
    }
  };

  const handleConvertNoteToObject = async (note: AppNote) => {
    const created = await db.createObject({
      title: note.title || 'Nuevo objeto',
      object_type: 'resource',
      description: note.summary || note.plain_text?.slice(0, 240) || '',
      content: note.content,
      area_id: note.area_id || null,
      project_id: note.project_id || null,
      tags: note.tags || [],
      properties: { source_note_id: note.id, source_note_type: note.note_type || 'text' }
    });
    if (!created) throw new Error('No se pudo convertir la nota en objeto.');
    setObjects(previous => [created, ...previous]);
    const archived = await db.updateNote(note.id, {
      is_archived: true,
      properties: { ...(note.properties || {}), converted_object_id: created.id }
    });
    if (archived) setNotes(previous => previous.map(item => item.id === note.id ? archived : item));
    setIsEditingNote(false);
    setActiveObjectType(created.object_type);
    setObjectToOpenId(created.id);
    setCurrentView('objects');
  };

  const handleMoveNote = async (noteId: string, targetNotebookId: string) => {
    try {
      await sync.save(noteId, { notebook_id: targetNotebookId });
    } catch (err: any) {
      alert('Error moviendo nota de cuaderno: ' + err.message);
    }
  };

  const handleToggleFavorite = async (note: AppNote) => {
    const nextFav = !note.is_favorite;
    setNotes(prev => prev.map(n => n.id === note.id ? { ...n, is_favorite: nextFav } : n));
    try {
      await sync.save(note.id, { is_favorite: nextFav });
    } catch (err: any) {
      console.error('Error actualizando favorito:', err);
      setNotes(prev => prev.map(n => n.id === note.id ? { ...n, is_favorite: !nextFav } : n));
    }
  };

  const handleTogglePin = async (note: AppNote) => {
    const nextPin = !note.is_pinned;
    setNotes(prev => prev.map(n => n.id === note.id ? { ...n, is_pinned: nextPin } : n));
    try {
      await sync.save(note.id, { is_pinned: nextPin });
    } catch (err: any) {
      console.error('Error actualizando pin:', err);
      setNotes(prev => prev.map(n => n.id === note.id ? { ...n, is_pinned: !nextPin } : n));
    }
  };

  // ==========================================
  // REMINDERS ACTIONS
  // ==========================================
  const handleToggleReminderStatus = async (reminderId: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'completed' ? 'pending' : 'completed';
    setReminders(prev => prev.map(r => r.id === reminderId ? { ...r, status: nextStatus as any } : r));
    try {
      await db.updateReminder(reminderId, { status: nextStatus as any });
    } catch (err: any) {
      console.error('Error actualizando recordatorio:', err);
      setReminders(prev => prev.map(r => r.id === reminderId ? { ...r, status: currentStatus as any } : r));
    }
  };

  const handleDeleteReminder = async (reminderId: string) => {
    try {
      await db.deleteReminder(reminderId);
      setReminders(prev => prev.filter(r => r.id !== reminderId));
    } catch (err: any) {
      alert('Error eliminando recordatorio: ' + err.message);
    }
  };

  // ==========================================
  // TASKS ACTIONS
  // ==========================================
  const handleCreateTask = async (task: Partial<AppTask>): Promise<AppTask | null> => {
    const created = await db.createTask(task);
    if (created) {
      setTasks(prev => [created, ...prev]);
    }
    return created;
  };

  const handleCreateTaskFromNote = async (title: string, noteId: string) => {
    const created = await db.createTask({
      title,
      note_id: noteId,
      status: 'todo',
      priority: 'medium'
    });
    if (created) {
      setTasks(prev => [created, ...prev]);
    }
  };

  const handleUpdateTask = async (id: string, updates: Partial<AppTask>) => {
    const previousTasks = tasks;
    setTasks(prev => prev.map(t => t.id === id ? { ...t, ...updates, updated_at: new Date().toISOString() } : t));

    try {
      const updated = await db.updateTask(id, updates);
      if (updated) {
        setTasks(prev => prev.map(t => t.id === id ? updated : t));
      }
    } catch (err: any) {
      console.error('Error actualizando tarea en InsForge, revirtiendo estado:', err);
      setTasks(previousTasks);
      alert('Error al actualizar la tarea: ' + (err.message || 'Error desconocido'));
    }
  };

  const handleDeleteTask = async (id: string) => {
    const previousTasks = tasks;
    setTasks(prev => prev.filter(t => t.id !== id));
    try {
      await db.deleteTask(id);
    } catch (err: any) {
      console.error('Error eliminando tarea:', err);
      setTasks(previousTasks);
      alert('Error al eliminar la tarea: ' + err.message);
    }
  };

  // ==========================================
  // PROJECTS ACTIONS
  // ==========================================
  const handleCreateProject = async (project: Partial<AppProject>) => {
    const created = await db.createProject(project);
    if (created) setProjects(prev => [created, ...prev]);
  };

  const handleUpdateProject = async (id: string, updates: Partial<AppProject>) => {
    const previousProjects = projects;
    setProjects(prev => prev.map(p => p.id === id ? { ...p, ...updates, updated_at: new Date().toISOString() } : p));
    try {
      const updated = await db.updateProject(id, updates);
      if (updated) setProjects(prev => prev.map(p => p.id === id ? updated : p));
    } catch (err: any) {
      console.error('Error actualizando proyecto en InsForge, revirtiendo estado:', err);
      setProjects(previousProjects);
      alert('Error al actualizar proyecto: ' + (err.message || 'Error desconocido'));
    }
  };

  const handleDeleteProject = async (id: string) => {
    const previousProjects = projects;
    setProjects(prev => prev.filter(p => p.id !== id));
    try {
      await db.deleteProject(id);
    } catch (err: any) {
      console.error('Error eliminando proyecto:', err);
      setProjects(previousProjects);
      alert('Error al eliminar proyecto: ' + err.message);
    }
  };

  // ==========================================
  // OBJECTS ACTIONS
  // ==========================================
  const handleCreateObject = async (obj: Partial<AppObject>) => {
    // If the object already has an id (it was already created by the child component), just add to state
    if (obj.id) {
      setObjects(prev => {
        const exists = prev.some(o => o.id === obj.id);
        return exists ? prev : [obj as AppObject, ...prev];
      });
      if (obj.object_type === 'person') {
        syncPersonBirthdayReminders(obj as AppObject, reminders).then(newRems => {
          if (newRems.length > 0) setReminders(prev => [...prev, ...newRems]);
        }).catch(console.warn);
      }
      return;
    }

    const created = await db.createObject(obj);
    if (created) {
      setObjects(prev => [created, ...prev]);
      if (created.object_type === 'person') {
        syncPersonBirthdayReminders(created, reminders).then(newRems => {
          if (newRems.length > 0) setReminders(prev => [...prev, ...newRems]);
        }).catch(console.warn);
      }
    }
  };

  const createPersonalTaskList = async (title: string) => {
    const list = await db.createObject({ title, object_type: '__personal_task_list__' });
    if (list) setObjects(previous => [list, ...previous]);
    return list;
  };

  const savePageBookmark = async (bookmark: Partial<AppBookmark> & { url: string }): Promise<'saved' | 'existing'> => {
    if (bookmarks.some(item => item.url === bookmark.url)) return 'existing';
    const saved = await db.createBookmark(bookmark);
    if (!saved) throw new Error('No se pudo confirmar el marcador.');
    setBookmarks(previous => [saved, ...previous]);
    return 'saved';
  };

  const handleUpdateObject = async (id: string, updates: Partial<AppObject>) => {
    const updated = await db.updateObject(id, updates);
    if (!updated) throw new Error('No se pudo guardar el objeto.');
    if (updated) {
      setObjects(prev => prev.map(o => o.id === id ? updated : o));
      if (updated.object_type === 'person') {
        syncPersonBirthdayReminders(updated, reminders).then(newRems => {
          if (newRems.length > 0) setReminders(prev => [...prev, ...newRems]);
        }).catch(console.warn);
      }
    }
  };

  const handleDeleteObject = async (id: string) => {
    await db.deleteObject(id);
    setObjects(prev => prev.filter(o => o.id !== id));
  };

  const handleAttachmentCreated = (attachment: AppAttachment) => {
    setAttachments(prev => [attachment, ...prev]);
  };

  const handleAttachmentUpdated = (updated: AppAttachment) => {
    setAttachments(prev => prev.map(a => a.id === updated.id ? updated : a));
  };

  const handleAttachmentDeleted = async (id: string, path: string) => {
    await storage.deleteFile(path);
    await db.deleteAttachment(id);
    setAttachments(prev => prev.filter(a => a.id !== id));
  };

  const handleFoldersChanged = async () => {
    const flds = await db.getFileFolders();
    setFolders(flds);
  };

  // ==========================================
  // HABITS ACTIONS & LOGS
  // ==========================================
  const handleCreateHabit = async (habitData: Partial<AppHabit>): Promise<AppHabit | null> => {
    try {
      const created = await db.createHabit(habitData);
      if (created) {
        setHabits(prev => [...prev, created]);
      }
      return created;
    } catch (err: any) {
      alert('Error creando h�bito: ' + err.message);
      return null;
    }
  };

  const handleUpdateHabit = async (id: string, updates: Partial<AppHabit>) => {
    try {
      const updated = await db.updateHabit(id, updates);
      if (updated) {
        setHabits(prev => prev.map(h => h.id === id ? updated : h));
      }
    } catch (err: any) {
      alert('Error actualizando h�bito: ' + err.message);
    }
  };

  const handleDeleteHabit = async (id: string) => {
    try {
      await db.deleteHabit(id);
      setHabits(prev => prev.filter(h => h.id !== id));
      setHabitLogs(prev => prev.filter(l => l.habit_id !== id));
    } catch (err: any) {
      alert('Error eliminando h�bito: ' + err.message);
    }
  };

  const handleToggleHabitLog = async (habitId: string, date: string, desiredStatus?: HabitLogStatus) => {
    try {
      const res = await db.toggleHabitLog(habitId, date, desiredStatus);
      if (res.status === 'none') {
        // Log removed
        setHabitLogs(prev => prev.filter(l => !(l.habit_id === habitId && l.date === date)));
      } else if (res.log) {
        // Log added or updated
        setHabitLogs(prev => {
          const exists = prev.some(l => l.habit_id === habitId && l.date === date);
          if (exists) {
            return prev.map(l => (l.habit_id === habitId && l.date === date ? res.log! : l));
          } else {
            return [res.log!, ...prev];
          }
        });
      }
    } catch (err: any) {
      console.error('Error alternando cumplimiento de h�bito:', err);
    }
  };

  // ==========================================
  // PARA SYSTEM ACTIONS (Tiago Forte)
  // ==========================================
  const handleCreateArea = async (areaData: Partial<AppArea>) => {
    try {
      const created = await db.createArea(areaData);
      if (created) setAreas(prev => [created, ...prev]);
    } catch (err: any) {
      alert('Error creando �rea: ' + err.message);
    }
  };

  const handleUpdateArea = async (id: string, updates: Partial<AppArea>) => {
    try {
      const updated = await db.updateArea(id, updates);
      if (updated) setAreas(prev => prev.map(a => a.id === id ? updated : a));
    } catch (err: any) {
      alert('Error actualizando �rea: ' + err.message);
    }
  };

  const handleDeleteArea = async (id: string) => {
    try {
      await db.deleteArea(id);
      setAreas(prev => prev.filter(a => a.id !== id));
    } catch (err: any) {
      alert('Error eliminando �rea: ' + err.message);
    }
  };

  const handleAssignEntityToArea = async (item: UniversalLinkItem, areaId: string) => {
    const updates = { area_id: areaId };
    if (item.type === 'note') {
      const updated = await db.updateNote(item.id, updates);
      if (updated) setNotes(prev => prev.map(n => n.id === item.id ? updated : n));
    } else if (item.type === 'task') {
      const updated = await db.updateTask(item.id, updates);
      if (updated) setTasks(prev => prev.map(t => t.id === item.id ? updated : t));
    } else if (item.type === 'object') {
      const updated = await db.updateObject(item.id, updates);
      if (updated) setObjects(prev => prev.map(o => o.id === item.id ? updated : o));
    } else if (item.type === 'project') {
      const updated = await db.updateProject(item.id, updates);
      if (updated) setProjects(prev => prev.map(p => p.id === item.id ? updated : p));
    }
  };

  const handleQuickCapture = async (
    type: 'note' | 'task' | 'project' | 'person' | 'resource', 
    data: { title: string; content?: string; scheduledDate?: string },
    propagateFailure = false
  ) => {
    try {
      const rawContent = (data.content || '').trim();
      const rawTitle = (data.title || '').trim();
      const fullText = `${rawTitle} ${rawContent}`.trim();
      if (!fullText) return;

      if (type === 'note') {
        // Detect URL in title or content
        const urlMatch = fullText.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
        let foundUrl = urlMatch ? urlMatch[0].replace(/[.,;:!?)]+$/, '') : null;

        // Auto-extract title if not provided or if it's the exact URL
        let finalTitle = rawTitle;
        const surroundingText = foundUrl ? fullText.replace(foundUrl, '').trim() : fullText;

        if (!finalTitle || (foundUrl && finalTitle === foundUrl)) {
          if (foundUrl) {
            try {
              const u = new URL(foundUrl);
              const domain = u.hostname.replace(/^www\./, '');
              if (domain.includes('instagram.com')) finalTitle = surroundingText ? `Instagram: ${surroundingText.slice(0, 45)}` : 'Publicaci�n de Instagram';
              else if (domain.includes('youtube.com') || domain.includes('youtu.be')) finalTitle = surroundingText ? `YouTube: ${surroundingText.slice(0, 45)}` : 'Video de YouTube';
              else if (domain.includes('tiktok.com')) finalTitle = surroundingText ? `TikTok: ${surroundingText.slice(0, 45)}` : 'Video de TikTok';
              else if (domain.includes('twitter.com') || domain.includes('x.com')) finalTitle = surroundingText ? `X (Twitter): ${surroundingText.slice(0, 45)}` : 'Publicaci�n de X';
              else if (domain.includes('facebook.com')) finalTitle = surroundingText ? `Facebook: ${surroundingText.slice(0, 45)}` : 'Publicaci�n de Facebook';
              else if (domain.includes('reddit.com')) finalTitle = surroundingText ? `Reddit: ${surroundingText.slice(0, 45)}` : 'Publicaci�n de Reddit';
              else if (domain.includes('github.com')) finalTitle = surroundingText ? `GitHub: ${surroundingText.slice(0, 45)}` : `GitHub: ${u.pathname.slice(1, 35)}`;
              else finalTitle = surroundingText ? `${domain}: ${surroundingText.slice(0, 40)}` : domain;
            } catch {
              finalTitle = surroundingText ? surroundingText.slice(0, 45) : 'Enlace web';
            }
          } else if (rawContent) {
            const firstLine = rawContent.split('\n')[0].trim();
            finalTitle = firstLine.length > 50 ? `${firstLine.slice(0, 47)}...` : firstLine;
          } else {
            finalTitle = 'Nueva Nota';
          }
        }

        const escapeHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        let contentHtml = '';
        if (foundUrl) {
          contentHtml = `<p><a href="${escapeHtml(foundUrl)}" target="_blank" rel="noopener noreferrer"><strong>${escapeHtml(finalTitle)}</strong></a></p><p><a href="${escapeHtml(foundUrl)}">${escapeHtml(foundUrl)}</a></p>`;
          if (surroundingText && surroundingText !== finalTitle) {
            contentHtml += `<blockquote style="border-left: 3px solid #3b82f6; padding-left: 8px; color: #9ca3af; margin: 8px 0;">${escapeHtml(surroundingText).replace(/\n/g, '<br/>')}</blockquote>`;
          }
        } else if (rawContent) {
          contentHtml = `<p>${escapeHtml(rawContent).replace(/\n/g, '<br/>')}</p>`;
        }

        const targetNotebookId =
          selectedNotebookId ||
          notebooks.find(n => n.is_default)?.id ||
          notebooks[0]?.id ||
          null;

        const created = await sync.create({
          title: finalTitle,
          content: contentHtml,
          plain_text: rawContent || rawTitle,
          notebook_id: targetNotebookId,
          note_type: 'text',
          category: 'Inbox',
          para_category: 'inbox',
          tags: foundUrl ? ['inbox', 'compartido', 'enlace'] : ['inbox']
        });

        if (!created && propagateFailure) throw new Error('No se pudo crear la nota');
        // Also create a bookmark if it's a URL
        if (foundUrl) {
          try {
            const b = await db.createBookmark({
              title: finalTitle,
              url: foundUrl,
              description: surroundingText || (rawContent !== foundUrl ? rawContent : undefined),
              tags: ['inbox', 'compartido']
            });
            if (b) setBookmarks(prev => [b, ...prev]);
          } catch {}
        }

        if (created) {
          setNotes(prev => [created, ...prev]);
          setShareToast({ title: finalTitle, url: foundUrl || undefined });
          setTimeout(() => setShareToast(null), 4000);
        }
      } else if (type === 'task') {
        const finalTitle = rawTitle || (rawContent ? rawContent.split('\n')[0].slice(0, 50) : 'Nueva Tarea');
        const created = await handleCreateTask({
          title: finalTitle,
          description: rawContent && rawContent !== finalTitle ? rawContent : undefined,
          scheduled_date: data.scheduledDate || undefined,
          status: 'todo',
          priority: 'medium',
          para_category: 'inbox'
        });
        if (!created && propagateFailure) throw new Error('No se pudo crear la tarea');
      } else if (type === 'project') {
        const finalTitle = rawTitle || (rawContent ? rawContent.split('\n')[0].slice(0, 50) : 'Nuevo Proyecto');
        const created = await db.createProject({
          title: finalTitle,
          description: rawContent || undefined,
          status: 'planning',
          para_category: 'project'
        });
        if (created) setProjects(prev => [created, ...prev]);
      } else if (type === 'person') {
        const finalTitle = rawTitle || (rawContent ? rawContent.split('\n')[0].slice(0, 50) : 'Contacto');
        const created = await db.createObject({
          title: finalTitle,
          description: rawContent || undefined,
          object_type: 'person',
          properties: {},
          para_category: 'resource'
        });
        if (created) setObjects(prev => [created, ...prev]);
      } else if (type === 'resource') {
        const finalTitle = rawTitle || (rawContent ? rawContent.split('\n')[0].slice(0, 50) : 'Recurso');
        const created = await db.createObject({
          title: finalTitle,
          description: rawContent || undefined,
          object_type: 'resource',
          properties: {},
          para_category: 'resource'
        });
        if (created) setObjects(prev => [created, ...prev]);
      }
    } catch (err: any) {
      if (propagateFailure) throw err;
      alert('Error en Captura R�pida: ' + err.message);
    }
  };

  const handleClassifyItem = async (
    itemType: 'note' | 'task' | 'project' | 'object',
    itemId: string,
    targetCategory: PARACategory,
    targetAreaId?: string,
    targetProjectId?: string
  ) => {
    if (itemType === 'note') {
      const updates: Partial<AppNote> = {
        para_category: targetCategory,
        area_id: targetAreaId || null,
        project_id: targetProjectId || null
      };
      await sync.save(itemId, updates);
    } else if (itemType === 'task') {
      const updates: Partial<AppTask> = {
        para_category: targetCategory,
        area_id: targetAreaId || null,
        project_id: targetProjectId || null
      };
      const updated = await db.updateTask(itemId, updates);
      if (!updated) throw new Error('No se pudo confirmar la clasificaci�n.');
      setTasks(prev => prev.map(t => t.id === itemId ? updated : t));
    } else if (itemType === 'project') {
      const updates: Partial<AppProject> = {
        para_category: targetCategory,
        area_id: targetAreaId || null,
        is_archived: targetCategory === 'archive'
      };
      const updated = await db.updateProject(itemId, updates);
      if (!updated) throw new Error('No se pudo confirmar la clasificaci�n.');
      setProjects(prev => prev.map(p => p.id === itemId ? updated : p));
    } else if (itemType === 'object') {
      const updates: Partial<AppObject> = {
        para_category: targetCategory,
        area_id: targetAreaId || null,
        project_id: targetProjectId || null
      };
      const updated = await db.updateObject(itemId, updates);
      if (!updated) throw new Error('No se pudo confirmar la clasificaci�n.');
      setObjects(prev => prev.map(o => o.id === itemId ? updated : o));
    }
  };

  const handleRestoreItem = async (
    itemType: 'project' | 'note' | 'task' | 'object' | 'area',
    itemId: string
  ) => {
    try {
      if (itemType === 'project') {
        const updated = await db.updateProject(itemId, { is_archived: false, status: 'active', para_category: 'project' });
        if (updated) setProjects(prev => prev.map(p => p.id === itemId ? updated : p));
      } else if (itemType === 'note') {
        await sync.save(itemId, { is_archived: false, para_category: 'inbox' });
      } else if (itemType === 'area') {
        const updated = await db.updateArea(itemId, { is_archived: false });
        if (updated) setAreas(prev => prev.map(a => a.id === itemId ? updated : a));
      } else if (itemType === 'object') {
        const updated = await db.updateObject(itemId, { para_category: 'resource' });
        if (updated) setObjects(prev => prev.map(o => o.id === itemId ? updated : o));
      }
    } catch (err: any) {
      alert('Error restaurando elemento: ' + err.message);
    }
  };

  const handlePermanentDelete = async (
    itemType: 'project' | 'note' | 'task' | 'object' | 'area',
    itemId: string
  ) => {
    try {
      if (itemType === 'project') {
        await db.deleteProject(itemId);
        setProjects(prev => prev.filter(p => p.id !== itemId));
      } else if (itemType === 'note') {
        await handleDeleteNote(itemId, true);
      } else if (itemType === 'task') {
        await db.deleteTask(itemId);
        setTasks(prev => prev.filter(t => t.id !== itemId));
      } else if (itemType === 'area') {
        await db.deleteArea(itemId);
        setAreas(prev => prev.filter(a => a.id !== itemId));
      } else if (itemType === 'object') {
        await db.deleteObject(itemId);
        setObjects(prev => prev.filter(o => o.id !== itemId));
      }
    } catch (err: any) {
      alert('Error eliminando permanentemente: ' + err.message);
    }
  };

  // ==========================================
  // NAVIGATION BETWEEN ENTITIES
  // ==========================================
  const handleNavigateToEntity = async (id: string, type: string) => {
    if (type !== 'note' && editorGuard.current && !await editorGuard.current()) return;
    if (type === 'note') {
      const targetNote = notes.find(n => n.id === id);
      if (targetNote) await handleOpenNote(targetNote);
      else alert('La nota vinculada no est� disponible.');
    } else if (type === 'task') {
      const task = tasks.find(item => item.id === id);
      setIsEditingNote(false);
      if (task?.project_id && projects.some(project => project.id === task.project_id)) {
        setProjectBoardId(task.project_id);
        setCurrentView('projects');
      } else {
        setCurrentView('tasks');
      }
      if (task) {
        setGlobalEditingTask(task);
        setIsGlobalTaskModalOpen(true);
      }
    } else if (type === 'project') {
      setTargetProjectId(id);
      setIsEditingNote(false);
      setCurrentView('projects');
    } else if (type === 'area') {
      setIsEditingNote(false);
      setCurrentView('para_areas');
    } else if (type === 'object') {
      const foundObj = objects.find(o => o.id === id);
      if (!foundObj) {
        alert('El objeto vinculado no est� disponible.');
        return;
      }
      setIsEditingNote(false);
      setActiveObjectType(foundObj.object_type);
      setObjectToOpenId(foundObj.id);
      setCurrentView('objects');
    } else if (type === 'notebook') {
      setIsEditingNote(false);
      setSelectedNotebookId(id);
      setCurrentView('notebooks');
    } else if (type === 'canvas') {
      setIsEditingNote(false);
      const foundCanvas = canvases.find(c => c.id === id);
      if (foundCanvas) {
        handleSelectCanvas(foundCanvas);
      } else {
        setCurrentView('canvases');
      }
    } else if (type === 'file') {
      setIsEditingNote(false);
      setCurrentView('files');
    }
  };

  // Quick creation sheet dispatcher from mobile '+' button
  const handleMobileQuickCreate = async (type: 'note' | 'task' | 'page' | 'project' | 'notebook' | 'person' | 'object' | 'file' | 'media' | 'voice' | 'canvas' | 'bookmark') => {
    if (type === 'bookmark') {
      let clipboardUrl = '';
      try {
        const clipboardText = (await navigator.clipboard.readText()).trim();
        const candidate = new URL(clipboardText);
        if (candidate.protocol === 'http:' || candidate.protocol === 'https:') clipboardUrl = candidate.toString();
      } catch { /* El usuario puede pegar la URL manualmente si el portapapeles no est� disponible. */ }
      setIsEditingNote(false);
      setBookmarkQuickCreateUrl(clipboardUrl);
      setBookmarkQuickCreate(true);
      setCurrentView('bookmarks');
      return;
    }
    if (type === 'note' || type === 'task') {
      setMobileCreate(type);
    } else if (type === 'voice') {
      setIsGlobalVoiceModalOpen(true);
    } else if (type === 'notebook') {
      setEditingNotebook(null);
      setIsNotebookModalOpen(true);
    } else if (type === 'page') {
      const created = await db.createObject({
        title: 'Nueva P�gina',
        object_type: 'page',
        content: '<p></p>',
        properties: {
          subtitle: '',
          is_pinned: false
        }
      });
      if (created) {
        setObjects(prev => [created, ...prev]);
        setActiveObjectType('page');
        setObjectToOpenId(created.id);
        setIsEditingNote(false);
        setCurrentView('objects');
      }
    } else if (type === 'project') {
      const created = await db.createProject({
        title: 'Nuevo Proyecto',
        status: 'active',
        priority: 'medium',
        progress: 0
      });
      if (created) {
        setProjects(prev => [created, ...prev]);
        setIsEditingNote(false);
        setCurrentView('projects');
      }
    } else if (type === 'person') {
      setActiveObjectType('person');
      setIsEditingNote(false);
      setCurrentView('objects');
    } else if (type === 'object') {
      setActiveObjectType('all');
      setIsEditingNote(false);
      setCurrentView('objects');
    } else if (type === 'file') {
      setUploadAcceptFilter('*/*');
      setUploadTitleOverride('Adjuntar Archivo');
      setIsUploadModalOpen(true);
    } else if (type === 'media') {
      setUploadAcceptFilter('image/*,video/*');
      setUploadTitleOverride('Subir Foto o V�deo');
      setIsUploadModalOpen(true);
    } else if (type === 'canvas') {
      await handleCreateCanvas();
    }
  };

  // Canvas Handlers
  const handleCreateCanvas = async () => {
    if (editorGuard.current && !await editorGuard.current()) return;
    try {
      const newCanvas = await db.createCanvas({
        title: 'Nuevo Lienzo',
        elements: [],
        app_state: {
          viewBackgroundColor: theme === 'dark' ? '#121218' : '#ffffff'
        },
        files: {}
      });
      if (newCanvas) {
        setCanvases(prev => [newCanvas, ...prev]);
        setSelectedCanvasId(newCanvas.id);
        setIsEditingCanvas(true);
        setIsEditingNote(false);
        setCurrentView('canvas');
      }
    } catch (err: any) {
      console.error('Error creando lienzo:', err);
      alert('Error al crear lienzo: ' + (err.message || 'Error desconocido'));
    }
  };

  const handleUpdateCanvas = async (id: string, updates: Partial<AppCanvas>): Promise<AppCanvas | null> => {
    try {
      const updated = await db.updateCanvas(id, updates);
      if (updated) {
        setCanvases(prev => prev.map(c => c.id === id ? updated : c));
      }
      return updated;
    } catch (err) {
      console.error('Error actualizando lienzo:', err);
      throw err;
    }
  };

  const handleDeleteCanvas = async (id: string) => {
    try {
      const success = await db.deleteCanvas(id);
      if (success) {
        setCanvases(prev => prev.filter(c => c.id !== id));
        if (selectedCanvasId === id) {
          setSelectedCanvasId(null);
          setIsEditingCanvas(false);
          setCurrentView('canvases');
        }
      }
    } catch (err) {
      console.error('Error eliminando lienzo:', err);
      alert('Error al eliminar lienzo');
    }
  };

  const handleSelectCanvas = (canvas: AppCanvas) => {
    setSelectedCanvasId(canvas.id);
    setIsEditingCanvas(true);
    setIsEditingNote(false);
    setCurrentView('canvas');
  };

  // Handler for global voice note creation with R2 and InsForge metadata
  const handleSaveGlobalVoiceNote = async (data: {
    title: string;
    audioUrl: string;
    durationSeconds: number;
    transcription?: string;
    transcriptionStatus: 'none' | 'pending' | 'completed' | 'error';
    notebookId?: string | null;
    projectId?: string | null;
    fileSize?: number;
    mimeType?: string;
  }) => {
    // 1. Determine target notebook (fallback to default or first)
    const targetNbId = data.notebookId || 
      selectedNotebookId || 
      (notebooks.find(n => n.is_default)?.id) || 
      (notebooks[0]?.id) || 
      null;

    // 2. Create audio note in app_notes
    const contentHtml = data.transcription 
      ? `<p><strong>Transcripci�n ElevenLabs Scribe:</strong></p><p>${data.transcription}</p>`
      : '<p>Nota de voz</p>';

    const createdNote = await db.createNote({
      title: data.title || 'Nota de voz',
      note_type: 'audio',
      audio_url: data.audioUrl,
      audio_duration: data.durationSeconds,
      audio_transcription: data.transcription || null,
      audio_transcription_status: data.transcriptionStatus || 'none',
      content: contentHtml,
      plain_text: data.transcription || 'Nota de voz',
      notebook_id: targetNbId,
      project_id: data.projectId || null,
      category: 'Audio'
    });

    if (createdNote) {
      setNotes(prev => [createdNote, ...prev]);

      // 3. Register file metadata in app_attachments so it appears in "Archivos y Medios"
      try {
        const urlObj = new URL(data.audioUrl, window.location.origin);
        const r2Key = urlObj.searchParams.get('key') || `uploads/audio/${data.title}.webm`;
        const fileName = r2Key.split('/').pop() || `${data.title}.webm`;

        const newAttachment = await db.recordAttachment({
          entity_id: createdNote.id,
          entity_type: 'note',
          file_name: fileName,
          display_name: data.title || 'Nota de voz',
          file_url: data.audioUrl,
          file_path: r2Key,
          r2_key: r2Key,
          bucket_name: 'cloudflare-r2',
          storage_provider: 'r2',
          file_size: data.fileSize || 0,
          mime_type: data.mimeType || 'audio/webm',
          migration_status: 'migrated',
          metadata: {
            duration_seconds: data.durationSeconds,
            transcription: data.transcription || null,
            source: 'quick_voice_note'
          }
        });

        if (newAttachment) {
          setAttachments(prev => [newAttachment, ...prev]);
        }
      } catch (attachErr) {
        console.warn('Error registrando metadatos en app_attachments (no cr�tico):', attachErr);
      }

      // Preserve an unfinished edit when the recording finishes.
      if (editorGuard.current && !await editorGuard.current()) return;
      setSelectedNoteId(createdNote.id);
      setIsEditingNote(true);
    }
  };

  const publicNotes = useMemo(() => allNotes.filter(n => eligible(n, notebooks)), [allNotes, notebooks]);
  const publicTasks = useMemo(() => {
    const ids = new Set(publicNotes.map(n => n.id));
    return tasks.filter(t => !t.note_id || ids.has(t.note_id));
  }, [publicNotes, tasks]);
  const publicBooks = useMemo(() => notebooks.filter(b => !b.is_locked && !b.password_hash), [notebooks]);
  const activeNote = allNotes.find(n => n.id === selectedNoteId &&
    (!n.is_locked || isNoteUnlocked(n.id)) &&
    (!n.notebook_id || notebooks.some(b => b.id === n.notebook_id && (!b.is_locked || isNotebookUnlocked(b.id)))));
  const second = isEditingNote && secondId !== selectedNoteId ? publicNotes.find(n=>n.id===secondId) : undefined;
  const focusedNote = second && focusedId===second.id ? second : activeNote;
  const concentrating = !!(desktop && zen && isEditingNote && focusedNote);
  const changeSplit = async (id?:string) => {
    if (id && (id===selectedNoteId || !publicNotes.some(n=>n.id===id))) return false;
    if (rightGuard.current && !await rightGuard.current()) return false;
    setSecondId(id);
    setFocusedId(selectedNoteId || undefined);
    setRatio(50);
    return true;
  };
  const navigateTab = async (key?:TabKey, promote=false) => {
    if (!promote && second && key==='note:'+second.id) {setFocusedId(second.id);return true}
    if (isEditingNote && key==='note:'+selectedNoteId) {setFocusedId(selectedNoteId || undefined);return true}
    if (editorGuard.current && !await editorGuard.current()) return false;
    setZen(false);
    setIsEditingCanvas(false);
    const id=key?.slice(key.indexOf(':')+1);
    if (key?.startsWith('note:') && id) {
      const target = publicNotes.find(n=>n.id===id);
      if (!target) return false;
      if (id===secondId) setSecondId(undefined);
      setSelectedNoteId(id);
      setIsEditingNote(true);
    } else {
      setIsEditingNote(false);
      setSelectedNoteId(null);
      setTargetProjectId(id || null);
      setCurrentView(id ? 'projects' : 'home');
    }
    return true;
  };
  const selectedNotebook = notebooks.find(nb => nb.id === selectedNotebookId) || null;
  const selectedCanvas = canvases.find(c => c.id === selectedCanvasId) || null;

  // 1. Verificaci�n inicial de sesi�n
  if (isAuthChecking) {
    return (
      <div className="flex items-center justify-center h-screen bg-[#0f0f14] text-white">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
          <p className="text-xs text-gray-400">Verificando sesi�n...</p>
        </div>
      </div>
    );
  }

  // 2. Si no hay usuario autenticado, NO mostrar la app; mostrar �nicamente el panel de Login
  if (!currentUser) {
    return (
      <div className="relative min-h-screen min-h-[100dvh] w-screen flex items-center justify-center p-4 bg-[#0c0c11] overflow-hidden">
        {/* Ambient glow effects */}
        <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-blue-600/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-1/4 right-1/3 w-80 h-80 bg-purple-600/15 rounded-full blur-3xl pointer-events-none" />

        <AuthModal
          isOpen={true}
          onClose={() => {}}
          currentUser={null}
          isMandatory={true}
          onAuthSuccess={async () => {}}
        />
      </div>
    );
  }

  // 3. Cargando base de datos despu�s de autenticarse
  if (loading) {
    return (
      <div className="flex items-center justify-center h-screen bg-[#121217] text-white">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
          <p className="text-sm text-gray-400">Cargando Cuadernos y Base de Datos de InsForge...</p>
        </div>
      </div>
    );
  }

  const galleryKey = JSON.stringify([currentUser.id, currentView, currentView === 'notebooks' ? selectedNotebookId : null]);
  const galleryMotion = {
    position: galleryPositions.current.get(galleryKey),
    onRestorePoint: (position: GalleryPosition) => galleryPositions.current.set(galleryKey, position),
    sharedNoteId,
  };
  const identity = {account: currentUser.id, displayName: currentUser.name?.trim() || currentUser.email.split('@')[0] || 'Usuario'};
  return (
    <DesktopPreferences account={currentUser.id}>
    <AIContextProvider
      currentView={currentView}
      activeNote={isEditingNote && focusedNote && publicNotes.includes(focusedNote) ? focusedNote : null}
      activeNotebook={selectedNotebook && publicBooks.includes(selectedNotebook) ? selectedNotebook : null}
      notes={publicNotes}
      tasks={publicTasks}
      objects={objects}
      projects={projects}
      notebooks={publicBooks}
      onNavigateToEntity={handleNavigateToEntity}
      onCreateNote={async (noteData) => { await handleNewNote(noteData); }}
      onUpdateNote={handleSaveNote}
      onCreateTask={async (taskData) => {
        const created = await db.createTask(taskData);
        if (created) setTasks(prev => [created, ...prev]);
      }}
      onToggleFavoriteNote={async (noteId) => {
        const target = notes.find(n => n.id === noteId);
        if (target) await handleToggleFavorite(target);
      }}
    >
      <div className={`konnect-shell flex flex-col lg:flex-row h-screen h-[100dvh] w-full overflow-hidden bg-obsidian-bg ${concentrating ? "writing-zen" : ""}`}>




      {(sync.notice || sync.pending.length > 0 || sync.conflict) && (
        <aside role="status" className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[9999] w-max max-w-[92vw] bg-slate-900 text-sm text-white border border-amber-400/50 rounded-xl p-3 shadow-xl">
          {sync.notice} {sync.pending.length > 0 && (' � ' + sync.pending.length + ' por sincronizar')}
          <button className="ml-3 underline" onClick={() => void sync.refresh()}>Sincronizar</button>
          {sync.conflict && !isEditingNote && <div className="mt-2">La versi�n remota cambi� o ya no est� disponible.
            <a className="block underline" download="edicion-local.json"
              href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(sync.conflict.note))}>Descargar mi edici�n</a>
            <button className="underline" onClick={() => void sync.discard()}>Descartar mi edici�n local</button>
          </div>}
        </aside>
      )}
      {/* Left Sidebar (Desktop responsive / Mobile drawer) */}
      <Navigation {...identity}
        currentView={currentView}
        onSelectView={navigateWorkspace}
        notes={notes}
        selectedNoteId={selectedNoteId}
        onSelectNote={(id) => {
          const targetNote = notes.find(n => n.id === id);
          if (targetNote) {
            handleOpenNote(targetNote);
          } else {
            setSelectedNoteId(id);
            setIsEditingNote(true);
          }
        }}
        onNewNote={() => handleNewNote({ note_type: 'text', title: 'Nueva Nota' })}
        onNewVoiceNote={() => setIsGlobalVoiceModalOpen(true)}
        onNewCanvas={handleCreateCanvas}
        onNewTaskNote={() => handleNewNote(newTaskNote)}
        onNewNotebook={() => {
          setEditingNotebook(null);
          setIsNotebookModalOpen(true);
        }}
        onUploadFile={() => setIsUploadModalOpen(true)}
        counts={{
          notebooks: notebooks.filter(nb => !nb.is_archived).length,
          notes: notes.length,
          canvases: canvases.filter(c => !c.is_archived).length,
          favorites: notes.filter(n => n.is_favorite).length,
          reminders: reminders.filter(r => r.status === 'pending').length,
          tasks: tasks.filter(t => t.status !== 'completed' && t.status !== 'cancelled').length,
          projects: projects.filter(p => !p.is_archived && p.status !== 'completed').length,
          objects: objects.filter(o => o.para_category !== 'archive').length,
          habits: habits.filter(h => !h.is_archived).length,
          inbox: notes.filter(n => !n.is_archived && (!n.para_category || n.para_category === 'inbox') && !n.project_id && !n.area_id).length +
                 tasks.filter(t => t.status !== 'completed' && (!t.para_category || t.para_category === 'inbox') && !t.project_id && !t.area_id).length,
          areas: areas.filter(a => !a.is_archived).length,
          archives: projects.filter(p => p.is_archived || p.status === 'completed' || p.para_category === 'archive').length +
                    notes.filter(n => n.is_archived || n.para_category === 'archive').length +
                    areas.filter(a => a.is_archived).length +
                    objects.filter(o => o.para_category === 'archive').length,
          bookmarks: bookmarks.length
        }}
        onOpenQuickSwitcher={() => setIsQuickSwitcherOpen(true)}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        isMobileOpen={false}
        onCloseMobile={() => {}}
        objectTypes={[...DEFAULT_OBJECT_TYPES, ...customObjectTypes]}
        activeObjectType={activeObjectType}
        onSelectObjectType={async (typeId) => {
          if (editorGuard.current && !await editorGuard.current()) return;
          setActiveObjectType(typeId);
          setIsEditingNote(false);
          setCurrentView('objects');
        }}
        objects={objects}
        onOpenAuth={() => setIsAuthModalOpen(true)}
      />

      {/* Main Content Workspace */}
      <main 
        className="konnect-main flex-1 flex flex-col overflow-hidden min-h-0 min-w-0 relative"
        data-hide-mobile-nav={hideMobileNav ? 'true' : undefined}
      >
        {desktop && <WorkspaceTabs account={currentUser.id} notes={publicNotes} projects={projects}
          active={isEditingNote && activeNote ? ('note:'+activeNote.id) as TabKey :
            (currentView==='projects'||currentView==='para_projects') && targetProjectId ? ('project:'+targetProjectId) as TabKey : undefined}
          secondary={second?.id} focused={focusedNote?.id} focusMode={concentrating}
          home={currentView==='home' && !isEditingNote && !isEditingCanvas}
          split={changeSplit} navigate={navigateTab}
          newNote={()=>handleNewNote({note_type:'text',title:'Nueva Nota'})}/>}
        {/* If user is editing a note, display the RichNoteEditor */}
        <Suspense fallback={<EditorSkeleton />}>
        {isEditingNote && activeNote ? (
          <div className={'writing-panes'+(second?' divided':'')} style={{'--pane-ratio':ratio+'%'} as React.CSSProperties}>
            {[activeNote,second].map((n,index)=>n && (
              <section key={n.id} className="writing-pane" data-focused={focusedNote?.id===n.id}
                style={!second && sharedNoteId === n.id ? { viewTransitionName: 'konnect-note-shared' } : undefined}
                onFocusCapture={()=>setFocusedId(n.id)} onPointerDownCapture={()=>setFocusedId(n.id)}>
                <RichNoteEditor guard={index===0?leftGuard:rightGuard}
                  desktop={desktop} zen={concentrating} toggleZen={()=>setZen(value=>!value)}
                  note={n} notebooks={notebooks} projects={projects} tasks={tasks}
                  objects={objects} notes={notes} areas={areas} customTypes={customObjectTypes}
                  onBack={()=>index===0?handleCloseEditor():void changeSplit()}
                  onSave={handleSaveNote}
                  onDelete={async noteId=>{
                    const other=index===0?rightGuard:leftGuard;
                    if(other.current && !await other.current()) throw new Error('Guarda primero la otra nota.');
                    await handleDeleteNote(noteId,true);
                  }}
                  onNavigateToEntity={handleNavigateToEntity}
                  onCreateTaskFromNote={handleCreateTaskFromNote}
                  onConvertToObject={handleConvertNoteToObject}
                />
              </section>
            ))}
            {second && <div className="pane-handle" role="separator" tabIndex={0} aria-label="Ajustar paneles"
              aria-valuemin={35} aria-valuemax={65} aria-valuenow={ratio} aria-orientation="vertical"
              onDoubleClick={()=>setRatio(50)}
              onPointerDown={e=>e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={e=>{
                if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
                const rect=e.currentTarget.parentElement!.getBoundingClientRect();
                setRatio(Math.min(65,Math.max(35,Math.round(100*(e.clientX-rect.left)/rect.width))));
              }}
              onKeyDown={e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight')setRatio(Math.max(35,Math.min(65,ratio+(e.key==='ArrowLeft'?-5:5))))}}/>}
          </div>
        ) : isEditingCanvas && selectedCanvas ? (
          <CanvasEditor
            key={selectedCanvas.id}
            canvas={selectedCanvas}
            onClose={() => {
              setIsEditingCanvas(false);
              setCurrentView('canvases');
            }}
            onUpdate={handleUpdateCanvas}
            onDelete={handleDeleteCanvas}
            projects={projects}
            notebooks={notebooks}
            areas={areas}
            attachments={attachments}
            onAttachmentCreated={(att) => setAttachments(prev => [att, ...prev])}
          />
        ) : (
          <>
            {/* Home / Inicio View */}
            {currentView === 'home' && (
              <StartPage {...identity}
                books={notebooks}
                reminders={reminders}
                openReminders={() => setCurrentView('reminders')}
                openProject={(id: string) => { setTargetProjectId(id); setCurrentView('projects'); }}
                voice={() => setIsGlobalVoiceModalOpen(true)}
                tasks={tasks}
                notes={notes}
                projects={projects}
                habits={habits}
                habitLogs={habitLogs}
                onToggleHabitLog={handleToggleHabitLog}
                onToggleTaskComplete={async (task) => {
                  const nextStatus = task.status === 'completed' ? 'todo' : 'completed';
                  await handleUpdateTask(task.id, { 
                    status: nextStatus,
                    completed_at: nextStatus === 'completed' ? new Date().toISOString() : null
                  });
                }}
                onOpenTask={(task) => {
                  setGlobalEditingTask(task);
                  setIsGlobalTaskModalOpen(true);
                }}
                onDeleteTask={desktop ? async (id: string) => {
                  if (window.confirm('�Eliminar esta tarea?')) await handleDeleteTask(id);
                } : handleDeleteTask}
                onOpenNote={handleOpenNote}
                onDeleteNote={handleDeleteNote}
                onToggleFavoriteNote={handleToggleFavorite}
                onNewTask={() => {
                  setGlobalEditingTask(null);
                  setIsGlobalTaskModalOpen(true);
                }}
                onNewNote={() => handleNewNote({ note_type: 'text', title: 'Nueva Nota' })}
                onNavigateToView={(v) => {
                  setIsEditingNote(false);
                  setCurrentView(v);
                }}
                onOpenSearch={() => setIsQuickSwitcherOpen(true)}
                onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
                inboxCount={
                  notes.filter(n => !n.is_archived && (!n.para_category || n.para_category === 'inbox') && !n.project_id && !n.area_id).length +
                  tasks.filter(t => t.status !== 'completed' && (!t.para_category || t.para_category === 'inbox') && !t.project_id && !t.area_id).length
                }
                onQuickCapture={async (type, data) => {
                  await handleQuickCapture(type, data, desktop);
                }}
              />
            )}

            {/* H�bitos View */}
            {currentView === 'habits' && (
              <HabitsView
                habits={habits}
                habitLogs={habitLogs}
                onToggleLog={handleToggleHabitLog}
                onCreateHabit={handleCreateHabit}
                onUpdateHabit={handleUpdateHabit}
                onDeleteHabit={handleDeleteHabit}
                onNavigateToCalendar={() => setCurrentView('calendar')}
              />
            )}

            {/* Diario conectado: las entradas son notas normales con daily_date */}
            {currentView === 'journal' && (
              <JournalView
                notes={allNotes}
                onOpenNote={handleOpenNote}
                onCreateNote={handleNewNote}
                onNavigateCalendar={() => navigateWorkspace('calendar')}
              />
            )}

            {/* Cuadernos View */}
            {currentView === 'notebooks' && (
              selectedNotebookId && selectedNotebook ? (
                <NotebookNotesGrid key={galleryKey} {...galleryMotion}
                  notebook={selectedNotebook}
                  notes={notes.filter(n => n.notebook_id === selectedNotebook.id)}
                  notebooks={notebooks}
                  onBackToNotebooks={() => setSelectedNotebookId(null)}
                  onOpenNote={handleOpenNote}
                  onCreateNote={handleNewNote}
                  onDuplicateNote={handleDuplicateNote}
                  onDeleteNote={handleDeleteNote}
                  onMoveNote={handleMoveNote}
                  onToggleFavorite={handleToggleFavorite}
                  onTogglePin={handleTogglePin}
                  onNewTask={() => {
                    setGlobalEditingTask(null);
                    setIsGlobalTaskModalOpen(true);
                  }}
                  onNewCanvas={async () => {
                    await handleCreateCanvas();
                  }}
                />
              ) : (
                <NotebooksView
                  notebooks={notebooks}
                  notes={notes}
                  onCreateNotebook={handleCreateNotebook}
                  onUpdateNotebook={handleUpdateNotebook}
                  onDeleteNotebook={handleDeleteNotebook}
                  onOpenNotebook={handleSelectNotebook}
                />
              )
            )}

            {/* Todas las Notas View */}
            {(currentView === 'all_notes' || currentView === 'notes') && (
              <NotebookNotesGrid key={galleryKey} {...galleryMotion}
                notebook={null}
                notes={notes}
                notebooks={notebooks}
                onBackToNotebooks={() => setCurrentView('notebooks')}
                onOpenNote={handleOpenNote}
                onCreateNote={handleNewNote}
                onDuplicateNote={handleDuplicateNote}
                onDeleteNote={handleDeleteNote}
                onMoveNote={handleMoveNote}
                onToggleFavorite={handleToggleFavorite}
                onTogglePin={handleTogglePin}
                onNewTask={() => {
                  setGlobalEditingTask(null);
                  setIsGlobalTaskModalOpen(true);
                }}
                onNewCanvas={async () => {
                  await handleCreateCanvas();
                }}
              />
            )}

            {/* Favoritos View */}
            {currentView === 'favorites' && (
              <NotebookNotesGrid key={galleryKey} {...galleryMotion}
                notebook={null}
                isFavoritesView={true}
                notes={notes.filter(n => n.is_favorite)}
                notebooks={notebooks}
                onBackToNotebooks={() => setCurrentView('notebooks')}
                onOpenNote={handleOpenNote}
                onCreateNote={handleNewNote}
                onDuplicateNote={handleDuplicateNote}
                onDeleteNote={handleDeleteNote}
                onMoveNote={handleMoveNote}
                onToggleFavorite={handleToggleFavorite}
                onTogglePin={handleTogglePin}
                onNewTask={() => {
                  setGlobalEditingTask(null);
                  setIsGlobalTaskModalOpen(true);
                }}
                onNewCanvas={async () => {
                  await handleCreateCanvas();
                }}
              />
            )}

            {/* Canvases View (Excalidraw) */}
            {(currentView === 'canvases' || currentView === 'canvas') && (
              <CanvasesView
                canvases={canvases}
                projects={projects}
                notebooks={notebooks}
                areas={areas}
                onCreateCanvas={handleCreateCanvas}
                onSelectCanvas={handleSelectCanvas}
                onDeleteCanvas={handleDeleteCanvas}
              />
            )}

            {/* Recordatorios View */}
            {currentView === 'reminders' && (
              <RemindersView
                reminders={reminders}
                notes={notes}
                tasks={tasks}
                onToggleReminderStatus={handleToggleReminderStatus}
                onDeleteReminder={handleDeleteReminder}
                onOpenNote={handleOpenNote}
              />
            )}

            {/* Calendario Central Integrado */}
            {currentView === 'calendar' && (
              <CalendarView
                mobileDate={mobileCalendarDate}
                onMobileDateChange={setMobileCalendarDate}
                dailyNotes={new Set(allNotes.flatMap(note =>
                  !note.is_archived && typeof note.properties?.daily_date === 'string' ? [note.properties.daily_date as string] : []
                ))}
                onOpenDailyNote={async date => {
                  const existing = allNotes.find(note => !note.is_archived && note.properties?.daily_date === date);
                  if (existing) {
                    await handleOpenNote(existing);
                    return;
                  }
                  const label = new Date(date + 'T12:00:00').toLocaleDateString('es-CO', {dateStyle: 'long'});
                  await handleNewNote({ title: label, category: 'Diario', properties: { daily_date: date } });
                }}
                tasks={tasks}
                notes={notes}
                projects={projects}
                objects={objects}
                reminders={reminders}
                habits={habits}
                habitLogs={habitLogs}
                onToggleHabitLog={handleToggleHabitLog}
                onUpdateTask={handleUpdateTask}
                onCreateTask={handleCreateTask}
                onEditTask={task => {
                  setGlobalEditingTask(task);
                  setIsGlobalTaskModalOpen(true);
                }}
                onOpenNote={(id: string) => {
                  const note = notes.find(n => n.id === id);
                  if (note) handleOpenNote(note);
                }}
                onCreateNote={handleNewNote}
                onOpenPerson={(person) => {
                  setActiveObjectType('person');
                  setCurrentView('objects');
                }}
              />
            )}

            {/* Tareas View */}
            {currentView === 'tasks' && (
              <PersonalTasksView tasks={tasks.filter(task => !task.project_id || !projects.some(project => project.id === task.project_id))} createdTaskId={createdTaskId}
                lists={personalTaskLists}
                onCreateList={createPersonalTaskList}
                onRenameList={(id, title) => handleUpdateObject(id, { title })}
                onDeleteList={handleDeleteObject}
                onCreate={handleCreateTask} onUpdate={handleUpdateTask} onDelete={handleDeleteTask}
                onEdit={task => { setGlobalEditingTask(task); setIsGlobalTaskModalOpen(true); }} />
            )}

            {/* Proyectos View (Standard & PARA Projects) */}
            {(currentView === 'projects' || currentView === 'para_projects') && (boardProject ? (
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <div className="border-b border-[#252538] px-3 py-2 sm:px-6">
                  <button type="button" onClick={() => setProjectBoardId(null)}
                    className="min-h-9 rounded-lg px-2 text-sm font-semibold text-violet-300 hover:bg-violet-500/10">
                     Todos los proyectos
                  </button>
                </div>
              <TasksView
                key={boardProject.id}
                projectTitle={boardProject.title}
                projectId={boardProject.id}
                tasks={tasks.filter(task => task.project_id === boardProject.id)}
                createdTaskId={createdTaskId}
                onDismissCreatedTask={() => setCreatedTaskId(null)}
                projects={projects}
                notes={notes}
                categories={categories}
                onCreateTask={task => handleCreateTask({ ...task, project_id: boardProject.id })}
                onUpdateTask={handleUpdateTask}
                onDeleteTask={handleDeleteTask}
                onNavigateToNote={(noteId) => {
                  const target = notes.find(n => n.id === noteId);
                  if (target) void handleOpenNote(target);
                  setCurrentView('notebooks');
                }}
                onNavigateToProject={(projId) => {
                  setProjectBoardId(projId);
                }}
              />
              </div>
            ) : (
              <ProjectsView
                projects={projects}
                tasks={tasks}
                notes={notes}
                areas={areas}
                onCreateProject={handleCreateProject}
                onUpdateProject={handleUpdateProject}
                onDeleteProject={handleDeleteProject}
                onSelectProject={id=>setTargetProjectId(id || null)}
                onCreateTask={handleCreateTask}
                initialSelectedProjectId={targetProjectId}
                onOpenBoard={id => { setTargetProjectId(null); setProjectBoardId(id); }}
              />
            ))}

            {/* SISTEMA PARA: Bandeja de Entrada / Capturar */}
            {currentView === 'para_inbox' && (
              <ParaInboxView
                notes={notes}
                tasks={tasks}
                projects={projects}
                objects={objects}
                areas={areas}
                onQuickCreate={handleQuickCapture}
                onClassifyItem={handleClassifyItem}
                onOpenNote={handleOpenNote}
                onOpenProject={(project) => {
                  setCurrentView('projects');
                }}
                customObjectTypes={customObjectTypes}
                onOpenObject={obj => void handleNavigateToEntity(obj.id, 'object')}
                onDeleteTask={handleDeleteTask}
              />
            )}

            {/* SISTEMA PARA: �reas de Responsabilidad */}
            {currentView === 'para_areas' && (
              <ParaAreasView
                areas={areas}
                projects={projects}
                notes={notes}
                tasks={tasks}
                objects={objects}
                onCreateArea={handleCreateArea}
                onUpdateArea={handleUpdateArea}
                onDeleteArea={handleDeleteArea}
                onAssignEntity={handleAssignEntityToArea}
                onOpenProject={(project) => {
                  setCurrentView('projects');
                }}
                onOpenNote={handleOpenNote}
                onOpenObject={(obj) => {
                  setActiveObjectType(obj.object_type);
                  setCurrentView('objects');
                }}
              />
            )}

            {/* SISTEMA PARA: Recursos de Conocimiento */}
            {currentView === 'para_resources' && (
              <ObjectsView
                onSavePageBookmark={savePageBookmark}
                objects={objects.filter(o => o.para_category !== 'archive')}
                projects={projects}
                attachments={attachments}
                areas={areas}
                links={links}
                onObjectDetailOpenChange={setIsObjectPageOpen}
                onAttachmentCreated={handleAttachmentCreated}
                onAttachmentDeleted={handleAttachmentDeleted}
                onCreateObject={handleCreateObject}
                onUpdateObject={handleUpdateObject}
                onDeleteObject={handleDeleteObject}
                notes={notes}
                tasks={tasks}
                onOpenNote={handleOpenNote}
                onNavigateToEntity={handleNavigateToEntity}
                activeType={activeObjectType}
                onSelectType={setActiveObjectType}
                customTypes={customObjectTypes}
                onCustomTypesChange={setCustomObjectTypes}
              />
            )}

            {/* SISTEMA PARA: Archivo Hist�rico */}
            {currentView === 'para_archives' && (
              <ParaArchiveView
                projects={projects}
                notes={notes}
                tasks={tasks}
                objects={objects}
                areas={areas}
                onRestoreItem={handleRestoreItem}
                onPermanentDelete={handlePermanentDelete}
                onOpenNote={handleOpenNote}
                onOpenProject={(project) => {
                  setCurrentView('projects');
                }}
                onOpenObject={(obj) => {
                  setActiveObjectType(obj.object_type);
                  setCurrentView('objects');
                }}
              />
            )}

            {/* SISTEMA PARA: Revisi�n Peri�dica */}
            {currentView === 'para_review' && (
              <ParaReviewView
                onOpenNote={handleOpenNote}
                onReview={n => handleSaveNote(n.id, { properties: {
                  ...n.properties, reviewed_at: new Date().toISOString(),
                  review_count: Number(n.properties?.review_count || 0) + 1
                } })}
                projects={projects}
                areas={areas}
                tasks={tasks}
                notes={publicNotes}
                onOpenProject={(project) => {
                  setCurrentView('projects');
                }}
                onOpenArea={(area) => {
                  setCurrentView('para_areas');
                }}
                onNavigateToView={(view) => {
                  setCurrentView(view);
                }}
              />
            )}

            {/* Objetos View */}
            {currentView === 'objects' && (
              <ObjectsView
                onSavePageBookmark={savePageBookmark}
                objects={objects}
                openObjectId={objectToOpenId}
                onOpenObjectHandled={() => setObjectToOpenId(null)}
                projects={projects}
                attachments={attachments}
                areas={areas}
                links={links}
                onObjectDetailOpenChange={setIsObjectPageOpen}
                onAttachmentCreated={handleAttachmentCreated}
                onAttachmentDeleted={handleAttachmentDeleted}
                onCreateObject={handleCreateObject}
                onUpdateObject={handleUpdateObject}
                onDeleteObject={handleDeleteObject}
                notes={notes}
                tasks={tasks}
                onOpenNote={handleOpenNote}
                onNavigateToEntity={handleNavigateToEntity}
                activeType={activeObjectType}
                onSelectType={setActiveObjectType}
                customTypes={customObjectTypes}
                onCustomTypesChange={setCustomObjectTypes}
              />
            )}

            {/* Graph View */}
            {currentView === 'graph' && (
              <GraphView
                notes={publicNotes}
                projects={projects}
                tasks={publicTasks}
                objects={objects}
                links={links}
                onNavigateToEntity={handleNavigateToEntity}
              />
            )}

            {/* Files View (Cloudflare R2 + InsForge) */}
            {currentView === 'files' && (
              <FilesManagerView
                attachments={attachments}
                folders={folders}
                onAttachmentCreated={handleAttachmentCreated}
                onAttachmentUpdated={handleAttachmentUpdated}
                onAttachmentDeleted={handleAttachmentDeleted}
                onFoldersChanged={handleFoldersChanged}
                onNavigateToEntity={handleNavigateToEntity}
              />
            )}

            {/* Bookmarks / Enlaces Web View */}
            {currentView === 'bookmarks' && (
              <BookmarksView
                bookmarks={bookmarks}
                notes={notes}
                openCreateOnMount={bookmarkQuickCreate}
                quickCreateUrl={bookmarkQuickCreateUrl}
                onQuickCreateConsumed={() => { setBookmarkQuickCreate(false); setBookmarkQuickCreateUrl(''); }}
                collections={bookmarkCollections}
                onBookmarkCreated={(bm) => setBookmarks(prev => [bm, ...prev])}
                onBookmarkUpdated={(bm) => setBookmarks(prev => prev.map(b => b.id === bm.id ? bm : b))}
                onBookmarkDeleted={(id) => setBookmarks(prev => prev.filter(b => b.id !== id))}
                onCollectionCreated={(col) => setBookmarkCollections(prev => [...prev, col])}
                onCollectionUpdated={(col) => setBookmarkCollections(prev => prev.map(c => c.id === col.id ? col : c))}
                onCollectionDeleted={(id) => {
                  setBookmarkCollections(prev => prev.filter(c => c.id !== id));
                  setBookmarks(prev => prev.map(b => b.collection_id === id ? { ...b, collection_id: null } : b));
                }}
              />
            )}

            {/* Storage View (Legacy) */}
            {currentView === 'storage' && (
              <StorageView
                attachments={attachments}
                onAttachmentCreated={handleAttachmentCreated}
                onAttachmentDeleted={handleAttachmentDeleted}
              />
            )}
          </>
        )}

        </Suspense>

        {/* Capacities-inspired Mobile Bottom Navigation Bar (5 touch points + New element sheet) */}
        <MobileBottomNav
          currentView={currentView}
          onSelectView={navigateWorkspace}
          createSurface={mobileCreate}
          onChangeCreateSurface={setMobileCreate}
          captureDismissRef={dismissMobileCapture}
          onCapture={async (type, data) => {
            await handleQuickCapture(type, data, true);
            if (type === 'task') {
              setShareToast({ title: data.title });
              setTimeout(() => setShareToast(null), 4000);
            }
          }}
          onOpenQuickCreate={handleMobileQuickCreate}
          onOpenSearch={() => setIsQuickSwitcherOpen(true)}
          onOpenMore={() => setIsMobileMenuOpen(prev => !prev)}
          isMoreOpen={isMobileMenuOpen}
          isEditorOpen={hideMobileNav}
        />
      </main>

      {/* Capacities-inspired Mobile Drawer (Left panel) */}
      <MobileDrawer
        isOpen={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        currentView={currentView}
        onSelectView={navigateWorkspace}
        notes={notes}
        selectedNoteId={selectedNoteId}
        onSelectNote={(id) => {
          const targetNote = notes.find(n => n.id === id);
          if (targetNote) {
            handleOpenNote(targetNote);
          } else {
            setSelectedNoteId(id);
            setIsEditingNote(true);
          }
        }}
        onTogglePinNote={(id) => {
          const n = notes.find(item => item.id === id);
          if (n) handleTogglePin(n);
        }}
        objects={objects}
        objectTypes={[...DEFAULT_OBJECT_TYPES, ...customObjectTypes]}
        activeObjectType={activeObjectType}
        onSelectObjectType={async (typeId) => {
          if (editorGuard.current && !await editorGuard.current()) return;
          setActiveObjectType(typeId);
          setIsEditingNote(false);
          setCurrentView('objects');
        }}
        onCreateCustomType={() => {
          setCurrentView('objects');
        }}
        counts={{
          notebooks: notebooks.filter(nb => !nb.is_archived).length,
          notes: notes.length,
          canvases: canvases.filter(c => !c.is_archived).length,
          favorites: notes.filter(n => n.is_favorite).length,
          reminders: reminders.filter(r => r.status === 'pending').length,
          tasks: tasks.length,
          projects: projects.filter(p => !p.is_archived && p.status !== 'completed').length,
          objects: objects.filter(o => o.para_category !== 'archive').length,
          inbox: notes.filter(n => !n.is_archived && (!n.para_category || n.para_category === 'inbox') && !n.project_id && !n.area_id).length +
                 tasks.filter(t => t.status !== 'completed' && (!t.para_category || t.para_category === 'inbox') && !t.project_id && !t.area_id).length,
          areas: areas.filter(a => !a.is_archived).length,
          archives: projects.filter(p => p.is_archived || p.status === 'completed' || p.para_category === 'archive').length +
                    notes.filter(n => n.is_archived || n.para_category === 'archive').length +
                    areas.filter(a => a.is_archived).length +
                    objects.filter(o => o.para_category === 'archive').length,
          bookmarks: bookmarks.length
        }}
      />

      {/* Global Notebook Modal (triggered from sidebar) */}
      <NotebookModal
        isOpen={isNotebookModalOpen}
        onClose={() => setIsNotebookModalOpen(false)}
        notebook={editingNotebook}
        onSave={async (data) => {
          if (editingNotebook) {
            await handleUpdateNotebook(editingNotebook.id, data);
          } else {
            await handleCreateNotebook(data);
          }
          setIsNotebookModalOpen(false);
        }}
        onDelete={handleDeleteNotebook}
      />

      {/* Global Task Modal (triggered from HomeView and quick creation) */}
      <TaskModal
        isOpen={isGlobalTaskModalOpen}
        onClose={() => {
          setIsGlobalTaskModalOpen(false);
          setGlobalEditingTask(null);
        }}
        task={globalEditingTask}
        projects={projects}
        notes={notes}
        categories={categories}
        onSave={async (taskData) => {
          if (globalEditingTask?.id) {
            // The global editor does not receive the workspace list options.
            const { lista_id: _listId, ...changes } = taskData;
            await handleUpdateTask(globalEditingTask.id, changes);
            return globalEditingTask;
          }
          return handleCreateTask(taskData);
        }}
        onCreated={task => {
          setCreatedTaskId(task.id);
          setIsEditingNote(false);
          if (task.project_id && projects.some(project => project.id === task.project_id)) {
            setProjectBoardId(task.project_id);
            setCurrentView('projects');
          } else {
            setCurrentView('tasks');
          }
        }}
        onDelete={async (taskId) => {
          await handleDeleteTask(taskId);
          setIsGlobalTaskModalOpen(false);
          setGlobalEditingTask(null);
        }}
      />

      {/* Global Quick Switcher (Ctrl+K) */}
      <QuickSwitcher
        isOpen={isQuickSwitcherOpen}
        onClose={() => setIsQuickSwitcherOpen(false)}
        notes={publicNotes}
        tasks={publicTasks}
        projects={projects}
        objects={objects}
        notebooks={notebooks}
        attachments={attachments}
        canvases={canvases}
        onSelectEntity={handleNavigateToEntity}
        onQuickCreate={async (type, title) => {
          await handleQuickCapture(type, { title }, true);
        }}
      />

      {/* Global Cloudflare R2 Upload Modal */}
      <UploadModal
        isOpen={isUploadModalOpen}
        onClose={() => setIsUploadModalOpen(false)}
        onFileUploaded={(newAtt) => {
          handleAttachmentCreated(newAtt);
        }}
        folders={folders}
        onNavigateToFiles={async () => {
          if (editorGuard.current && !await editorGuard.current()) return;
          setIsEditingNote(false);
          setCurrentView('files');
        }}
        acceptFilter={uploadAcceptFilter}
        titleOverride={uploadTitleOverride}
      />

      {/* Global Voice Note Recorder Modal (Cloudflare R2 + Scribe STT) */}
      <AudioRecorderModal
        isOpen={isGlobalVoiceModalOpen}
        onClose={() => setIsGlobalVoiceModalOpen(false)}
        notebookId={selectedNotebookId}
        notebooks={notebooks}
        projects={projects}
        onSaveVoiceNote={handleSaveGlobalVoiceNote}
      />

      {/* Global Authentication Modal (Login / Sign Up / Account Management) */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentUser={currentUser}
        onAuthSuccess={async () => {}}
        onSignOut={async () => {
          await r2Storage.clearSession().catch(() => {});
        }}
      />

      {/* Global Password Unlock Modal for Notes opened from any view */}
      {lockedBook && <PasswordUnlockModal isOpen title="Desbloquear cuaderno"
        onClose={() => setLockedBook(null)}
        onVerify={async password => verifyPassword(password, lockedBook.password_hash || '')}
        onSuccess={() => {
          unlockNotebookSession(lockedBook.id);
          setLockedBook(null);
          if (requestedNote) handleOpenNote(requestedNote);
          setRequestedNote(null);
        }} />}
      {unlockTargetNote && (
        <PasswordUnlockModal
          isOpen={!!unlockTargetNote}
          title={`Desbloquear Nota "${unlockTargetNote.title || 'Sin t�tulo'}"`}
          subtitle="Ingresa la contrase�a para acceder al contenido de esta nota."
          onClose={() => setUnlockTargetNote(null)}
          onVerify={async (password) => {
            return verifyPassword(password, unlockTargetNote.password_hash || '');
          }}
          onSuccess={() => {
            unlockNoteSession(unlockTargetNote.id);
            const targetId = unlockTargetNote.id;
            setUnlockTargetNote(null);
            setSelectedNoteId(targetId);
            setIsEditingNote(true);
          }}
        />
      )}

      {/* Floating Notification Toast for Shared Links / Content */}
      {shareToast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[100] max-w-[92vw] sm:max-w-md w-full bg-[#181824]/95 backdrop-blur-md border border-blue-500/50 shadow-2xl rounded-2xl p-4 flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-3 duration-200">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 bg-blue-500/20 text-blue-400 rounded-xl flex-shrink-0">
              <Inbox className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold text-white tracking-wide uppercase">Guardado en Inbox</h4>
              <p className="text-xs text-gray-300 truncate font-medium mt-0.5">{shareToast.title}</p>
              <p className="text-[10px] text-emerald-400 mt-0.5">Listo para clasificar en el sistema PARA</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShareToast(null)}
            className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-[#252535] transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Evernote-style Floating AI Assistant Button */}
      <PWAInstallPrompt />
      {!concentrating && (!desktop || currentView !== 'home' || isEditingNote || isEditingCanvas) && <AIAssistantButton />}

      {/* Contextual AI Assistant Side/Bottom Drawer */}
      <AIAssistantDrawer desktop={desktop} accountId={currentUser.id}
        notes={publicNotes}
        tasks={publicTasks}
        objects={objects}
        projects={projects}
      />
    </div>
    </AIContextProvider>
    </DesktopPreferences>
  );
}

export default App;

