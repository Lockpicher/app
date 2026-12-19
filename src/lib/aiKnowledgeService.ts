import { semanticScores, visible } from './discovery.ts';
import type { AppNote, AppTask, AppObject, AppProject } from './types';

export interface KnowledgeMatch {
  id: string;
  type: 'note' | 'task' | 'object' | 'project';
  title: string;
  contentSnippet: string;
  score: number;
}

const STOP_WORDS = new Set([
  'para', 'como', 'sobre', 'este', 'esta', 'estos', 'estas', 'cual', 'cuales', 'donde',
  'hacer', 'tener', 'pero', 'mas', 'menos', 'algo', 'nota', 'notas', 'tarea', 'tareas',
  'segundo', 'cerebro', 'que', 'con', 'por', 'una', 'uno', 'los', 'las', 'del', 'desde',
  'cuando', 'quien', 'quienes', 'dime', 'muestra', 'busca', 'recuerda', 'informacion'
]);

// Concept expansion in Spanish. Search stays local and does not send private notes to an API.
const CONCEPTS: Record<string, string[]> = {
  dinero: ['finanzas', 'presupuesto', 'gasto', 'costos', 'costo', 'precio', 'pago', 'ahorro', 'ingreso'],
  finanzas: ['dinero', 'presupuesto', 'gasto', 'costos', 'precio', 'pago', 'ahorro', 'ingreso'],
  salud: ['medico', 'medicina', 'ejercicio', 'bienestar', 'sueno', 'alimentacion'],
  trabajo: ['laboral', 'profesion', 'empleo', 'proyecto', 'reunion', 'tarea'],
  aprender: ['estudio', 'estudiar', 'aprendizaje', 'libro', 'lectura', 'curso', 'conocimiento'],
  estudiar: ['aprender', 'aprendizaje', 'libro', 'lectura', 'curso', 'conocimiento'],
  libro: ['lectura', 'autor', 'capitulo', 'cita', 'literatura', 'estudio'],
  lectura: ['libro', 'autor', 'capitulo', 'cita', 'literatura', 'estudio'],
  persona: ['contacto', 'amigo', 'familia', 'reunion', 'relacion'],
  contacto: ['persona', 'amigo', 'familia', 'reunion', 'relacion'],
  viaje: ['viajar', 'destino', 'hotel', 'vuelo', 'itinerario', 'transporte'],
  viajar: ['viaje', 'destino', 'hotel', 'vuelo', 'itinerario'],
  lugar: ['sitio', 'ubicacion', 'direccion', 'ciudad', 'mapa'],
  idea: ['concepto', 'pensamiento', 'hipotesis', 'reflexion', 'nota atomica'],
  proyecto: ['objetivo', 'plan', 'entrega', 'tarea', 'avance'],
  problema: ['solucion', 'error', 'dificultad', 'incidente', 'causa'],
  solucion: ['problema', 'alternativa', 'respuesta', 'metodo'],
  comprar: ['compra', 'adquirir', 'precio', 'producto', 'proveedor'],
  compra: ['comprar', 'adquirir', 'precio', 'producto', 'proveedor']
};

function normalize(value: string): string {
  return value.toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function tokens(value: string): string[] {
  return normalize(value).split(' ').filter(token => token.length > 2 && !STOP_WORDS.has(token));
}
function cleanHtmlToPlainText(html: string): string {
  if (!html) return '';
  return html.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '').replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
}
function expandTerms(query: string): string[] {
  const base = tokens(query);
  const expanded = new Set(base);
  base.forEach(term => (CONCEPTS[term] || []).forEach(alias => tokens(alias).forEach(token => expanded.add(token))));
  return Array.from(expanded);
}
function scoreNormalized(normalized: string, queryTerms: string[], expandedTerms: string[], weight: number) {
  if (!normalized) return 0;
  const padded = ' ' + normalized + ' ';
  let score = 0;
  for (const term of expandedTerms) {
    const exact = padded.includes(' ' + term + ' ');
    if (queryTerms.includes(term)) score += exact ? weight : normalized.includes(term) ? weight * 0.65 : 0;
    else if (exact) score += weight * 0.42;
  }
  return score;
}
function scoreField(field: string, queryTerms: string[], expandedTerms: string[], weight: number) {
  return scoreNormalized(normalize(field), queryTerms, expandedTerms, weight);
}

// React replaces edited notes. Weak keys release the index as soon as an entry leaves the collection.
const prepared = new WeakMap<AppNote, string[]>();
function noteFields(note: AppNote) {
  const hit = prepared.get(note);
  if (hit) return hit;
  const fields = [
    note.title, cleanHtmlToPlainText(note.content || '') || note.plain_text,
    note.tags?.join(' '), note.summary, note.audio_transcription,
    [note.properties?.knowledge_type, note.para_category].join(' ')
  ].map(field => normalize(field || ''));
  if (fields[1].length < 32768) prepared.set(note, fields);
  return fields;
}
function extractSnippet(text: string, terms: string[], maxLength = 240): string {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  const normalized = normalize(text);
  let firstIndex = -1;
  for (const term of terms) {
    const idx = normalized.indexOf(term);
    if (idx !== -1 && (firstIndex === -1 || idx < firstIndex)) firstIndex = idx;
  }
  if (firstIndex === -1) return text.slice(0, maxLength) + '...';
  const start = Math.max(0, firstIndex - 60), end = Math.min(text.length, start + maxLength);
  return (start > 0 ? '...' : '') + text.slice(start, end).trim() + (end < text.length ? '...' : '');
}

/** Contextual local retrieval: exact terms, weighted fields, metadata and Spanish concept expansion.
 * This is not vector embedding search; it works offline and keeps personal content on-device.
 */
export function searchKnowledgeBase(
  query: string,
  data: { notes: AppNote[]; tasks: AppTask[]; objects: AppObject[]; projects: AppProject[] },
  limit = 10
): KnowledgeMatch[] {
  const queryTerms = tokens(query);
  if (!queryTerms.length) return [];
  const expandedTerms = expandTerms(query);
  const results: KnowledgeMatch[] = [];

  const semantic = semanticScores(data.notes, query);
  const weights = [12, 3, 7, 6, 2, 2];
  const phrase = normalize(query);
  const matched = new Map<string, AppNote>();
  for (const note of data.notes) {
    if (!visible(note)) continue;
    const fields = noteFields(note);
    const score = 14 * (semantic.get(note.id) || 0) + (fields[0].includes(phrase) ? 12 : 0)
      + fields.reduce((sum, field, i) => sum + scoreNormalized(field, queryTerms, expandedTerms, weights[i]), 0);
    if (score > 0) {
      matched.set(note.id, note);
      results.push({ id: note.id, type: 'note', title: note.title || 'Nota sin título', contentSnippet: '', score });
    }
  }

  data.tasks.forEach(task => {
    const description = task.description || '';
    const score = scoreField(task.title || '', queryTerms, expandedTerms, 10)
      + scoreField(description, queryTerms, expandedTerms, 3)
      + scoreField(String(task.status || '') + ' ' + String(task.priority || ''), queryTerms, expandedTerms, 1);
    if (score > 0) results.push({ id: task.id, type: 'task', title: task.title, contentSnippet: `Estado: ${task.status}${task.due_date ? ` • Vence: ${task.due_date}` : ''}${description ? ` • ${description}` : ''}`, score });
  });

  data.objects.forEach(object => {
    const content = cleanHtmlToPlainText(object.content || '');
    const metadata = JSON.stringify(object.properties || {});
    const score = scoreField(object.title || '', queryTerms, expandedTerms, 12)
      + scoreField(object.description || '', queryTerms, expandedTerms, 5)
      + scoreField(content, queryTerms, expandedTerms, 3)
      + scoreField((object.tags || []).join(' ') + ' ' + object.object_type + ' ' + metadata, queryTerms, expandedTerms, 4);
    if (score > 0) results.push({ id: object.id, type: 'object', title: `${object.title} (${object.object_type})`, contentSnippet: object.description || extractSnippet(content, expandedTerms), score });
  });

  data.projects.forEach(project => {
    const description = project.description || '';
    const score = scoreField(project.title || '', queryTerms, expandedTerms, 10)
      + scoreField(description, queryTerms, expandedTerms, 4)
      + scoreField((project.tags || []).join(' ') + ' ' + project.status, queryTerms, expandedTerms, 2);
    if (score > 0) results.push({ id: project.id, type: 'project', title: project.title, contentSnippet: `Proyecto (${project.status}): ${description || 'Sin descripción'}`, score });
  });

  return results.sort((a, b) => b.score - a.score).slice(0, limit).map(result => {
    const note = result.type === 'note' && matched.get(result.id);
    if (note) {
      const text = cleanHtmlToPlainText(note.content || '') || note.plain_text || note.summary || note.audio_transcription || '';
      result.contentSnippet = extractSnippet(text, expandedTerms);
    }
    return result;
  });
}
