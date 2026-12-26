import React, { useEffect, useLayoutEffect, useState, useMemo, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { 
  ArrowLeft, 
  Plus, 
  Search, 
  Star, 
  FileText, 
  Image as ImageIcon, 
  Mic, 
  CheckSquare, 
  Paperclip, 
  Link2, 
  MoreVertical,
  Play,
  Pause, 
  Trash2, 
  Copy, 
  FolderInput, 
  Calendar, 
  Upload, 
  Sparkles,
  Volume2,
  Clock,
  Book,
  Pin,
  Check,
  Lock,
  LayoutGrid,
  List,
  ArrowUpDown,
  Palette,
  X,
  File,
  ChevronRight,
  SlidersHorizontal,
  FolderOpen,
  Loader2
} from 'lucide-react';
import { AppNote, AppNotebook, NoteType, AppTask } from '../lib/types';
import { getCoverById } from '../lib/covers';
import { getNoteColor, noteColorText } from '../lib/noteColors';
import { newTaskNote } from '../lib/taskNote';
import { isNoteUnlocked, unlockNoteSession, verifyPassword } from '../lib/security';
import { r2Storage } from '../lib/r2Client';
import { AudioRecorderModal } from './AudioRecorderModal';
import { PasswordUnlockModal } from './PasswordUnlockModal';

type SortOption = 'recent' | 'oldest' | 'title_asc' | 'title_desc';
type ViewModeOption = 'grid' | 'list';

const tileColors = [
  'bg-[#dfd3f4]', 'bg-[#f4dea8]', 'bg-[#c2e6d5]', 'bg-[#f0c7b9]', 'bg-[#c9def4]', 'bg-[#dfe8b7]',
];
const waveBars = [16, 28, 21, 45, 62, 37, 73, 51, 83, 66, 42, 69, 53, 77, 36, 54, 25, 40, 18];
const tileDate = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', year: '2-digit' });

function searchableText(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('es-CO');
}

function htmlText(value: string) {
  return value.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
}

function previewUrl(note: AppNote) {
  const source = note.properties?.source_url || note.properties?.url;
  const raw = note.plain_text?.trim() || htmlText(note.content || '');
  const candidate = (typeof source === 'string' && source) || raw.match(/^https?:\/\/\S+/i)?.[0]
    || (note.note_type === 'link' ? note.content?.match(/href=["'](https?:\/\/[^"']+)["']/i)?.[1] : undefined);
  try {
    const url = candidate ? new URL(candidate) : null;
    return url && (url.protocol === 'http:' || url.protocol === 'https:') ? url : null;
  } catch {
    return null;
  }
}

function noteImageSources(note: AppNote) {
  if (note.is_locked) return [];
  const embedded = Array.from((note.content || '').matchAll(/<img\b[^>]*\ssrc\s*=\s*["']([^"']+)["']/gi), match => match[1]);
  const candidates = [note.thumbnail_url, ...embedded].flatMap(value => {
    const url = value?.trim().replace(/&(?:amp|#38|#x26);/gi, '&');
    if (!url || !/^(?:https?:\/\/|\/(?!\/)|data:image\/|blob:)/i.test(url)) return [];
    return [url.replace(/^http:\/\/insforge\.kora\.ovh(?=\/|$)/i, 'https://insforge.kora.ovh')];
  });
  return Array.from(new Set(candidates));
}

function NoteThumbnail({ sources }: { sources: string[] }) {
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [privateImage, setPrivateImage] = useState<{ source: string; url: string } | null>(null);
  const frame = useRef<HTMLSpanElement>(null);
  const source = sources[index];
  const remoteUrl = source && Capacitor.isNativePlatform() ? r2Storage.getNativeThumbnailUrl(source) : null;

  useEffect(() => {
    if (!remoteUrl || visible || !frame.current) return;
    if (!('IntersectionObserver' in window)) {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '150px' });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, [remoteUrl, visible]);

  useEffect(() => {
    if (!remoteUrl || !visible || !source) return;
    const request = new AbortController();
    let objectUrl: string | undefined;
    r2Storage.fetchNativeThumbnail(source, request.signal).then(blob => {
      if (request.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setPrivateImage({ source, url: objectUrl });
    }).catch(() => {
      if (!request.signal.aborted) setIndex(current => current === index ? current + 1 : current);
    });
    return () => {
      request.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [index, remoteUrl, source, visible]);

  const src = remoteUrl ? (privateImage?.source === source ? privateImage?.url : undefined) : source;
  return <span ref={frame} className="absolute inset-0 grid place-items-center bg-[#282338]">
    {src ? <img key={src} src={src} alt="" loading="lazy" decoding="async"
      className="absolute inset-0 size-full object-cover"
      onError={() => setIndex(current => current === index ? current + 1 : current)} />
      : <ImageIcon aria-hidden="true" className="size-7 text-violet-300" />}
  </span>;
}

function noteTileColor(id: string) {
  let index = 0;
  for (const character of id) index = (index * 31 + character.charCodeAt(0)) % tileColors.length;
  return tileColors[index];
}

export interface GalleryPosition {
  searchQuery: string;
  filterType: string;
  selectedTag: string | null;
  notebookFilterId: string;
  sortBy: SortOption;
  viewMode: ViewModeOption;
  scrollTop: number;
}

interface NotebookNotesGridProps {
  position?: GalleryPosition;
  onRestorePoint?: (position: GalleryPosition) => void;
  sharedNoteId?: string | null;
  notebook: AppNotebook | null; // null if viewing "Todas las notas" or "Favoritos"
  isFavoritesView?: boolean;
  notes: AppNote[];
  notebooks: AppNotebook[];
  onBackToNotebooks: () => void;
  onOpenNote: (note: AppNote, tile?: HTMLElement) => void;
  onCreateNote: (initialData?: Partial<AppNote>) => Promise<void>;
  onDuplicateNote: (noteId: string) => Promise<void>;
  onDeleteNote: (noteId: string) => Promise<void>;
  onMoveNote: (noteId: string, targetNotebookId: string) => Promise<void>;
  onToggleFavorite: (note: AppNote) => Promise<void>;
  onTogglePin?: (note: AppNote) => Promise<void>;
  onNewTask?: (initialData?: Partial<AppTask>) => void;
  onNewCanvas?: (notebookId?: string) => Promise<void>;
}

export const NotebookNotesGrid: React.FC<NotebookNotesGridProps> = ({
  notebook,
  position,
  onRestorePoint,
  sharedNoteId,
  isFavoritesView = false,
  notes,
  notebooks,
  onBackToNotebooks,
  onOpenNote,
  onCreateNote,
  onDuplicateNote,
  onDeleteNote,
  onMoveNote,
  onToggleFavorite,
  onTogglePin,
  onNewTask,
  onNewCanvas
}) => {
  const [searchQuery, setSearchQuery] = useState(position?.searchQuery ?? '');
  const [filterType, setFilterType] = useState(position?.filterType ?? 'all');
  const [selectedTag, setSelectedTag] = useState(position?.selectedTag ?? null);
  const [notebookFilterId, setNotebookFilterId] = useState(position?.notebookFilterId ?? 'all');
  const [sortBy, setSortBy] = useState<SortOption>(position?.sortBy ?? 'recent');
  const [viewMode, setViewMode] = useState<ViewModeOption>(position?.viewMode ?? 'grid');
  const galleryScroll = useRef<HTMLDivElement>(null);
  const initialScroll = useRef(position?.scrollTop ?? 0);
  useLayoutEffect(() => {
    if (galleryScroll.current) galleryScroll.current.scrollTop = initialScroll.current;
  }, []);

  // Modals
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [isUploadingImageNote, setIsUploadingImageNote] = useState(false);
  const [isUploadingFileNote, setIsUploadingFileNote] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [movingNote, setMovingNote] = useState<AppNote | null>(null);
  const [unlockTargetNote, setUnlockTargetNote] = useState<AppNote | null>(null);
  const [activeMenuNoteId, setActiveMenuNoteId] = useState<string | null>(null);
  const [isMobileQuickMenuOpen, setIsMobileQuickMenuOpen] = useState(false);
  const [playingNoteId, setPlayingNoteId] = useState<string | null>(null);
  const [audioError, setAudioError] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioRequest = useRef<AbortController | null>(null);
  const audioObjectUrl = useRef<string | null>(null);

  function clearAudioPreview() {
    audioRequest.current?.abort();
    audioRequest.current = null;
    audioRef.current?.pause();
    audioRef.current = null;
    if (audioObjectUrl.current) URL.revokeObjectURL(audioObjectUrl.current);
    audioObjectUrl.current = null;
  }

  useEffect(() => () => clearAudioPreview(), []);

  const toggleAudioPreview = async (note: AppNote) => {
    if (note.is_locked || !note.audio_url) return;
    clearAudioPreview();
    setPlayingNoteId(null);
    setAudioError('');
    if (playingNoteId === note.id) return;
    const request = new AbortController();
    audioRequest.current = request;
    const resetPlayback = () => {
      if (audioRequest.current !== request) return;
      clearAudioPreview();
      setPlayingNoteId(null);
    };

    try {
      let source = note.audio_url;
      if (r2Storage.isPrivateAudio(source)) {
        const resolved = await r2Storage.resolvePrivateAudio(source, request.signal);
        if (request.signal.aborted) {
          if (resolved.temporary) URL.revokeObjectURL(resolved.url);
          return;
        }
        source = resolved.url;
        if (resolved.temporary) audioObjectUrl.current = source;
      }
      const audio = new Audio(source);
      audioRef.current = audio;
      audio.addEventListener('ended', resetPlayback, { once: true });
      audio.addEventListener('error', () => {
        if (request.signal.aborted) return;
        setAudioError('No se pudo reproducir el audio.');
        resetPlayback();
      }, { once: true });
      await audio.play();
      if (!request.signal.aborted) setPlayingNoteId(note.id);
    } catch {
      if (request.signal.aborted) return;
      setAudioError('No se pudo reproducir el audio.');
      resetPlayback();
    }
  };

  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const handleNoteCardClick = (noteItem: AppNote, tile?: HTMLElement) => {
    setActiveMenuNoteId(null);
    if (noteItem.is_locked && noteItem.password_hash && !isNoteUnlocked(noteItem.id)) {
      setUnlockTargetNote(noteItem);
      return;
    }
    onRestorePoint?.({ searchQuery, filterType, selectedTag, notebookFilterId, sortBy, viewMode, scrollTop: galleryScroll.current?.scrollTop ?? 0 });
    onOpenNote(noteItem, tile);
  };

  // Extract task items from note HTML content
  const extractTaskList = (html: string): { total: number; completed: number; items: { text: string; checked: boolean }[] } => {
    if (!html) return { total: 0, completed: 0, items: [] };
    const items: { text: string; checked: boolean }[] = [];
    
    const regex = /<li[^>]*data-type="taskItem"[^>]*data-checked="(true|false)"[^>]*>([\s\S]*?)<\/li>/gi;
    let match;
    while ((match = regex.exec(html)) !== null) {
      const checked = match[1] === 'true';
      const innerHtml = match[2];
      const text = innerHtml.replace(/<label[\s\S]*?<\/label>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (text || checked) items.push({ text: text || 'Tarea sin texto', checked });
    }

    if (items.length === 0 && (html.includes('type="checkbox"') || html.includes('data-checked='))) {
      const fallbackRegex = /<li[^>]*>[\s\S]*?<input[^>]*type="checkbox"([^>]*)>([\s\S]*?)<\/li>/gi;
      let fbMatch;
      while ((fbMatch = fallbackRegex.exec(html)) !== null) {
        const isChecked = fbMatch[1].includes('checked');
        const text = fbMatch[2].replace(/<[^>]+>/g, ' ').trim();
        if (text || isChecked) items.push({ text: text || 'Tarea', checked: isChecked });
      }
    }

    const completed = items.filter(i => i.checked).length;
    return { total: items.length, completed, items };
  };

  const isTaskNote = (n: AppNote): boolean => {
    if (n.note_type === 'tasks') return true;
    if (n.content && (n.content.includes('data-type="taskList"') || n.content.includes('data-type="taskItem"'))) {
      return true;
    }
    return false;
  };

  // Base notes for current notebook view
  const baseNotes = useMemo(() => {
    return notes.filter(n => {
      if (notebook && n.notebook_id !== notebook.id) return false;
      if (isFavoritesView && !n.is_favorite) return false;
      if (n.is_archived) return false;
      return true;
    });
  }, [notes, notebook, isFavoritesView]);

  const linkPreviews = useMemo(() => {
    const urls = new Map<string, URL>();
    for (const note of baseNotes) {
      if (note.is_locked || note.note_type === 'file') continue;
      const url = previewUrl(note);
      if (url) urls.set(note.id, url);
    }
    return urls;
  }, [baseNotes]);

  // Extract all distinct tags in current notebook notes
  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const note of baseNotes) {
      if (note.tags && Array.isArray(note.tags)) {
        for (const t of note.tags) {
          if (t.trim()) set.add(t.trim());
        }
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));
  }, [baseNotes]);

  // Counts for tabs
  const counts = useMemo(() => ({
    all: baseNotes.length,
    favorites: baseNotes.filter(n => n.is_favorite).length,
    audio: baseNotes.filter(n => n.note_type === 'audio' || Boolean(n.audio_url)).length,
    images: baseNotes.filter(n => n.note_type === 'image' || Boolean(n.thumbnail_url) || Boolean(n.content && n.content.includes('<img'))).length,
    tasks: baseNotes.filter(n => isTaskNote(n)).length,
    links: baseNotes.filter(n => n.note_type === 'link' || linkPreviews.has(n.id)).length,
    files: baseNotes.filter(n => n.note_type === 'file').length,
  }), [baseNotes, linkPreviews]);

  const notebookCounts = useMemo(() => {
    const result = new Map<string, number>();
    for (const note of baseNotes) {
      const id = note.notebook_id || 'unassigned';
      result.set(id, (result.get(id) || 0) + 1);
    }
    return result;
  }, [baseNotes]);
  const notebookNames = useMemo(() => new Map(notebooks.map(item => [item.id, item.name])), [notebooks]);
  const showNotebookFilter = !notebook && !isFavoritesView;

  // Filtered & Sorted notes
  const processedNotes = useMemo(() => {
    const terms = searchableText(searchQuery).trim().split(/\s+/).filter(Boolean);
    const list = baseNotes.filter(n => {
      if (showNotebookFilter && notebookFilterId !== 'all') {
        if (notebookFilterId === 'unassigned' ? Boolean(n.notebook_id) : n.notebook_id !== notebookFilterId) return false;
      }
      if (filterType === 'favorites' && !n.is_favorite) return false;
      if (filterType === 'images') {
        const hasImg = n.note_type === 'image' || Boolean(n.thumbnail_url) || Boolean(n.content && n.content.includes('<img'));
        if (!hasImg) return false;
      }
      if (filterType === 'audio') {
        const isVoice = n.note_type === 'audio' || Boolean(n.audio_url);
        if (!isVoice) return false;
      }
      if (filterType === 'tasks') {
        if (!isTaskNote(n)) return false;
      }

      if (selectedTag) {
        if (!n.tags || !n.tags.includes(selectedTag)) return false;
      }

      if (filterType === 'links' && n.note_type !== 'link' && !linkPreviews.has(n.id)) return false;
      if (filterType === 'files' && n.note_type !== 'file') return false;

      if (!terms.length) return true;
      const fields = [n.title, ...(n.tags || [])];
      if (!n.is_locked) {
        fields.push(n.plain_text || htmlText(n.content || ''), n.audio_transcription || '', linkPreviews.get(n.id)?.hostname || '');
      }
      const text = searchableText(fields.join(' '));
      return terms.every(term => text.includes(term));
    });

    return list.sort((a, b) => {
      if (sortBy === 'title_asc') {
        return (a.title || '').localeCompare(b.title || '');
      }
      if (sortBy === 'title_desc') {
        return (b.title || '').localeCompare(a.title || '');
      }
      if (sortBy === 'oldest') {
        return new Date(a.updated_at || a.created_at).getTime() - new Date(b.updated_at || b.created_at).getTime();
      }
      // default: recent
      return new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime();
    });
  }, [baseNotes, filterType, selectedTag, searchQuery, sortBy, linkPreviews, notebookFilterId, showNotebookFilter]);

  const cleanExcerpt = (note: AppNote): string => {
    if (note.is_locked) return '';
    if (note.plain_text) return note.plain_text.slice(0, 180);
    const raw = note.content || '';
    const clean = raw.replace(/<[^>]+>/g, ' ').replace(/[#*`_\[\]]/g, ' ').trim();
    return clean.slice(0, 150);
  };

  // Quick Action Handlers
  const handleCreateTextNote = () => {
    onCreateNote({
      title: 'Nueva Nota',
      note_type: 'text',
      notebook_id: notebook?.id || null,
    });
  };

  const handleCreateTaskListNote = () => {
    onCreateNote({ ...newTaskNote, notebook_id: notebook?.id || null });
  };

  const handleUploadImageNote = async (file: File) => {
    try {
      setIsUploadingImageNote(true);
      const res = await r2Storage.uploadFile(file, 'notes/images');
      const cleanTitle = file.name.replace(/\.[^/.]+$/, '').trim() || 'Imagen';
      const imgHtml = `<p><img loading="lazy" decoding="async" src="${res.url}" alt="${cleanTitle}" /></p><p></p>`;

      await onCreateNote({
        title: cleanTitle,
        note_type: 'image',
        thumbnail_url: res.url,
        content: imgHtml,
        plain_text: '',
        notebook_id: notebook?.id || null
      });
    } catch (err: any) {
      alert('Error al subir imagen para la nota: ' + (err.message || 'Error de red'));
    } finally {
      setIsUploadingImageNote(false);
      if (imageInputRef.current) imageInputRef.current.value = '';
    }
  };

  const handleUploadFileAttachmentNote = async (file: File) => {
    try {
      setIsUploadingFileNote(true);
      const res = await r2Storage.uploadFile(file, 'notes/attachments');
      const cleanTitle = file.name.replace(/\.[^/.]+$/, '').trim() || 'Archivo adjunto';
      const fileHtml = `<p>📎 <a href="${res.url}" target="_blank" rel="noopener noreferrer">${file.name}</a></p><p></p>`;

      await onCreateNote({
        title: cleanTitle,
        note_type: 'file',
        content: fileHtml,
        plain_text: `Archivo: ${file.name}`,
        notebook_id: notebook?.id || null
      });
    } catch (err: any) {
      alert('Error al subir archivo: ' + (err.message || 'Error de red'));
    } finally {
      setIsUploadingFileNote(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateCanvas = () => {
    if (onNewCanvas) {
      onNewCanvas(notebook?.id);
    }
  };

  const handleCreateTask = () => {
    if (onNewTask) {
      onNewTask();
    }
  };

  // Drag and drop files from desktop directly into notebook
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingOver(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
  };

  const handleDropFiles = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    const files = Array.from(e.dataTransfer.files);

    for (const file of files) {
      try {
        const isImg = file.type.startsWith('image/');
        const res = await r2Storage.uploadFile(file, isImg ? 'notes/images' : 'notes/files');
        const cleanTitle = file.name.replace(/\.[^/.]+$/, '').trim() || (isImg ? 'Imagen' : 'Archivo');
        
        await onCreateNote({
          title: cleanTitle,
          note_type: isImg ? 'image' : 'file',
          thumbnail_url: isImg ? res.url : undefined,
          content: isImg ? `<p><img loading="lazy" decoding="async" src="${res.url}" alt="${cleanTitle}" /></p><p></p>` : `<p>📎 <a href="${res.url}">${file.name}</a></p>`,
          plain_text: '',
          notebook_id: notebook?.id || null
        });
      } catch (err: any) {
        console.error('Error subiendo archivo arrastrado:', err);
        alert(`Error al subir ${file.name}: ` + (err.message || 'Error de conexión'));
      }
    }
  };

  const notebookCoverPreset = notebook ? getCoverById(notebook.cover_url) : null;

  return (
    <div 
      onClick={() => setActiveMenuNoteId(null)}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDropFiles}
      className="flex-1 flex flex-col h-screen bg-[#14141e] overflow-hidden relative select-none notes-workspace"
    >
      {/* Hidden File Inputs for quick creation */}
      <input
        type="file"
        ref={imageInputRef}
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files[0]) {
            handleUploadImageNote(e.target.files[0]);
          }
        }}
      />
      <input
        type="file"
        ref={fileInputRef}
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files[0]) {
            handleUploadFileAttachmentNote(e.target.files[0]);
          }
        }}
      />

      {/* Drag & Drop Visual Indicator */}
      {isDraggingOver && (
        <div className="absolute inset-0 z-50 bg-blue-600/15 backdrop-blur-sm border-2 border-dashed border-blue-400 flex flex-col items-center justify-center pointer-events-none animate-fadeIn">
          <Upload className="w-10 h-10 text-blue-400 animate-pulse mb-2" />
          <p className="text-sm font-bold text-white">Suelta tus archivos para crear notas automáticamente</p>
          <p className="text-xs text-blue-200">En el cuaderno: {notebook?.name || 'General'}</p>
        </div>
      )}

      {/* Top Header */}
      <div className="px-4 sm:px-8 py-4 sm:py-6 pt-[max(1rem,env(safe-area-inset-top,0px))] border-b border-[#252538] bg-[#12121b] flex items-center justify-between flex-wrap gap-4 shadow-sm">
        <div className="flex items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
          <button
            onClick={onBackToNotebooks}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold text-gray-300 hover:text-white bg-[#1c1c28] hover:bg-[#252538] border border-[#2c2c40] transition flex-shrink-0"
            title="Volver a la biblioteca de cuadernos"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Cuadernos</span>
          </button>

          {/* Notebook Title & Badge */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            {notebook ? (
              <div 
                className="w-6 h-8 sm:w-7 sm:h-9 rounded-md shadow-sm border border-white/20 flex-shrink-0 overflow-hidden"
                style={{ 
                  backgroundColor: notebook.color || '#3b82f6',
                  backgroundImage: notebookCoverPreset?.patternSvg 
                }}
              >
                {notebook.cover_type === 'custom' && notebook.cover_url && (
                  <img loading="lazy" decoding="async" src={notebook.cover_url} alt="" className="w-full h-full object-cover" />
                )}
              </div>
            ) : isFavoritesView ? (
              <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400 flex-shrink-0">
                <Star className="w-4 h-4 fill-amber-400" />
              </div>
            ) : (
              <div className="w-7 h-7 rounded-lg bg-blue-500/20 border border-blue-500/30 flex items-center justify-center text-blue-400 flex-shrink-0">
                <Book className="w-4 h-4" />
              </div>
            )}

            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2 truncate">
                <span className="truncate">
                  {notebook ? notebook.name : isFavoritesView ? 'Notas Favoritas' : 'Todas las Notas'}
                </span>
                <span className="text-[11px] font-mono font-normal text-gray-400 flex-shrink-0">
                  ({processedNotes.length})
                </span>
              </h2>
              {notebook?.description && (
                <p className="text-[11px] text-gray-400 truncate max-w-md hidden sm:block">
                  {notebook.description}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Controls: Search, Sort & View Mode */}
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto justify-between sm:justify-end">
          {/* Search */}
          <div className="relative flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-2.5" />
            <input
              type="search"
              aria-label="Buscar notas"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'Escape' && searchQuery) {
                  event.stopPropagation();
                  setSearchQuery('');
                }
                if (event.key === 'Enter' && searchQuery.trim() && processedNotes[0]) {
                  event.preventDefault();
                  handleNoteCardClick(processedNotes[0]);
                }
              }}
              placeholder="Buscar notas…"
              className="pl-9 pr-8 py-2.5 bg-[#1a1a28] border border-[#343449] rounded-xl text-sm text-white placeholder-gray-500 outline-none w-full sm:w-64 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 transition"
            />
          </div>

          {showNotebookFilter && (
            <label className="flex min-w-0 items-center gap-1.5 rounded-xl border border-[#2c2c40] bg-[#1a1a28] px-2.5 py-2 text-xs text-gray-300">
              <Book aria-hidden="true" className="size-3.5 shrink-0 text-gray-400" />
              <span className="sr-only">Filtrar por cuaderno</span>
              <select
                aria-label="Filtrar por cuaderno"
                value={notebookFilterId}
                onChange={event => setNotebookFilterId(event.target.value)}
                className="max-w-40 min-w-0 bg-transparent text-xs text-gray-200 outline-none"
              >
                <option value="all" className="bg-[#1a1a28] text-white">Todos los cuadernos ({baseNotes.length})</option>
                <option value="unassigned" className="bg-[#1a1a28] text-white">Sin cuaderno ({notebookCounts.get('unassigned') || 0})</option>
                {notebooks.filter(item => !item.is_archived).slice().sort((a, b) => a.name.localeCompare(b.name, 'es'))
                  .map(item => (
                    <option key={item.id} value={item.id} className="bg-[#1a1a28] text-white">
                      {item.name} ({notebookCounts.get(item.id) || 0})
                    </option>
                  ))}
              </select>
            </label>
          )}

          {/* Sort Selector */}
          <div className="flex items-center gap-1 bg-[#1a1a28] border border-[#2c2c40] rounded-xl px-2 py-1 text-xs text-gray-300">
            <ArrowUpDown className="w-3.5 h-3.5 text-gray-400" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="bg-transparent border-none text-xs text-gray-200 outline-none cursor-pointer pr-1"
            >
              <option value="recent" className="bg-[#1a1a28] text-white">Más recientes</option>
              <option value="oldest" className="bg-[#1a1a28] text-white">Más antiguas</option>
              <option value="title_asc" className="bg-[#1a1a28] text-white">Título (A-Z)</option>
              <option value="title_desc" className="bg-[#1a1a28] text-white">Título (Z-A)</option>
            </select>
          </div>

          {/* Grid / List View Toggle */}
          <div className="flex items-center bg-[#1a1a28] border border-[#2c2c40] rounded-xl p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              className={`p-1.5 rounded-lg transition ${
                viewMode === 'grid' ? 'bg-blue-600 text-white shadow-sm' : 'text-gray-400 hover:text-white'
              }`}
              title="Vista de cuadrícula"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`p-1.5 rounded-lg transition ${
                viewMode === 'list' ? 'bg-blue-600 text-white shadow-sm' : 'text-gray-400 hover:text-white'
              }`}
              title="Vista de lista"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Mobile Quick Action Menu Toggle */}
          <button
            type="button"
            onClick={() => setIsMobileQuickMenuOpen(!isMobileQuickMenuOpen)}
            className="md:hidden flex items-center gap-1 px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold shadow-md shadow-blue-900/30"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Crear</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs & Tags Bar */}
      <div className="px-4 sm:px-8 py-2 bg-[#12121a] border-b border-[#222232] flex flex-wrap items-center justify-between text-xs gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-1">
          <button
            onClick={() => { setFilterType('all'); setSelectedTag(null); }}
            className={`px-2.5 sm:px-3 py-1 rounded-lg font-medium transition flex items-center gap-1.5 ${
              filterType === 'all' && !selectedTag ? 'bg-[#252538] text-white' : 'text-gray-400 hover:text-white'
            }`}
          >
            <span>Todas</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-full bg-black/40 text-gray-300">{counts.all}</span>
          </button>
          <button
            onClick={() => { setFilterType('favorites'); setSelectedTag(null); }}
            className={`px-2.5 sm:px-3 py-1 rounded-lg font-medium transition flex items-center gap-1.5 ${
              filterType === 'favorites' ? 'bg-amber-500/20 text-amber-300' : 'text-gray-400 hover:text-white'
            }`}
          >
            <Star className="w-3 h-3 text-amber-400" />
            <span>Favoritas</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-full bg-black/40 text-amber-300">{counts.favorites}</span>
          </button>
          <button
            onClick={() => { setFilterType('audio'); setSelectedTag(null); }}
            className={`px-2.5 sm:px-3 py-1 rounded-lg font-medium transition flex items-center gap-1.5 ${
              filterType === 'audio' ? 'bg-red-500/20 text-red-300' : 'text-gray-400 hover:text-white'
            }`}
          >
            <Mic className="w-3 h-3 text-red-400" />
            <span>Audio</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-full bg-black/40 text-red-300">{counts.audio}</span>
          </button>
          <button
            onClick={() => { setFilterType('images'); setSelectedTag(null); }}
            className={`px-2.5 sm:px-3 py-1 rounded-lg font-medium transition flex items-center gap-1.5 ${
              filterType === 'images' ? 'bg-blue-500/20 text-blue-300' : 'text-gray-400 hover:text-white'
            }`}
          >
            <ImageIcon className="w-3 h-3 text-blue-400" />
            <span>Imágenes</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-full bg-black/40 text-blue-300">{counts.images}</span>
          </button>
          <button
            onClick={() => { setFilterType('tasks'); setSelectedTag(null); }}
            className={`px-2.5 sm:px-3 py-1 rounded-lg font-medium transition flex items-center gap-1.5 ${
              filterType === 'tasks' ? 'bg-emerald-500/20 text-emerald-300' : 'text-gray-400 hover:text-white'
            }`}
          >
            <CheckSquare className="w-3 h-3 text-emerald-400" />
            <span>Tareas</span>
            <span className="font-mono text-[10px] px-1.5 py-0.2 rounded-full bg-black/40 text-emerald-300">{counts.tasks}</span>
          </button>

          {([
            ['links', 'Enlaces', Link2, counts.links],
            ['files', 'Archivos', Paperclip, counts.files],
          ] as const).map(([type, label, Icon, count]) => (
            <button key={type} type="button" onClick={() => { setFilterType(type); setSelectedTag(null); }}
              aria-pressed={filterType === type}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium ${filterType === type ? 'bg-indigo-500/20 text-indigo-200' : 'text-gray-400 hover:text-white'}`}>
              <Icon className="size-3" />{label}
              <span className="rounded-full bg-black/40 px-1.5 text-[10px] text-gray-300">{count}</span>
            </button>
          ))}

          {/* Tags Chips if available */}
          {availableTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 border-l border-[#26263a] pl-2">
              {availableTags.slice(0, 5).map(tag => (
                <button
                  key={tag}
                  onClick={() => setSelectedTag(selectedTag === tag ? null : tag)}
                  aria-pressed={selectedTag === tag}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono transition ${
                    selectedTag === tag 
                      ? 'bg-blue-600 text-white font-bold' 
                      : 'bg-[#181824] text-gray-400 hover:text-gray-200 border border-[#2b2b3d]'
                  }`}
                >
                  #{tag}
                </button>
              ))}
              {availableTags.length > 5 && (
                <select
                  aria-label="Más etiquetas"
                  value={selectedTag && !availableTags.slice(0, 5).includes(selectedTag) ? selectedTag : ''}
                  onChange={event => setSelectedTag(event.target.value || null)}
                  className="max-w-32 rounded-full border border-[#2b2b3d] bg-[#181824] px-2 py-0.5 text-[10px] text-gray-300 outline-none focus:border-blue-500"
                >
                  <option value="" className="bg-[#181824]">Más etiquetas…</option>
                  {availableTags.slice(5).map(tag => (
                    <option key={tag} value={tag} className="bg-[#181824]">#{tag}</option>
                  ))}
                </select>
              )}
            </div>
          )}
        </div>

        <span aria-live="polite" className="text-gray-400 text-[11px] ml-2 flex-shrink-0">
          {processedNotes.length} {processedNotes.length === 1 ? 'nota' : 'notas'}
        </span>
      </div>

      {/* Main Workspace Layout: Desktop Vertical Actions Sidebar + Content Area */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* DESKTOP VERTICAL QUICK CREATION BAR (Inspired by user request) */}
        <div className="hidden md:flex flex-col items-center justify-between py-5 px-2 bg-[#12121a] border-r border-[#222232] w-14 z-20 flex-shrink-0">
          <div className="flex flex-col items-center gap-2.5">
            {/* New Note */}
            <button
              type="button"
              onClick={handleCreateTextNote}
              className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white shadow-md shadow-blue-900/30 transition transform hover:scale-105"
              title="Nueva Nota de texto enriquecido"
              aria-label="Nueva Nota"
            >
              <FileText className="w-4 h-4" />
            </button>

            {/* New Task */}
            <button
              type="button"
              onClick={handleCreateTask}
              className="p-2.5 rounded-xl bg-[#1a1a28] hover:bg-[#252538] text-emerald-400 hover:text-emerald-300 border border-[#2c2c40] transition transform hover:scale-105"
              title="Nueva Tarea para gestionar"
              aria-label="Nueva Tarea"
            >
              <CheckSquare className="w-4 h-4" />
            </button>

            {/* New Task List / Checklist Note */}
            <button
              type="button"
              onClick={handleCreateTaskListNote}
              className="p-2.5 rounded-xl bg-[#1a1a28] hover:bg-[#252538] text-teal-400 hover:text-teal-300 border border-[#2c2c40] transition transform hover:scale-105"
              title="Nota con Checklist / Lista de tareas interactiva"
              aria-label="Nueva Lista de Tareas"
            >
              <CheckSquare className="w-4 h-4" />
            </button>

            {/* Add Image */}
            <button
              type="button"
              disabled={isUploadingImageNote}
              onClick={() => imageInputRef.current?.click()}
              className="p-2.5 rounded-xl bg-[#1a1a28] hover:bg-[#252538] text-blue-400 hover:text-blue-300 border border-[#2c2c40] transition transform hover:scale-105 disabled:opacity-50"
              title="Añadir Imagen (sube a R2)"
              aria-label="Añadir Imagen"
            >
              <ImageIcon className={`w-4 h-4 ${isUploadingImageNote ? 'animate-spin' : ''}`} />
            </button>

            {/* Attach File */}
            <button
              type="button"
              disabled={isUploadingFileNote}
              onClick={() => fileInputRef.current?.click()}
              className="p-2.5 rounded-xl bg-[#1a1a28] hover:bg-[#252538] text-purple-400 hover:text-purple-300 border border-[#2c2c40] transition transform hover:scale-105 disabled:opacity-50"
              title="Adjuntar Archivo o Documento a este cuaderno"
              aria-label="Adjuntar Archivo"
            >
              {isUploadingFileNote ? (
                <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
              ) : (
                <Paperclip className="w-4 h-4" />
              )}
            </button>

            {/* New Drawing / Canvas */}
            <button
              type="button"
              onClick={handleCreateCanvas}
              className="p-2.5 rounded-xl bg-[#1a1a28] hover:bg-[#252538] text-amber-400 hover:text-amber-300 border border-[#2c2c40] transition transform hover:scale-105"
              title="Nuevo Dibujo / Lienzo visual (Excalidraw)"
              aria-label="Nuevo Dibujo"
            >
              <Palette className="w-4 h-4" />
            </button>

            {/* New Voice Note */}
            <button
              type="button"
              onClick={() => setIsVoiceModalOpen(true)}
              className="p-2.5 rounded-xl bg-[#1a1a28] hover:bg-[#252538] text-red-400 hover:text-red-300 border border-[#2c2c40] transition transform hover:scale-105"
              title="Nueva Nota de Voz con transcripción automática"
              aria-label="Nueva Nota de Voz"
            >
              <Mic className="w-4 h-4" />
            </button>
          </div>

          {/* Discrete bottom icon */}
          <div className="text-gray-600 text-[10px] font-mono">
            <span>SC</span>
          </div>
        </div>

        {/* MOBILE POPUP QUICK ACTIONS DIAL (Does not overlap bottom nav) */}
        {isMobileQuickMenuOpen && (
          <div 
            onClick={() => setIsMobileQuickMenuOpen(false)}
            className="md:hidden fixed inset-0 z-40 bg-black/60 backdrop-blur-sm flex flex-col justify-end p-4 pb-20 animate-in fade-in"
          >
            <div 
              onClick={(e) => e.stopPropagation()}
              className="bg-[#181826] border border-[#2d2d42] rounded-2xl p-4 shadow-2xl space-y-2 animate-in slide-in-from-bottom-5"
            >
              <div className="flex items-center justify-between pb-2 border-b border-[#252538]">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Plus className="w-4 h-4 text-blue-400" />
                  <span>Crear en {notebook?.name || 'este cuaderno'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsMobileQuickMenuOpen(false)}
                  className="p-1 rounded-lg text-gray-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => { setIsMobileQuickMenuOpen(false); handleCreateTextNote(); }}
                  className="p-2.5 rounded-xl bg-[#202030] hover:bg-blue-600 text-white flex items-center gap-2 transition"
                >
                  <FileText className="w-4 h-4 text-blue-400" />
                  <span>Nueva Nota</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setIsMobileQuickMenuOpen(false); handleCreateTask(); }}
                  className="p-2.5 rounded-xl bg-[#202030] hover:bg-emerald-600 text-white flex items-center gap-2 transition"
                >
                  <CheckSquare className="w-4 h-4 text-emerald-400" />
                  <span>Nueva Tarea</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setIsMobileQuickMenuOpen(false); handleCreateTaskListNote(); }}
                  className="p-2.5 rounded-xl bg-[#202030] hover:bg-teal-600 text-white flex items-center gap-2 transition"
                >
                  <CheckSquare className="w-4 h-4 text-teal-400" />
                  <span>Lista Tareas</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setIsMobileQuickMenuOpen(false); imageInputRef.current?.click(); }}
                  className="p-2.5 rounded-xl bg-[#202030] hover:bg-blue-600 text-white flex items-center gap-2 transition"
                >
                  <ImageIcon className="w-4 h-4 text-blue-400" />
                  <span>Añadir Imagen</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setIsMobileQuickMenuOpen(false); fileInputRef.current?.click(); }}
                  className="p-2.5 rounded-xl bg-[#202030] hover:bg-purple-600 text-white flex items-center gap-2 transition"
                >
                  <Paperclip className="w-4 h-4 text-purple-400" />
                  <span>Adjuntar Archivo</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setIsMobileQuickMenuOpen(false); handleCreateCanvas(); }}
                  className="p-2.5 rounded-xl bg-[#202030] hover:bg-amber-600 text-white flex items-center gap-2 transition"
                >
                  <Palette className="w-4 h-4 text-amber-400" />
                  <span>Nuevo Dibujo</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setIsMobileQuickMenuOpen(false); setIsVoiceModalOpen(true); }}
                  className="p-2.5 rounded-xl bg-[#202030] hover:bg-red-600 text-white flex items-center gap-2 transition col-span-2 justify-center"
                >
                  <Mic className="w-4 h-4 text-red-400" />
                  <span>Grabar Nota de Voz</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* CONTENT AREA: Grid or List */}
        <div ref={galleryScroll} className="flex-1 min-w-0 overflow-y-auto p-3 sm:p-6 lg:p-8">
          {audioError && <p role="alert" className="mb-3 text-sm text-red-300">{audioError}</p>}
          {processedNotes.length === 0 && (searchQuery.trim() || filterType !== 'all' || selectedTag) ? (
            <div className="mx-auto max-w-md py-12 text-center">
              <p className="text-sm font-semibold text-gray-200">No se encontraron notas.</p>
              <button type="button" className="mt-3 rounded-lg px-3 py-2 text-sm text-indigo-300 hover:bg-indigo-500/10"
                onClick={() => { setSearchQuery(''); setFilterType('all'); setSelectedTag(null); setNotebookFilterId('all'); }}>
                Limpiar búsqueda y filtros
              </button>
            </div>
          ) : processedNotes.length === 0 ? (
            <div className="text-center py-20 border border-dashed border-[#262638] rounded-2xl max-w-md mx-auto p-8 space-y-3">
              <div className="w-12 h-12 rounded-xl bg-[#1a1a26] text-blue-400 flex items-center justify-center mx-auto">
                <FileText className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-white">
                {isFavoritesView ? 'No hay notas favoritas todavía' : 'No hay notas en este cuaderno'}
              </h3>
              <p className="text-xs text-gray-400">
                {isFavoritesView 
                  ? 'Marca con una estrella las notas que quieras tener a mano y aparecerán aquí.' 
                  : 'Crea tu primera nota, graba un audio, añade una lista de tareas o arrastra imágenes directamente.'}
              </p>
              {!isFavoritesView && (
                <button
                  onClick={handleCreateTextNote}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-medium transition"
                >
                  Crear Primera Nota
                </button>
              )}
            </div>
          ) : viewMode === 'grid' ? (
            <div className="mx-auto grid max-w-[132rem] grid-cols-[repeat(auto-fill,minmax(min(100%,9.25rem),1fr))] gap-4 sm:grid-cols-[repeat(auto-fill,minmax(min(100%,12.5rem),1fr))] sm:gap-6 lg:grid-cols-[repeat(auto-fill,minmax(min(100%,13rem),1fr))] lg:gap-7">
              {processedNotes.map(noteItem => {
                const locked = Boolean(noteItem.is_locked);
                const color = locked ? null : getNoteColor(noteItem);
                const customText = color ? noteColorText(color) : undefined;
                const voice = !locked && (noteItem.note_type === 'audio' || Boolean(noteItem.audio_url));
                const tasks = !locked && isTaskNote(noteItem) ? extractTaskList(noteItem.content || '') : null;
                const url = locked ? undefined : linkPreviews.get(noteItem.id);
                const link = !locked && (noteItem.note_type === 'link' || Boolean(url));
                const file = !locked && noteItem.note_type === 'file';
                const imageSources = voice || tasks ? [] : noteImageSources(noteItem);
                const image = imageSources.length > 0;
                const title = noteItem.title || 'Sin título';
                const updated = new Date(noteItem.updated_at || noteItem.created_at);
                const date = Number.isNaN(updated.getTime()) ? '' : tileDate.format(updated);
                const isMenuOpen = activeMenuNoteId === noteItem.id;
                const playing = playingNoteId === noteItem.id;
                const excerpt = cleanExcerpt(noteItem);
                const Icon = locked ? Lock : voice ? Volume2 : image ? ImageIcon : tasks ? CheckSquare : link ? Link2 : file ? Paperclip : FileText;

                return (
                  <article key={noteItem.id}
                    className={`group relative isolate aspect-square min-w-0 rounded-xl ${isMenuOpen ? 'z-30' : ''} ${locked ? 'bg-[#252539]' : color ? '' : noteTileColor(noteItem.id)}`}
                    style={{
                      backgroundColor: color ?? undefined,
                      viewTransitionName: sharedNoteId === noteItem.id ? 'konnect-note-shared' : undefined,
                    }}>
                    <button type="button" aria-label={`Abrir nota: ${title}`} title={title}
                      onClick={event => handleNoteCardClick(noteItem, event.currentTarget.closest('article') ?? undefined)}
                      style={color ? { borderColor: color, color: image ? undefined : customText } : undefined}
                      className={`absolute inset-0 flex w-full flex-col overflow-hidden rounded-xl border border-black/15 px-2.5 pb-2 pt-10 text-left sm:px-3.5 sm:pb-3 sm:pt-12 shadow-sm ring-offset-2 ring-offset-[#14141e] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 group-hover:shadow-lg ${image || locked ? 'text-white' : 'text-[#242036]'}`}>
                      {image && (
                        <>
                          <NoteThumbnail key={JSON.stringify(imageSources)} sources={imageSources} />
                          <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-t from-black via-black/10 to-black/40" />
                        </>
                      )}
                      {image && <span className="flex-1" />}
                      <span className="relative shrink-0 text-[13px] font-semibold leading-snug line-clamp-2 sm:text-[15px]">{title}</span>
                      {locked ? (
                        <span className="mt-2 text-xs text-gray-300">Nota protegida</span>
                      ) : tasks?.items.length ? (
                        <span className="mt-1 flex min-h-0 flex-col gap-1 overflow-hidden text-[11px]">
                          {tasks.items.slice(0, 4).map((task, index) => (
                            <span key={index} className={`flex items-center gap-1 truncate ${task.checked ? 'line-through opacity-65' : ''}`}>
                              {task.checked ? <CheckSquare className="size-3 shrink-0" /> : <span aria-hidden="true" className="size-3 shrink-0 rounded-sm border border-current" />}
                              <span className="truncate">{task.text}</span>
                            </span>
                          ))}
                        </span>
                      ) : !image && !voice && (link || file) ? (
                        <span className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 overflow-hidden text-xs">
                          <Icon aria-hidden="true" className="size-7 shrink-0 opacity-75" />
                          <span className="w-full truncate text-center">{url?.hostname.replace(/^www\./, '') || (file ? 'Archivo' : 'Enlace')}</span>
                        </span>
                      ) : !image && !voice && excerpt ? (
                        <span className="mt-1 min-h-0 whitespace-pre-line break-words text-xs leading-snug opacity-85 line-clamp-4 sm:text-[13px] sm:line-clamp-5">{excerpt}</span>
                      ) : null}
                      {voice && (
                        <span aria-hidden="true" className="flex min-h-8 flex-1 items-center justify-center gap-0.5 overflow-hidden opacity-30">
                          {waveBars.map((height, index) => (
                            <span key={index} className="w-0.5 shrink-0 rounded-full bg-current" style={{ height: `${height}%`, maxHeight: 40 }} />
                          ))}
                        </span>
                      )}
                      <span className="relative mt-auto flex items-center justify-between gap-1 pt-1 text-[10px] opacity-85 sm:text-[11px]">
                        <span className="truncate">{date}</span>
                        {voice && noteItem.audio_duration ? <span className="shrink-0">{Math.round(noteItem.audio_duration)} s</span> : null}
                      </span>
                    </button>
                    <div aria-hidden="true" className={`pointer-events-none absolute left-2.5 top-2.5 flex items-center gap-1 ${image || locked ? 'text-white' : 'text-[#3f3659]'}`}
                      style={color && !image ? { color: customText } : undefined}>
                      <Icon className="size-4" />
                      {noteItem.is_pinned && <Pin className="size-3 fill-current" />}
                    </div>
                    {voice && noteItem.audio_url && (
                      <button type="button" aria-label={playing ? `Pausar ${title}` : `Reproducir ${title}`}
                        onClick={() => void toggleAudioPreview(noteItem)}
                        className="absolute bottom-6 left-1/2 grid size-10 -translate-x-1/2 place-items-center rounded-full bg-[#28223b] text-white shadow hover:bg-[#413658] focus-visible:ring-2 focus-visible:ring-violet-600">
                        {playing ? <Pause className="size-4 fill-current" /> : <Play className="size-4 fill-current" />}
                      </button>
                    )}
                    <div className="absolute right-1 top-1 flex rounded-lg bg-[#211b35]/85">
                      {/* Favorite Button (Visible and interactive) */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(noteItem);
                        }}
                        className={`grid size-8 place-items-center rounded-lg transition ${
                          noteItem.is_favorite 
                            ? 'text-amber-400' 
                            : 'text-gray-200 hover:text-amber-300'
                        }`}
                        title={noteItem.is_favorite ? 'Quitar de favoritos' : 'Marcar como favorito'}
                        aria-label={noteItem.is_favorite ? 'Quitar de favoritos' : 'Marcar como favorita'}
                        aria-pressed={Boolean(noteItem.is_favorite)}
                      >
                        <Star className={`w-4 h-4 ${noteItem.is_favorite ? 'fill-amber-400' : ''}`} />
                      </button>

                      {/* More Menu Dropdown */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuNoteId(isMenuOpen ? null : noteItem.id);
                          }}
                          className="grid size-8 place-items-center rounded-lg text-gray-200 hover:text-white transition"
                          aria-expanded={isMenuOpen}
                          aria-label="Opciones de nota"
                          title="Opciones de nota"
                        >
                          <MoreVertical className="w-3.5 h-3.5" />
                        </button>

                        {isMenuOpen && (
                          <div 
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-full mt-1 w-40 bg-[#1a1a27] border border-[#2d2d42] rounded-xl shadow-2xl py-1 z-30 text-left text-xs text-gray-200 divide-y divide-[#252538] animate-in fade-in zoom-in-95 duration-100"
                          >
                            <div className="py-1">
                              <button
                                type="button"
                                onClick={() => handleNoteCardClick(noteItem)}
                                className="w-full px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center gap-2 transition"
                              >
                                <FileText className="w-3.5 h-3.5 text-blue-400" />
                                <span>Abrir nota</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuNoteId(null);
                                  setMovingNote(noteItem);
                                }}
                                className="w-full px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center gap-2 transition"
                              >
                                <FolderInput className="w-3.5 h-3.5 text-purple-400" />
                                <span>Mover a cuaderno</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuNoteId(null);
                                  onDuplicateNote(noteItem.id);
                                }}
                                className="w-full px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center gap-2 transition"
                              >
                                <Copy className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Duplicar nota</span>
                              </button>
                            </div>

                            <div className="py-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuNoteId(null);
                                  if (confirm(`¿Eliminar nota "${noteItem.title}"?`)) {
                                    onDeleteNote(noteItem.id);
                                  }
                                }}
                                className="w-full px-3 py-1.5 hover:bg-red-600 hover:text-white text-red-400 flex items-center gap-2 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Eliminar</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            /* 2. LIST VIEW */
            <div className="space-y-2 max-w-5xl mx-auto">
              {processedNotes.map((noteItem) => {
                const excerpt = cleanExcerpt(noteItem);
                const isMenuOpen = activeMenuNoteId === noteItem.id;
                const isTasks = isTaskNote(noteItem);
                const isVoice = noteItem.note_type === 'audio' || !!noteItem.audio_url;

                return (
                  <div
                    key={noteItem.id}
                    onClick={() => handleNoteCardClick(noteItem)}
                    className="p-3 sm:p-4 rounded-xl bg-[#181824] border border-[#2b2b3d] hover:border-blue-500/50 transition flex items-center justify-between gap-3 cursor-pointer group shadow-sm"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {/* Favorite Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(noteItem);
                        }}
                        className={`p-1.5 rounded-lg transition flex-shrink-0 ${
                          noteItem.is_favorite 
                            ? 'text-amber-400' 
                            : 'text-gray-500 hover:text-amber-400'
                        }`}
                        title={noteItem.is_favorite ? 'Quitar de favoritos' : 'Favorita'}
                      >
                        <Star className={`w-4 h-4 ${noteItem.is_favorite ? 'fill-amber-400' : ''}`} />
                      </button>

                      {/* Icon */}
                      <div className="p-2 rounded-lg bg-[#202030] text-gray-300 flex-shrink-0">
                        {isTasks ? (
                          <CheckSquare className="w-4 h-4 text-emerald-400" />
                        ) : isVoice ? (
                          <Mic className="w-4 h-4 text-red-400" />
                        ) : (
                          <FileText className="w-4 h-4 text-blue-400" />
                        )}
                      </div>

                      {/* Title & Preview */}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-semibold text-white group-hover:text-blue-400 transition truncate">
                            {noteItem.title || 'Sin título'}
                          </h4>
                          {noteItem.is_pinned && (
                            <Pin className="w-3 h-3 text-amber-400 fill-amber-400 flex-shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-gray-400 truncate mt-0.5">
                          {noteItem.is_locked ? 'Nota protegida' : excerpt || 'Nota vacía…'}
                        </p>
                        {showNotebookFilter && (
                          <span className="mt-1 inline-flex max-w-full items-center gap-1 rounded-md bg-[#202030] px-1.5 py-0.5 text-[10px] text-gray-400">
                            <Book aria-hidden="true" className="size-3 shrink-0" />
                            <span className="truncate">{notebookNames.get(noteItem.notebook_id || '') || 'Sin cuaderno'}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Metadata & Menu */}
                    <div className="flex items-center gap-3 flex-shrink-0">
                      {/* Tags */}
                      <div className="hidden sm:flex items-center gap-1 font-mono text-[10px] text-gray-400">
                        {(noteItem.tags || []).slice(0, 2).map((t, idx) => (
                          <span key={idx} className="px-1.5 py-0.5 rounded bg-[#1e1e2d] border border-[#2c2c3e]">
                            #{t}
                          </span>
                        ))}
                      </div>

                      {/* Date */}
                      <span className="text-[11px] font-mono text-gray-400 hidden xs:inline">
                        {new Date(noteItem.updated_at || noteItem.created_at).toLocaleDateString()}
                      </span>

                      {/* Actions Menu */}
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuNoteId(isMenuOpen ? null : noteItem.id);
                          }}
                          className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-[#20202e] transition"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {isMenuOpen && (
                          <div 
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-full mt-1 w-44 bg-[#1a1a27] border border-[#2d2d42] rounded-xl shadow-2xl py-1 z-30 text-left text-xs text-gray-200 divide-y divide-[#252538] animate-in fade-in zoom-in-95 duration-100"
                          >
                            <div className="py-1">
                              <button
                                type="button"
                                onClick={() => handleNoteCardClick(noteItem)}
                                className="w-full px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center gap-2 transition"
                              >
                                <FileText className="w-3.5 h-3.5 text-blue-400" />
                                <span>Abrir nota</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuNoteId(null);
                                  setMovingNote(noteItem);
                                }}
                                className="w-full px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center gap-2 transition"
                              >
                                <FolderInput className="w-3.5 h-3.5 text-purple-400" />
                                <span>Mover a cuaderno</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuNoteId(null);
                                  onDuplicateNote(noteItem.id);
                                }}
                                className="w-full px-3 py-1.5 hover:bg-blue-600 hover:text-white flex items-center gap-2 transition"
                              >
                                <Copy className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Duplicar nota</span>
                              </button>
                            </div>

                            <div className="py-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveMenuNoteId(null);
                                  if (confirm(`¿Eliminar nota "${noteItem.title}"?`)) {
                                    onDeleteNote(noteItem.id);
                                  }
                                }}
                                className="w-full px-3 py-1.5 hover:bg-red-600 hover:text-white text-red-400 flex items-center gap-2 transition"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Eliminar</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* MOVE NOTE TO NOTEBOOK MODAL */}
      {movingNote && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="bg-[#181826] border border-[#2d2d42] rounded-2xl max-w-md w-full shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-[#252538]">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <FolderInput className="w-4 h-4 text-purple-400" />
                  <span>Mover Nota a Cuaderno</span>
                </h3>
                <p className="text-xs text-gray-400 mt-0.5 line-clamp-1">
                  "{movingNote.title || 'Sin título'}"
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMovingNote(null)}
                className="p-1 rounded-lg text-gray-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
              {/* Option: Sin Cuaderno (General) */}
              <button
                type="button"
                onClick={async () => {
                  const nId = movingNote.id;
                  setMovingNote(null);
                  await onMoveNote(nId, '');
                }}
                className={`w-full p-2.5 rounded-xl border flex items-center justify-between text-xs transition ${
                  !movingNote.notebook_id 
                    ? 'bg-blue-600/20 border-blue-500/50 text-white font-semibold' 
                    : 'bg-[#1e1e2d] border-[#29293e] text-gray-300 hover:bg-[#25253a] hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-lg bg-[#28283c] flex items-center justify-center text-gray-400">
                    <FolderOpen className="w-3.5 h-3.5" />
                  </div>
                  <span>Sin cuaderno (General / Suelta)</span>
                </div>
                {!movingNote.notebook_id && <Check className="w-4 h-4 text-blue-400" />}
              </button>

              {/* Notebooks List */}
              {notebooks.map(nb => {
                const isCurrent = movingNote.notebook_id === nb.id;
                const preset = getCoverById(nb.cover_url);

                return (
                  <button
                    key={nb.id}
                    type="button"
                    onClick={async () => {
                      const nId = movingNote.id;
                      setMovingNote(null);
                      await onMoveNote(nId, nb.id);
                    }}
                    className={`w-full p-2.5 rounded-xl border flex items-center justify-between text-xs transition ${
                      isCurrent 
                        ? 'bg-blue-600/20 border-blue-500/50 text-white font-semibold' 
                        : 'bg-[#1e1e2d] border-[#29293e] text-gray-300 hover:bg-[#25253a] hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div 
                        className="w-5 h-7 rounded-sm shadow-sm border border-white/20 flex-shrink-0 overflow-hidden"
                        style={{ backgroundColor: nb.color || '#3b82f6', backgroundImage: preset?.patternSvg }}
                      >
                        {nb.cover_type === 'custom' && nb.cover_url && (
                          <img loading="lazy" decoding="async" src={nb.cover_url} alt="" className="w-full h-full object-cover" />
                        )}
                      </div>
                      <span className="truncate">{nb.name}</span>
                    </div>
                    {isCurrent && <Check className="w-4 h-4 text-blue-400 flex-shrink-0" />}
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end pt-2 border-t border-[#252538]">
              <button
                type="button"
                onClick={() => setMovingNote(null)}
                className="px-4 py-1.5 rounded-xl bg-[#20202e] hover:bg-[#28283c] text-gray-300 text-xs font-medium transition"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Voice Recorder Modal */}
      <AudioRecorderModal
        isOpen={isVoiceModalOpen}
        onClose={() => setIsVoiceModalOpen(false)}
        notebookId={notebook?.id || null}
        onSaveVoiceNote={async (audioData) => {
          await onCreateNote({
            title: audioData.title,
            note_type: 'audio',
            audio_url: audioData.audioUrl,
            audio_duration: audioData.durationSeconds,
            audio_transcription: audioData.transcription,
            audio_transcription_status: audioData.transcriptionStatus,
            content: audioData.transcription ? `<p><strong>Transcripción:</strong> ${audioData.transcription}</p>` : '<p>Nota de voz</p>',
            notebook_id: audioData.notebookId || notebook?.id || null
          });
        }}
      />

      {/* Password Unlock Modal for Locked Note */}
      {unlockTargetNote && (
        <PasswordUnlockModal
          isOpen={!!unlockTargetNote}
          title={`Desbloquear Nota "${unlockTargetNote.title || 'Sin título'}"`}
          subtitle="Ingresa la contraseña de esta nota para ver y editar su contenido."
          onClose={() => setUnlockTargetNote(null)}
          onVerify={async (password) => {
            return verifyPassword(password, unlockTargetNote.password_hash || '');
          }}
          onSuccess={() => {
            unlockNoteSession(unlockTargetNote.id);
            const target = unlockTargetNote;
            setUnlockTargetNote(null);
            onOpenNote(target);
          }}
        />
      )}
    </div>
  );
};
