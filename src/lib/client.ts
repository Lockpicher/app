import { createClient } from '@insforge/sdk';

const CSRF_COOKIE_NAME = 'insforge_csrf_token';

/** Add the InsForge CSRF cookie to database write requests as well as auth calls. */
function readCsrfToken(): string | null {
  if (typeof document === 'undefined') return null;
  const cookie = document.cookie
    .split(';')
    .map(value => value.trim())
    .find(value => value.startsWith(`${CSRF_COOKIE_NAME}=`));
  if (!cookie) return null;
  const value = cookie.slice(CSRF_COOKIE_NAME.length + 1);
  try {
    return decodeURIComponent(value) || null;
  } catch {
    return value || null;
  }
}

const csrfAwareFetch: typeof fetch = async (input, init = {}) => {
  const request = typeof Request !== 'undefined' && input instanceof Request ? input : null;
  const method = (init.method || request?.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers || request?.headers);

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !headers.has('X-CSRF-Token')) {
    const csrfToken = readCsrfToken();
    if (csrfToken) headers.set('X-CSRF-Token', csrfToken);
  }

  return fetch(input, {
    ...init,
    headers,
    credentials: init.credentials || 'include'
  });
};

export const INSFORGE_BASE_URL = 'https://insforge.kora.ovh';
// TODO(security): rotar la clave una vez confirmado el entorno de despliegue y eliminar el fallback
export const INSFORGE_ANON_KEY = import.meta.env.VITE_INSFORGE_ANON_KEY || 'anon_6e45c1e47c7e83e3c5406969f76eb289f5a03eba';
export const STORAGE_BUCKET = 'app-storage';

export const insforge = createClient({
  baseUrl: INSFORGE_BASE_URL,
  anonKey: INSFORGE_ANON_KEY,
  fetch: csrfAwareFetch,
  timeout: 120000, // 2 minutos para soportar cargas de archivos e imágenes sin cortes prematuros
});
