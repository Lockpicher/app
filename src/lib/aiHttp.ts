export async function requestAI(route: 'status' | 'config' | 'chat', options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  const token = localStorage.getItem('sc_access_token');
  if (token) headers.set('Authorization', 'Bearer ' + token);
  const response = await fetch('/api/ai/' + route, {...options, headers, redirect: 'error', cache: 'no-store'});
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Konnect recibió una respuesta no válida (HTTP ' + response.status +
      '). Comprueba que /api/ai/' + route + ' llegue al servidor Node.js en Easypanel.');
  }
  if (!response.ok || data.error) throw new Error(data.message || data.error || 'Error de IA (HTTP ' + response.status + ')');
  if (route === 'chat' && typeof data.reply !== 'string') throw new Error('El servidor no devolvió texto.');
  if (route === 'config' && !data.success) throw new Error('El servidor no confirmó la configuración.');
  return data;
}
