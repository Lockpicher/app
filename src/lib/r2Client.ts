import { Capacitor } from '@capacitor/core';
import { AppAttachment } from './types';
import { db, storage, insforge } from './insforge';
import { auth } from './auth';

function getAuthHeaders(extraHeaders: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extraHeaders };
  try {
    const token = (insforge as any).tokenManager?.getAccessToken?.();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  } catch {}
  return headers;
}

export interface R2Status {
  configured: boolean;
  bucket: string;
  hasPublicUrl: boolean;
  publicUrl: string | null;
}

export interface R2ConfigInfo {
  configured: boolean;
  accountId: string;
  endpoint: string;
  accessKeyId: string;
  secretKeyMasked: string;
  hasSecret: boolean;
  bucketName: string;
  publicUrl: string;
}

export interface R2ConfigSavePayload {
  accountId?: string;
  endpoint?: string;
  accessKeyId: string;
  secretAccessKey?: string;
  bucketName: string;
  publicUrl?: string;
}

export interface R2ConnectionTest {
  connected: boolean;
  bucket: string;
  endpoint: string;
  error?: string;
}

export interface R2MigrationResult {
  success: boolean;
  progress: {
    totalObjects: number;
    migratedCount: number;
    skippedCount: number;
    failedCount: number;
    bytesMigrated: number;
    logs: string[];
  };
  errors: Array<{ bucket: string; key: string; error: string }>;
}

const KONNECT_WEB_ORIGIN = 'https://app.kubbonet.com';

function requestUploadApi(path: string, options: RequestInit) {
  if (!Capacitor.isNativePlatform()) return fetch(path, options);
  return fetch(KONNECT_WEB_ORIGIN + path, {
    ...options, credentials: 'omit', redirect: 'error', cache: 'no-store',
  });
}

function nativeThumbnailUrl(source: string): string | null {
  try {
    const url = new URL(source, KONNECT_WEB_ORIGIN);
    if (url.origin !== KONNECT_WEB_ORIGIN || url.pathname !== '/api/r2/stream') return null;
    const key = url.searchParams.get('key');
    if (!key) return null;
    return KONNECT_WEB_ORIGIN + '/api/r2/stream?' + new URLSearchParams({ key });
  } catch {
    return null;
  }
}

export const r2Storage = {
  audioSource(source?: string | null, key?: string | null) {
    const endpoint = source ? nativeThumbnailUrl(source) : null;
    if (key && (!source || endpoint)) return '/api/r2/stream?' + new URLSearchParams({ key });
    return source || '';
  },

  async resolvePrivateAudio(source: string, signal: AbortSignal, preferProxy = false): Promise<{ url: string; temporary: boolean }> {
    const endpoint = nativeThumbnailUrl(source);
    const key = endpoint ? new URL(endpoint).searchParams.get('key') : null;
    if (!key) throw new Error('Falta la referencia del archivo de audio.');
    const request = () => requestUploadApi('/api/r2/presign-download', {
      method: 'POST', signal, redirect: 'error', cache: 'no-store', credentials: 'same-origin',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ key }),
    });
    if (preferProxy) {
      const blob = await this.fetchPrivateAudio(source, signal);
      return { url: URL.createObjectURL(blob), temporary: true };
    }
    try {
      let response = await request();
      if (response.status === 401 && !signal.aborted) {
        await auth.ensureActiveSession();
        response = await request();
      }
      if (response.status === 401 || response.status === 403) {
        throw new Error('La sesión no tiene acceso a este audio.');
      }
      if (response.ok) {
        const data = await response.json();
        const url = new URL(data.url);
        if (url.protocol === 'https:' && !url.username && !url.password) {
          return { url: url.href, temporary: false };
        }
      }
    } catch (error) {
      if (signal.aborted) throw error;
    }

    const blob = await this.fetchPrivateAudio(source, signal);
    return { url: URL.createObjectURL(blob), temporary: true };
  },

  isPrivateAudio(source: string) {
    return nativeThumbnailUrl(source) !== null;
  },

  async fetchPrivateAudio(source: string, signal: AbortSignal): Promise<Blob> {
    const serverUrl = nativeThumbnailUrl(source);
    if (!serverUrl) throw new Error('Ruta de audio privada inválida.');
    const native = Capacitor.isNativePlatform();
    const path = new URL(serverUrl);
    const response = await fetch(native ? serverUrl : path.pathname + path.search, {
      headers: getAuthHeaders(), signal, redirect: 'error', cache: 'no-store',
      credentials: native ? 'omit' : 'same-origin',
    });
    const mime = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
    if (response.status === 401 || response.status === 403) throw new Error('La sesión no tiene acceso a este audio.');
    if (response.status === 404) throw new Error('El archivo de audio ya no está disponible.');
    if (!response.ok || !mime || !/^(audio\/|video\/|application\/octet-stream$)/.test(mime)) {
      throw new Error('El servidor no entregó un archivo de audio válido.');
    }
    return response.blob();
  },

  transcribeVoice(source: string) {
    return requestUploadApi('/api/transcribe', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'same-origin',
      body: JSON.stringify({ audio_url: source, language_code: 'es' }),
    });
  },

  getNativeThumbnailUrl: nativeThumbnailUrl,

  async fetchNativeThumbnail(source: string, signal: AbortSignal): Promise<Blob> {
    const url = nativeThumbnailUrl(source);
    const headers = getAuthHeaders();
    if (!url || !headers.Authorization) throw new Error('Sesión de imágenes no disponible.');
    const response = await fetch(url, {
      headers, signal, credentials: 'omit', cache: 'no-store', redirect: 'error',
    });
    if (!response.ok || !response.headers.get('Content-Type')?.toLowerCase().startsWith('image/')) {
      throw new Error('Vista previa de imagen no disponible.');
    }
    return response.blob();
  },

  /**
   * Sincroniza el token activo con la cookie httpOnly sb_session para permitir
   * que los elementos <img> y <audio> carguen archivos directamente vía /api/r2/stream
   */
  async syncSession(token?: string): Promise<boolean> {
    try {
      const activeToken = token || (insforge as any).tokenManager?.getAccessToken?.();
      if (!activeToken) return false;
      const res = await fetch('/api/r2/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: activeToken }),
        credentials: 'same-origin'
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  /**
   * Elimina la cookie de sesión httpOnly sb_session
   */
  async clearSession(): Promise<boolean> {
    try {
      const res = await fetch('/api/r2/session', {
        method: 'DELETE',
        credentials: 'same-origin'
      });
      return res.ok;
    } catch {
      return false;
    }
  },

  /**
   * Consulta el estado de configuración de Cloudflare R2 en el backend
   */
  /**
   * Obtiene la configuración actual de Cloudflare R2
   */
  async getConfig(): Promise<R2ConfigInfo> {
    try {
      const res = await fetch('/api/r2/config', {
        headers: getAuthHeaders(),
        credentials: 'same-origin'
      });
      if (!res.ok) throw new Error('Error al obtener configuración de R2');
      return await res.json();
    } catch {
      return {
        configured: false,
        accountId: '',
        endpoint: '',
        accessKeyId: '',
        secretKeyMasked: '',
        hasSecret: false,
        bucketName: 'konnect',
        publicUrl: ''
      };
    }
  },

  /**
   * Guarda y aplica la configuración de Cloudflare R2 en el backend
   */
  async saveConfig(payload: R2ConfigSavePayload): Promise<{
    success: boolean;
    saved: boolean;
    connected: boolean;
    bucket: string;
    endpoint: string;
    error?: string;
    warning?: string;
  }> {
    const res = await fetch('/api/r2/config', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'same-origin',
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Error guardando configuración de R2');
    }
    return data;
  },

  async getStatus(): Promise<R2Status> {
    try {
      const res = await requestUploadApi('/api/r2/status', {
        headers: getAuthHeaders(),
        credentials: 'same-origin'
      });
      if (!res.ok) {
        return { configured: false, bucket: '', hasPublicUrl: false, publicUrl: null };
      }
      return await res.json();
    } catch {
      return { configured: false, bucket: '', hasPublicUrl: false, publicUrl: null };
    }
  },

  /**
   * Ejecuta una prueba de conexión en vivo con Cloudflare R2
   */
  async testConnection(): Promise<R2ConnectionTest> {
    try {
      const res = await fetch('/api/r2/test-connection', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'same-origin'
      });
      return await res.json();
    } catch (err: any) {
      return {
        connected: false,
        bucket: '',
        endpoint: '',
        error: err.message || 'Error de red contactando al servidor Vite'
      };
    }
  },

  /**
   * Inicia la sincronización y migración de archivos existentes a Cloudflare R2
   */
  async runMigration(dryRun = false): Promise<R2MigrationResult> {
    const res = await fetch('/api/r2/migrate', {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      credentials: 'same-origin',
      body: JSON.stringify({ dryRun })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Error al ejecutar sincronización');
    }
    return data;
  },

  /**
   * Sube un archivo a Cloudflare R2 preservando los bytes exactos originales
   * (sin recompresión ni transformaciones con pérdida)
   */
  async uploadFile(
    file: File | Blob, 
    folder = 'library',
    filenameOverride?: string
  ): Promise<{
    url: string;
    r2Key: string;
    name: string;
    size: number;
    mime: string;
    provider: 'r2' | 'insforge';
  }> {
    const rawName = filenameOverride || (file instanceof File ? file.name : `file_${Date.now()}`);
    const mime = file.type || 'application/octet-stream';
    const size = file.size;

    // 1. Verificar si R2 está activo en el backend
    const status = await this.getStatus();
    
    if (status.configured) {
      try {
        // En navegadores, las llamadas directas PUT a endpoints R2 con firmas S3 pueden ser bloqueadas
        // por políticas de CORS en el bucket o restricciones del navegador.
        // Usamos el proxy de streaming del servidor local Vite como canal primario ultra fiable y rápido.
        const proxyUrl = `/api/r2/upload-proxy?folder=${encodeURIComponent(folder)}&filename=${encodeURIComponent(rawName)}`;
        const proxyRes = await requestUploadApi(proxyUrl, {
          method: 'POST',
          headers: getAuthHeaders({
            'Content-Type': mime
          }),
          credentials: 'same-origin',
          body: file
        });

        if (proxyRes.ok) {
          const proxyData = await proxyRes.json();
          return {
            url: proxyData.url,
            r2Key: proxyData.r2Key,
            name: proxyData.name,
            size: proxyData.size,
            mime: proxyData.mime,
            provider: 'r2'
          };
        }

        // Si el proxy falla, intentar vía URL firmada de PUT directo como fallback
        const presignRes = await requestUploadApi('/api/r2/presign-upload', {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          credentials: 'same-origin',
          body: JSON.stringify({
            originalName: rawName,
            folder,
            contentType: mime
          })
        });

        if (presignRes.ok) {
          const { uploadUrl, r2Key, downloadUrl, cleanName } = await presignRes.json();
          const uploadRes = await fetch(uploadUrl, {
            method: 'PUT',
            headers: { 'Content-Type': mime },
            body: file
          });

          if (uploadRes.ok) {
            return {
              url: downloadUrl,
              r2Key,
              name: cleanName || rawName,
              size,
              mime,
              provider: 'r2'
            };
          }
        }

        const proxyErr = await proxyRes.json().catch(() => ({}));
        throw new Error(proxyErr.error || `Error subiendo archivo a R2 (código HTTP ${proxyRes.status})`);
      } catch (r2Err: any) {
        console.error('Error cargando archivo a Cloudflare R2:', r2Err);
        throw new Error(`Fallo al subir a Cloudflare R2: ${r2Err.message || 'Error de red'}`);
      }
    }

    const response = await requestUploadApi('/api/r2/status', {
      headers: getAuthHeaders(),
      credentials: 'same-origin',
    }).catch(() => null);
    if (!response) throw new Error('No se pudo conectar al servidor de archivos de Konnect.');
    if (response.status === 401 || response.status === 403) {
      throw new Error('La sesión no pudo validar la subida. Vuelve a iniciar sesión.');
    }
    if (!response.ok) throw new Error(`El servidor de archivos respondió con HTTP ${response.status}.`);
    const statusBody = await response.json().catch(() => null) as R2Status | null;
    if (!statusBody || typeof statusBody.configured !== 'boolean') {
      throw new Error('El servidor no devolvió el estado de Cloudflare R2.');
    }
    if (statusBody.configured) {
      throw new Error('El servidor de archivos está disponible. Vuelve a intentar la subida.');
    }
    throw new Error('El servidor de Konnect indica que Cloudflare R2 no está configurado.');
  },

  /**
   * Obtiene la URL de visualización (stream/proxy o pública) sin expirar
   */
  getDisplayUrl(attachment: Partial<AppAttachment> & { file_url?: string; r2_key?: string; storage_provider?: string }): string {
    if (attachment.r2_key) {
      return `/api/r2/stream?key=${encodeURIComponent(attachment.r2_key)}`;
    }
    return attachment.file_url || '';
  },

  /**
   * Obtiene una URL de visualización o descarga con permisos y expiración
   */
  async getDownloadUrl(attachment: AppAttachment, forceDownload = false): Promise<string> {
    if (attachment.storage_provider === 'r2' && attachment.r2_key) {
      if (!forceDownload) {
        return `/api/r2/stream?key=${encodeURIComponent(attachment.r2_key)}`;
      }
      try {
        const res = await fetch('/api/r2/presign-download', {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          credentials: 'same-origin',
          body: JSON.stringify({
            key: attachment.r2_key,
            disposition: 'attachment',
            filename: attachment.file_name
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.url) return data.url;
        }
      } catch (e) {
        console.warn('Error resolviendo URL presignada R2:', e);
      }
    }

    return attachment.file_url;
  },

  /**
   * Elimina un archivo de R2 y de la base de datos
   */
  async deleteFile(attachment: AppAttachment): Promise<boolean> {
    if (attachment.storage_provider === 'r2' && attachment.r2_key) {
      try {
        await fetch('/api/r2/delete', {
          method: 'POST',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          credentials: 'same-origin',
          body: JSON.stringify({ key: attachment.r2_key })
        });
      } catch (e) {
        console.warn('Error eliminando de R2:', e);
      }
    } else if (attachment.file_path) {
      await storage.deleteFile(attachment.file_path);
    }

    return await db.deleteAttachment(attachment.id);
  }
};
