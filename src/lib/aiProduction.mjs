import { authenticateRequest, readBodyWithLimit, parseJsonSafe, sendJson } from './apiGuard.mjs';

const official = 'https://api.xiaomimimo.com/v1';
const defaults = {
  xiaomi_mimo: ['mimo-v2.6-flash', 'mimo-v2.6-pro', 'mimo-v2.5'],
  gemini: ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro'],
  openrouter: ['google/gemini-2.5-flash', 'google/gemini-2.0-flash-001', 'openai/gpt-4o-mini', 'anthropic/claude-3.5-haiku']
};
const overrides = new Map();
const base = () => (process.env.MIMO_BASE_URL || official).trim().replace(/\/+$/, '');

class AIError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function aiFailure(res, error) {
  if (error instanceof AIError) return sendJson(res, error.status, {error: error.message});
  if (error?.name === 'TimeoutError') return sendJson(res, 504, {error: 'El proveedor de IA tardó demasiado en responder.'});
  return sendJson(res, 502, {error: 'No se pudo completar la solicitud de IA. Revisa la conexión del servidor.'});
}

export async function providerJson(response, name) {
  const status = response.status;
  if (!response.ok) {
    const reason = {
      401: 'La clave no fue aceptada.', 403: 'Acceso denegado. Verifica permisos y URL de tu plan.',
      402: 'Revisa el saldo de la cuenta.', 404: 'Comprueba la URL y el modelo.',
      429: 'Se alcanzó el límite de solicitudes o de cuota.'
    }[status] || 'Comprueba la configuración y disponibilidad del proveedor.';
    throw new AIError(status === 429 ? 429 : status >= 500 ? 502 : 400, name + ' (HTTP ' + status + '). ' + reason);
  }
  const data = await response.json().catch(() => null);
  if (!data || typeof data !== 'object' || data.error)
    throw new AIError(502, name + ' devolvió una respuesta inesperada. Revisa la URL del proveedor.');
  return data;
}

export async function aiAccount(req, res) {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  const auth = await authenticateRequest(req, {token});
  if (auth.ok && auth.user?.id) return auth.user.id;
  sendJson(res, auth.status || 401, {error: auth.status === 503 ? 'No se pudo verificar la sesión.' : 'Inicia sesión de nuevo para utilizar la IA.'});
}

export async function aiBody(req, res, limit) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || '')) {
    sendJson(res, 415, {error: 'Se requiere un cuerpo JSON.'});
    return;
  }
  const {buffer, tooLarge} = await readBodyWithLimit(req, limit, res);
  if (tooLarge) return;
  const data = parseJsonSafe(buffer);
  if (data && typeof data === 'object' && !Array.isArray(data)) return data;
  sendJson(res, 400, {error: 'El cuerpo de la solicitud no es JSON válido.'});
}

export function aiSettings(account) {
  if (overrides.has(account)) return overrides.get(account);
  const env = process.env;
  const keys = {
    xiaomi_mimo: env.MIMO_API_KEY || env.XIAOMI_MIMO_API_KEY,
    gemini: env.GEMINI_API_KEY || env.GOOGLE_API_KEY,
    openrouter: env.OPENROUTER_API_KEY
  };
  const models = {xiaomi_mimo: env.MIMO_MODEL, gemini: env.GEMINI_MODEL, openrouter: env.OPENROUTER_MODEL};
  const provider = [env.AI_PROVIDER, 'gemini', 'xiaomi_mimo', 'openrouter'].find(p => Object.hasOwn(keys, p) && keys[p]);
  if (!provider) return {provider: null, model: ''};
  return {provider, model: models[provider] || defaults[provider][0], apiKey: keys[provider], baseUrl: base()};
}

export function aiStatus({provider, model, baseUrl}) {
  return {configured: !!provider, provider, model, availableModels: defaults[provider] || [],
    ...(provider === 'xiaomi_mimo' && {baseUrl}),
    ...(!provider && {missingKey:'MIMO_API_KEY, GEMINI_API_KEY o OPENROUTER_API_KEY'})};
}

export async function configureAI(account, body) {
  const {provider} = body;
  const apiKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  if (!Object.hasOwn(defaults, provider) || typeof provider !== 'string' || !/^[!-~]{5,4096}$/.test(apiKey))
    throw new AIError(400, 'Verifica el proveedor y la clave API.');
  const model = body.model || defaults[provider][0];
  if (typeof model !== 'string' || !/^[\w./:-]{1,160}$/.test(model)) throw new AIError(400, 'Modelo no válido.');
  const config = {provider, apiKey, model};
  if (provider === 'xiaomi_mimo') {
    const url = String(body.baseUrl || base()).trim().replace(/\/+$/, '');
    if (!url.startsWith('https://') || (url !== official && url !== base()))
      throw new AIError(400, 'Usa la URL oficial o la configurada en MIMO_BASE_URL en el servidor.');
    const response = await fetch(url + '/models', {
      headers: {'api-key': apiKey}, signal: AbortSignal.timeout(15000), redirect: 'error'
    });
    const catalog = await providerJson(response, 'Xiaomi MiMo');
    if (!Array.isArray(catalog.data)) throw new AIError(502, 'MiMo no devolvió un catálogo de modelos válido.');
    if (!catalog.data.some(item => item?.id === model))
      throw new AIError(400, 'El modelo seleccionado no figura en el catálogo de MiMo para esta clave.');
    config.baseUrl = url;
  }
  overrides.set(account, config);
  return {success: true, provider, model, temporary: true};
}
