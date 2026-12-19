import test from 'node:test';
import assert from 'node:assert/strict';
import 'fake-indexeddb/auto';
import { offlineStore, eligible, overlay } from '../src/lib/noteStore.ts';
import { inferredLinks, reviewQueue, semanticScores } from '../src/lib/discovery.ts';
import { searchKnowledgeBase } from '../src/lib/aiKnowledgeService.ts';
import { citedSources } from '../src/lib/citations.mjs';
import { apiCache } from '../src/lib/apiCache.ts';

const note = (id, title, extra = {}) => ({id, title, content:'', updated_at:'2026-01-01', ...extra});
const a = note('a','Margen de proveedores');
const b = note('b','Análisis de costos', {content:'[[Margen de proveedores]]'});
const locked = note('c','Margen de ventas', {properties:{is_locked:true}});
const library = {notes:[a,b,locked], tasks:[], projects:[], objects:[]};

test('recupera por concepto sin coincidencia literal y excluye notas privadas', () => {
  const results = searchKnowledgeBase('rentabilidad', library);
  assert.ok(results.some(r => r.id === 'a'));
  assert.ok(!searchKnowledgeBase('ventas',library).some(r => r.id === 'c'));
  assert.equal(eligible({...a,notebook_id:'x'},[{id:'x',is_locked:true}]),false);
  assert.equal(eligible({...a,notebook_id:'x'},[]),false);
});
test('propaga términos por coaparición en la biblioteca', () => {
  const scores = semanticScores([note('1','Café arábica'),note('2','Arábica cosecha')],'café');
  assert.ok(scores.get('1') > scores.get('2') && scores.get('2') > 0);
});
test('las menciones tienen prioridad y no se duplican', () => {
  assert.deepEqual(inferredLinks(library.notes),[{source:'b',target:'a',label:'Mención'}]);
  assert.equal(inferredLinks([a, note('d',a.title), b]).some(e=>e.label==='Mención'),false);
});
test('revisión espaciada respeta fechas, archivo y privacidad', () => {
  const now = Date.parse('2026-01-10');
  const seen = note('seen','Documento',{properties:{review_count:1}});
  assert.deepEqual(reviewQueue([a,locked,seen,{...b,is_archived:true}],now).map(x=>x.note.id),['a']);
});
test('solo se presentan referencias citadas válidas', () => {
  assert.deepEqual(citedSources('[Fuente 2] [Fuente 2] [Fuente 7]',[a,b]).map(x=>x.id),['b']);
  assert.deepEqual(citedSources('Sin resultados', [a]),[]);
});
test('IndexedDB separa cuentas, excluye bloqueadas y sustituye colecciones vacías',async () => {
  const store=offlineStore('owner');
  await store.replace({notes:[a,locked],notebooks:[]});
  assert.deepEqual((await store.read()).notes,[a]);
  assert.deepEqual((await offlineStore('other').read()).notes,[]);
  await store.replace({notes:[],notebooks:[]});
  assert.deepEqual((await store.read()).notes,[]);
});
test('borradores conservan la versión inicial y no pisan ediciones remotas',async () => {
  const store=offlineStore('drafts');
  await store.queue(a,{content:'local'});
  await store.queue(a,{title:'Nuevo'});
  const {drafts}=await store.read();
  assert.equal(drafts.length,1);
  assert.equal(drafts[0].changes.content,'local');
  assert.equal(overlay([a],drafts)[0].title,'Nuevo');
  const changed={...a,updated_at:'2026-01-02'};
  assert.deepEqual(overlay([changed],drafts),[changed]);
  await store.finish(a.id,changed);
  assert.deepEqual((await store.read()).drafts,[]);
});
test('una respuesta tardía no repuebla la caché de otra sesión',async () => {
  const old=apiCache.dedupe('notes',async()=>1);
  apiCache.clear();
  await old;
  assert.equal(await apiCache.dedupe('notes',async()=>2),2);
});

import { readPages } from '../src/lib/readPages.ts';
test('paginación inclusiva, sin duplicados y con final parcial', async () => {
  const rows = Array.from({length: 205}, (_,i) => ({id:String(i)}));
  const calls = [];
  const data = await readPages(async (start,end) => {
    calls.push([start,end]);
    return rows.slice(start,end + 1);
  });
  assert.deepEqual(calls,[[0,99],[100,199],[200,299]]);
  assert.deepEqual(data,rows);
  assert.deepEqual(await readPages(async () => []), []);
});
test('un fallo intermedio no se interpreta como cuenta vacía', async () => {
  await assert.rejects(readPages(async start => {
    if (start) throw Error('Sin conexión');
    return [a,b];
  },2), /Sin conexión/);
  await assert.rejects(readPages(async () => [a,b],2), /Paginación/);
});
test('una creación offline conserva el identificador y las ediciones posteriores',async () => {
  const store = offlineStore('new');
  await store.queue(a,{title:a.title},true);
  await store.queue(a,{content:'Mi idea'});
  const pending = await store.pending(a.id);
  assert.equal(pending.creating,true);
  assert.equal(pending.note.id,a.id);
  assert.equal(pending.changes.content,'Mi idea');
  assert.equal(overlay([],await store.drafts()).length,1);
  await store.finish(a.id,pending.note);
  assert.equal(await store.pending(a.id),undefined);
  assert.equal((await store.read()).notes[0].content,'Mi idea');
});

import vm from 'node:vm';
import { readFileSync } from 'node:fs';
test('el service worker solo usa caché para la interfaz y omite datos privados', async () => {
  const handlers = {};
  const origin = 'https://konnect.test';
  const worker = readFileSync('public/sw.js','utf8').replace('/* build-assets */ []','["/assets/index-test.js"]');
  vm.runInNewContext(worker, {
    URL,
    self:{location:{origin},addEventListener:(type,fn)=>{handlers[type]=fn;}},
    fetch:async()=>{throw Error('offline');},
    caches:{open:async()=>({match:async path=>path})}
  });
  function response(path, mode='cors',method='GET') {
    let result;
    handlers.fetch({request:{url:new URL(path, origin).href, mode, method},respondWith:r=>{result=r;}});
    return result;
  }
  assert.equal(await response('/','navigate'),'/');
  assert.equal(await response('/assets/index-test.js'),'/assets/index-test.js');
  assert.equal(response('/api/ai/chat','cors','POST'),undefined);
  assert.equal(response('/api/r2/stream?key=private','navigate'),undefined);
  assert.equal(response('https://another.test/assets/index-test.js'),undefined);
});

test('al editar una nota se actualizan el índice y el fragmento mostrado', () => {
  const original = note('original','Primera',{content:'<p>Mercurio</p>'});
  const first = {...library,notes:[original]};
  assert.equal(searchKnowledgeBase('mercurio',first)[0].contentSnippet,'Mercurio');
  const next = {...first,notes:[{...original,content:'<p>Júpiter</p>'}]};
  assert.equal(searchKnowledgeBase('mercurio',next).length,0);
  assert.equal(searchKnowledgeBase('jupiter',next)[0].contentSnippet,'Júpiter');
});
