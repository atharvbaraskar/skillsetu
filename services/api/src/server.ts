import {z} from 'zod';
import {createApp} from './app.ts';
const config=z.object({PORT:z.coerce.number().int().min(1).max(65535).default(4100),HOST:z.enum(['127.0.0.1','0.0.0.0']).default('127.0.0.1')}).safeParse(process.env);
if(!config.success){console.error('Invalid API environment configuration');process.exit(1)}
const server=createApp().listen(config.data.PORT,config.data.HOST,()=>console.log(JSON.stringify({event:'api_started',port:config.data.PORT})));
for(const signal of ['SIGINT','SIGTERM'] as const){process.once(signal,()=>server.close(()=>process.exit(0)))}
