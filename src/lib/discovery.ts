import type { AppNote } from './types';

export function visible(n: AppNote) {
  return !n.is_archived && !n.is_locked && !n.password_hash && !n.properties?.is_locked && !n.properties?.password_hash;
}

const topics = [
  'rentabilidad utilidades ganancias margen margenes costos ganancias ventas ingresos proveedores compras beneficio',
  'movilidad transporte viaje desplazamiento vuelo tren transporte aeropuerto',
  'alojamiento viaje hospedaje hotel posada reserva',
  'lectura libros biblioteca autor novela literatura capitulo',
  'bienestar salud descanso sueño sueño dormir ejercicio entrenamiento',
  'dinero presupuesto finanzas gastos pagos ahorros cuentas ahorro',
  'cliente contacto persona llamada seguimiento reunion cita',
  'tareas pendientes proyecto entrega objetivo plazo trabajo'
].map(s => new Set(words(s)));

function words(s: string): string[] {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/[a-z0-9]{4,}/g) || [];
}
const common = new Set(words('como para sobre cuando donde este esta estos estas desde hasta pero entre también porque tiene hacer notas cada todo todas todos puede quiero cual cuales tengo información'));
type Vector = Map<string, number>;
function vector(text: string) {
  const v: Vector = new Map();
  for (const w of words(text)) {
    if (common.has(w)) continue;
    v.set(w, 1);
    topics.forEach((topic, i) => { if (topic.has(w)) v.set('#' + i, 1.3); });
    if (v.size >= 192) break;
  }
  return v;
}

const indexes = new WeakMap<AppNote[], ReturnType<typeof build>>();
function build(notes: AppNote[]) {
  const vectors = new Map<string, Vector>();
  const inverted = new Map<string, string[]>();
  for (const n of notes) {
    if (!visible(n)) continue;
    const v = vector([n.title, ...(n.tags || []), n.summary, n.plain_text || n.content?.replace(/<[^>]*>/g, ' ')].join(' '));
    vectors.set(n.id, v);
    for (const w of v.keys()) {
      if (!inverted.has(w)) inverted.set(w, []);
      inverted.get(w)!.push(n.id);
    }
  }
  const idf = (w: string) => 1 + Math.log((1 + vectors.size) / (1 + (inverted.get(w)?.length || 0)));
  function unit(v: Vector) {
    let sum = 0;
    for (const [w, value] of v) {
      const weight = value * idf(w);
      v.set(w, weight);
      sum += weight ** 2;
    }
    for (const [w, weight] of v) v.set(w, weight / Math.sqrt(sum));
    return v;
  }
  for (const v of vectors.values()) unit(v);
  function nearest(q: Vector, bounded = false) {
    const scores = new Map<string, number>();
    for (const [w, weight] of q) {
      const ids = inverted.get(w) || [];
      if (bounded && ids.length > 48) continue;
      for (const id of ids) scores.set(id, (scores.get(id) || 0) + weight * vectors.get(id)!.get(w)!);
    }
    return scores;
  }
  return { vectors, nearest, query(text: string) {
    const q = unit(vector(text));
    const scores = nearest(q);
    // Expand toward the centroid of the closest documents, preserving the original query.
    const seeds = [...scores].sort((a,b) => b[1]-a[1]).slice(0, 4);
    for (const [id, score] of seeds) {
      if (score < 0.18) continue;
      for (const [other, similarity] of nearest(vectors.get(id)!)) {
        if (similarity > 0.18 && other !== id)
          scores.set(other, Math.max(scores.get(other) || 0, score * similarity * 0.5));
      }
    }
    return scores;
  }};
}
function index(notes: AppNote[]) {
  if (!indexes.has(notes)) indexes.set(notes, build(notes));
  return indexes.get(notes)!;
}
export const semanticScores = (notes: AppNote[], text: string) => index(notes).query(text);

export function inferredLinks(notes: AppNote[]) {
  const { nearest, vectors } = index(notes);
  const edges: { source:string; target:string; label:string }[] = [];
  const pairs = new Set<string>();
  const titles = new Map<string, string | null>();
  const key = (s: string) => s.trim().toLowerCase();
  for (const n of notes.filter(visible)) {
    const title = key(n.title || '');
    if (title) titles.set(title, titles.has(title) ? null : n.id);
  }
  function add(source:string, target:string, label:string) {
    const pair = [source, target].sort().join(':');
    if (source !== target && !pairs.has(pair)) {
      pairs.add(pair);
      edges.push({source, target, label});
    }
  }
  for (const n of notes.filter(visible)) {
    for (const match of (n.plain_text || n.content || '').matchAll(/\[\[([^\]]+)\]\]/g)) {
      const target = titles.get(key(match[1].split('|')[0]));
      if (target) add(n.id, target, 'Mención');
    }
  }
  for (const [id, v] of vectors) {
    const best = [...nearest(v, true)].filter(([other, score]) => other !== id && score >= 0.36)
      .sort((a,b) => b[1]-a[1])[0];
    if (best) add(id, best[0], 'Afinidad temática');
  }
  return edges;
}

export function reviewQueue(notes: AppNote[], now = Date.now()) {
  const connected = new Set(inferredLinks(notes).flatMap(e => [e.source, e.target]));
  return notes.filter(visible).map(note => {
    const days = Math.floor((now - Math.max(Date.parse(note.updated_at || note.created_at), Date.parse(note.properties?.reviewed_at) || 0)) / 86400000);
    const isolated = !connected.has(note.id) && !note.project_id;
    const count = Number(note.properties?.review_count || 0);
    const interval = Math.min(90, (isolated ? 7 : 14) * 2 ** count);
    return { note, days, isolated, priority: days / interval };
  }).filter(x => x.priority >= 1).sort((a,b) => b.priority - a.priority).slice(0, 6);
}
