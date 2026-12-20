import { createClient } from '@insforge/sdk';

export const INSFORGE_BASE_URL = 'https://insforge.kora.ovh';
// TODO(security): rotar la clave una vez confirmado el entorno de despliegue y eliminar el fallback
export const INSFORGE_ANON_KEY = import.meta.env.VITE_INSFORGE_ANON_KEY || 'anon_6e45c1e47c7e83e3c5406969f76eb289f5a03eba';
export const STORAGE_BUCKET = 'app-storage';

export const insforge = createClient({
  baseUrl: INSFORGE_BASE_URL,
  anonKey: INSFORGE_ANON_KEY,
  timeout: 120000, // 2 minutos para soportar cargas de archivos e imágenes sin cortes prematuros
});
