import {test} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createApp} from '../src/app.ts';
test('HTTP health, headers and unknown route',async()=>{const server=createApp().listen(0,'127.0.0.1');try{await once(server,'listening');const addr=server.address();assert(addr&&typeof addr!=='string');const origin=`http://127.0.0.1:${addr.port}`;const res=await fetch(origin+'/api/v1/health');assert.equal(res.status,200);assert.equal(res.headers.get('x-powered-by'),null);assert.deepEqual(await res.json(),{status:'ok',service:'api',phase:1});assert.equal((await fetch(origin+'/api/v1/unknown')).status,404)}finally{server.closeAllConnections();await new Promise<void>((resolve,reject)=>server.close(err=>err?reject(err):resolve()))}});
