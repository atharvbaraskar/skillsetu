import express from 'express';
import helmet from 'helmet';
import type {HealthResponse} from '@skillsetu/contracts';
export function createApp(){const app=express();app.disable('x-powered-by');app.use(helmet());app.get('/api/v1/health',(_req,res)=>{res.json({status:'ok',service:'api',phase:1} satisfies HealthResponse)});app.use((_req,res)=>{res.status(404).json({error:'not_found'})});return app;}
