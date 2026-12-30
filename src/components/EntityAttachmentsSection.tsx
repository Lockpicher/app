import React, { useRef, useState } from 'react';
import { R2Image } from './R2Image';
import { Download, FileText, Film, Library, Link2, Loader2, Music, Paperclip, Search, Trash2, Upload, X, Check } from 'lucide-react';
import { AppAttachment } from '../lib/types';
import { r2Storage } from '../lib/r2Client';
import { db } from '../lib/insforge';

interface EntityAttachmentsSectionProps {
  entityId: string;
  entityType: 'note' | 'task' | 'project' | 'object';
  attachments: AppAttachment[];
  onAttachmentCreated: (attachment: AppAttachment) => void;
  onAttachmentDeleted: (id: string, path: string) => void;
}

const EMPTY_ENTITY_ID = '00000000-0000-0000-0000-000000000000';

export const EntityAttachmentsSection: React.FC<EntityAttachmentsSectionProps> = ({ entityId, entityType, attachments, onAttachmentCreated, onAttachmentDeleted }) => {
  const [isUploading, setIsUploading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [librarySearch, setLibrarySearch] = useState('');
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [linkedFileIds, setLinkedFileIds] = useState<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement>(null);

  const relevantAttachments = attachments.filter(file => file.entity_id === entityId || file.relations?.some(relation => relation.entity_id === entityId) || linkedFileIds.has(file.id));
  const libraryFiles = attachments.filter(file => {
    const isLibraryFile = file.entity_type === 'storage_library' || file.entity_id === EMPTY_ENTITY_ID;
    const query = librarySearch.trim().toLowerCase();
    return isLibraryFile && (!query || `${file.display_name || ''} ${file.file_name || ''}`.toLowerCase().includes(query));
  });
  const formatSize = (bytes?: number) => {
    if (!bytes) return '0 B';
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), sizes.length - 1);
    return `${parseFloat((bytes / Math.pow(1024, index)).toFixed(1))} ${sizes[index]}`;
  };
  const isImage = (file: AppAttachment) => file.mime_type?.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(file.file_name);
  const previewUrl = (file: AppAttachment) => r2Storage.getNativeThumbnailUrl(file.file_url) || file.file_url;

  const handleUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files?.length) return;
    try {
      setIsUploading(true);
      for (const file of Array.from(files)) {
        const result = await r2Storage.uploadFile(file, `${entityType}s/${entityId}/attachments`);
        const created = await db.recordAttachment({
          entity_id: entityId, entity_type: entityType, file_name: result.name, display_name: file.name,
          file_url: result.url, file_path: result.r2Key, r2_key: result.provider === 'r2' ? result.r2Key : undefined,
          bucket_name: result.provider === 'r2' ? 'cloudflare-r2' : 'app-storage', storage_provider: result.provider,
          file_size: result.size, mime_type: result.mime, migration_status: result.provider === 'r2' ? 'migrated' : 'pending'
        });
        if (created) onAttachmentCreated(created);
      }
    } catch (error: any) {
      alert(`Error adjuntando archivo al objeto: ${error?.message || 'Error desconocido'}`);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleLinkFromLibrary = async (file: AppAttachment) => {
    try {
      setLinkingId(file.id);
      await db.addFileRelation(file.id, entityId, entityType);
      setLinkedFileIds(previous => new Set(previous).add(file.id));
      setIsLibraryOpen(false);
      setLibrarySearch('');
    } catch (error: any) {
      alert(`No se pudo vincular el archivo: ${error?.message || 'Error desconocido'}`);
    } finally {
      setLinkingId(null);
    }
  };

  const handleRemove = async (file: AppAttachment) => {
    if (!confirm(`¿Quitar ${file.display_name || file.file_name} de este registro?`)) return;
    if (file.entity_id !== entityId) {
      const relation = file.relations?.find(item => item.entity_id === entityId) || (await db.getFileRelations(file.id, entityId)).find(item => item.entity_id === entityId);
      if (relation) await db.removeFileRelation(relation.id);
      setLinkedFileIds(previous => { const next = new Set(previous); next.delete(file.id); return next; });
      return;
    }
    await r2Storage.deleteFile(file);
    onAttachmentDeleted(file.id, file.file_path);
  };

  const handleCopyLink = (file: AppAttachment) => {
    navigator.clipboard?.writeText(file.file_url);
    setCopiedId(file.id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="mt-6 border-t border-[#262638] pt-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h4 className="text-xs font-semibold text-gray-300 flex items-center gap-2 min-w-0"><Paperclip className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" /><span className="truncate">Archivos de este registro ({relevantAttachments.length})</span><span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-950/80 text-blue-300 border border-blue-800/40 font-mono flex-shrink-0">R2</span></h4>
        <div className="flex items-center gap-2 flex-wrap justify-end">
          <button type="button" onClick={() => setIsLibraryOpen(true)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-violet-600/10 hover:bg-violet-600/20 text-violet-200 border border-violet-500/35 transition" title="Vincular un archivo existente sin duplicarlo"><Library className="w-3.5 h-3.5" /> Elegir de biblioteca</button>
          <input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleUpload} />
          <button type="button" onClick={() => fileInputRef.current?.click()} disabled={isUploading} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-blue-600/15 hover:bg-blue-600/25 text-blue-200 border border-blue-500/40 transition disabled:opacity-60">{isUploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}{isUploading ? 'Subiendo...' : 'Subir al objeto'}</button>
        </div>
      </div>
      {relevantAttachments.length === 0 ? <div className="p-5 rounded-xl bg-[#14141d] border border-dashed border-[#29293a] text-center text-xs text-gray-500">Sube documentos o imágenes para guardarlos en este objeto, o elige uno de la biblioteca.</div> : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {relevantAttachments.map(file => {
          const image = isImage(file); const audio = file.mime_type?.startsWith('audio/'); const video = file.mime_type?.startsWith('video/');
          return <div key={file.id} className="rounded-xl bg-[#171722] border border-[#252538] hover:border-cyan-500/40 overflow-hidden group transition">
            <div className={`${image ? 'h-32' : 'h-20'} bg-[#111118] border-b border-[#252538] flex items-center justify-center overflow-hidden`}>
              {image ? <a href={previewUrl(file)} target="_blank" rel="noopener noreferrer" className="w-full h-full block"><R2Image loading="lazy" decoding="async" source={previewUrl(file)} alt={file.display_name || file.file_name} className="w-full h-full object-cover hover:scale-[1.02] transition" /></a> : video ? <Film className="w-8 h-8 text-purple-400" /> : audio ? <Music className="w-8 h-8 text-emerald-400" /> : <FileText className="w-8 h-8 text-cyan-400" />}
            </div>
            <div className="p-2.5"><p className="text-xs font-medium text-white truncate" title={file.display_name || file.file_name}>{file.display_name || file.file_name}</p><p className="text-[10px] text-gray-400 font-mono mt-0.5">{formatSize(file.file_size)} · {file.storage_provider || 'r2'}</p><div className="mt-2 flex items-center justify-end gap-1 opacity-80 group-hover:opacity-100"><button type="button" onClick={() => handleCopyLink(file)} className="p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-800 transition" title="Copiar enlace">{copiedId === file.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Link2 className="w-3 h-3" />}</button><a href={previewUrl(file)} download={file.file_name} target="_blank" rel="noopener noreferrer" className="p-1.5 rounded text-gray-400 hover:text-white hover:bg-gray-800 transition" title="Abrir o descargar"><Download className="w-3 h-3" /></a><button type="button" onClick={() => void handleRemove(file)} className="p-1.5 rounded text-gray-400 hover:text-red-400 hover:bg-red-500/10 transition" title="Quitar del registro"><Trash2 className="w-3 h-3" /></button></div></div>
          </div>;
        })}
      </div>}
      {isLibraryOpen && <div className="fixed inset-0 z-[80] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onMouseDown={() => setIsLibraryOpen(false)}><div className="w-full max-w-2xl max-h-[80vh] rounded-2xl bg-[#171722] border border-[#34344a] shadow-2xl overflow-hidden" onMouseDown={event => event.stopPropagation()}>
        <div className="flex items-center justify-between gap-3 p-4 border-b border-[#2a2a3d]"><div><h5 className="text-sm font-semibold text-white">Elegir de la biblioteca</h5><p className="text-[11px] text-gray-400 mt-0.5">Se crea un vínculo con este objeto sin duplicar el archivo.</p></div><button type="button" onClick={() => setIsLibraryOpen(false)} className="p-1.5 rounded-lg text-gray-400 hover:text-white hover:bg-white/10"><X className="w-4 h-4" /></button></div>
        <div className="p-3 border-b border-[#2a2a3d]"><div className="relative"><Search className="w-3.5 h-3.5 text-gray-500 absolute left-3 top-2.5" /><input value={librarySearch} onChange={event => setLibrarySearch(event.target.value)} autoFocus placeholder="Buscar en la biblioteca..." className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#101016] border border-[#2b2b40] text-xs text-white outline-none focus:border-violet-500" /></div></div>
        <div className="max-h-[52vh] overflow-y-auto p-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5">{libraryFiles.length === 0 ? <p className="col-span-full py-10 text-center text-xs text-gray-500">No hay archivos disponibles en la biblioteca.</p> : libraryFiles.map(file => <button key={file.id} type="button" disabled={linkingId === file.id} onClick={() => void handleLinkFromLibrary(file)} className="text-left rounded-xl overflow-hidden bg-[#111118] border border-[#2b2b40] hover:border-violet-400/70 transition disabled:opacity-60"><div className="h-24 flex items-center justify-center overflow-hidden bg-[#0c0c12]">{isImage(file) ? <R2Image source={previewUrl(file)} alt="" className="w-full h-full object-cover" /> : <FileText className="w-6 h-6 text-cyan-400" />}</div><div className="p-2"><p className="text-[11px] text-white truncate">{linkingId === file.id ? 'Vinculando...' : (file.display_name || file.file_name)}</p><p className="text-[10px] text-gray-500">{formatSize(file.file_size)}</p></div></button>)}</div>
      </div></div>}
    </div>
  );
};
