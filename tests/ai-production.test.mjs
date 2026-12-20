import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {Readable} from 'node:stream';
import {requestAI} from '../src/lib/aiHttp.ts';

test('configuración y chat del servidor Docker, sin llamadas externas', async t => {
  let handle;
  t.mock.method(http, 'createServer', handler => {
    handle = handler;
    return {listen(){}, on(){}};
  });
  const providerCalls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    if (url.endsWith('/api/auth/sessions/current'))
      return Response.json({user: {id: opts.headers.Authorization.slice(7)}});
    providerCalls.push(url);
    if (url === 'https://api.xiaomimimo.com/v1/models') {
      if (opts.headers['api-key'] === 'rejected') return new Response('denied', {status:401});
      if (opts.headers['api-key'] === 'broken') return new Response('<html>Proxy</html>');
      return Response.json({data:[{id:'mimo-v2.6-flash'}]});
    }
    if (url === 'https://api.xiaomimimo.com/v1/chat/completions' && opts.headers.Authorization === 'Bearer accepted')
      return Response.json({choices:[{message:{content:'Funciona'}}]});
    throw Error('Solicitud inesperada');
  });
  await import('../server.mjs');
  async function call(route, body, user='alice') {
    const headers = {host:'localhost','content-type':'application/json'};
    if (user) headers.authorization='Bearer '+user;
    const req = Object.assign(Readable.from([Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]),
      {headers,method:route === 'status' ? 'GET':'POST',url:'/api/ai/'+route});
    const res = {setHeader(){},end(data){this.body=JSON.parse(data);}};
    await handle(req,res);
    assert.ok(res.body);
    return res;
  }
  const config = {provider:'xiaomi_mimo',apiKey:'accepted',baseUrl:'https://api.xiaomimimo.com/v1'};
  assert.equal((await call('config', config, null)).statusCode,401);
  assert.equal((await call('config','{')).statusCode,400);
  assert.equal((await call('config',{...config,baseUrl:'https://other.invalid'})).statusCode,400);
  assert.equal(providerCalls.length,0);
  assert.equal((await call('config',config)).statusCode,200);
  assert.equal((await call('config',{...config,apiKey:'rejected'})).statusCode,400);
  assert.equal((await call('config',{...config,apiKey:'broken'})).statusCode,502);
  assert.equal((await call('config',{...config,model:'missing'})).statusCode,400);
  await call('config',{provider:'gemini',apiKey:'another'},'bob');
  assert.equal((await call('status',{},'bob')).body.provider,'gemini');
  const status = (await call('status',{})).body;
  assert.equal(status.provider,'xiaomi_mimo');
  assert.ok(!JSON.stringify(status).includes('accepted'));
  const chat = await call('chat',{messages:[{role:'user',content:'Hola'}]});
  assert.equal(chat.statusCode,200);
  assert.equal(chat.body.reply,'Funciona');
});

test('la interfaz identifica errores HTML del proxy sin mostrar el contenido', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>null}});
  t.after(()=>{ if(original) Object.defineProperty(globalThis,'localStorage',original); else delete globalThis.localStorage; });
  t.mock.method(globalThis,'fetch', async()=>new Response('<html>Proxy</html>', {status:502}));
  await assert.rejects(requestAI('config'), /HTTP 502.*Easypanel/);
});
