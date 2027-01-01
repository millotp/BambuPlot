import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import type {AddressInfo} from 'node:net';
import {after, test} from 'node:test';
import {studioFiles} from '../server/server.ts';

const PAGE = 'https://bambuplot.millot.app', NAME = '/plot.gcode.3mf', IN = {Origin:PAGE, 'X-Gate':'in'};
const server = createServer(studioFiles({page:PAGE, login:true}));
await new Promise<void>(done=>{ server.listen(0, '127.0.0.1', done); });
after(()=>server.close());
const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const send = (path: string, headers: Record<string, string>, body: BodyInit = 'file')=>fetch(at+path, {method:'POST', headers, body});

test('Studio downloads what the page sent, without a login', async ()=>{
  const bytes = new Uint8Array([80, 75, 0, 255]), sent = await send(NAME, IN, bytes), address = await sent.text();
  assert.equal(sent.status, 201);
  assert.match(address, /^\/s\/[0-9a-f]{32}\/plot\.gcode\.3mf$/);
  const got = await fetch(at+address);
  assert.equal(got.status, 200);
  assert.deepEqual(new Uint8Array(await got.arrayBuffer()), bytes);
});
test('only the signed-in page can send a file, and only a .gcode.3mf', async ()=>{
  assert.equal((await send(NAME, {Origin:PAGE})).status, 401);
  assert.equal((await send(NAME, {...IN, Origin:'https://evil.example'})).status, 403);
  assert.equal((await send(NAME, {'X-Gate':'in'})).status, 403);
  for(const path of ['/plot.exe', '/a/b.gcode.3mf', '/']) assert.equal((await send(path, IN)).status, 403, path);
  assert.equal((await send(NAME, IN, new Uint8Array(50*2**20+1))).status, 413);
});
test('the address cannot be guessed from the name, and the oldest file makes room', async ()=>{
  assert.equal((await fetch(at+NAME)).status, 404);
  const sent: string[] = [];
  for(let k=0;k<5;k++) sent.push(await (await send(NAME, IN)).text());
  assert.deepEqual(await Promise.all(sent.map(async a=>(await fetch(at+a)).status)), [404, 200, 200, 200, 200]);
});
