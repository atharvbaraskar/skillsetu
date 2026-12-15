import express from 'express';
import type pg from 'pg';
import {z} from 'zod';
import {transaction} from './database.ts';
import {OnboardingError} from './onboarding.ts';
import type {EvidenceStore} from './evidence.ts';

const reason=z.string().trim().min(1).max(1000);
const decision=z.strictObject({
  requestId:z.uuid(),version:z.number().int().nonnegative(),
  action:z.enum(['Start','Approve','Reject','RequestInformation','RevokeSkill']),
  reason,skills:z.array(z.strictObject({skill:z.string().min(1).max(40),
    outcome:z.enum(['Confirmed','Rejected','Revoked']),reason})).max(16)
});
export function verification(pool:pg.Pool, actor:(req:express.Request)=>Promise<{role:string}>, sessionKey:(req:express.Request)=>string, store?:EvidenceStore){
  const router=express.Router();
  router.use(async(req,_res,next)=>{
    const a=await actor(req);
    if(!['verifier','super_admin'].includes(a.role))throw new OnboardingError(403,'role_denied');
    next();
  });
  router.get('/cases',async(req,res)=>{
    const {view,page}=z.strictObject({view:z.enum(['open','history']).default('open'),page:z.coerce.number().int().min(0).max(100000).default(0)}).parse(req.query);
    // Advisory AI-01 flags only order the queue (suspicious first); a person still decides every case.
    const result=await pool.query(`SELECT c.owner,c.status,c.revision,c.version,a.display_name,s.submitted_at,
      EXISTS(SELECT 1 FROM verification.evidence_summary e WHERE e.owner=c.owner AND e.revision=c.revision AND (e.flagged OR e.duplicate_identity)) AS flagged,
      CASE WHEN EXISTS(SELECT 1 FROM verification.evidence_summary e LEFT JOIN verification.findings f ON f.evidence=e.id
          WHERE e.owner=c.owner AND e.revision=c.revision AND (e.duplicate_identity OR f.label='Suspicious anomaly')) THEN 2
        WHEN EXISTS(SELECT 1 FROM verification.evidence_summary e JOIN verification.findings f ON f.evidence=e.id
          WHERE e.owner=c.owner AND e.revision=c.revision AND f.flagged) THEN 1 ELSE 0 END AS attention,
      EXISTS(SELECT 1 FROM verification.evidence_summary e WHERE e.owner=c.owner AND e.revision=c.revision AND e.analysis_state IN ('Pending','Running')) AS screening
      FROM onboarding.cases c JOIN identity_v3.accounts a ON a.id=c.owner
      JOIN onboarding.submissions s USING(owner,revision)
      WHERE (c.status IN ('Submitted','UnderReview'))=$1
      ORDER BY attention DESC,s.submitted_at,c.owner LIMIT 26 OFFSET $2`,[view==='open',page*25]);
    res.json({cases:result.rows.slice(0,25),hasMore:result.rows.length>25});
  });
  router.get('/cases/:owner',async(req,res)=>{
    const owner=z.uuid().parse(req.params.owner);
    const detail=await transaction(pool,async db=>{
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const {rows:[c]}=await db.query(`SELECT c.owner,c.status,c.revision,c.version,c.reason,a.display_name,s.profile,s.submitted_at
        FROM onboarding.cases c JOIN identity_v3.accounts a ON a.id=c.owner JOIN onboarding.submissions s USING(owner,revision)
        WHERE c.owner=$1`,[owner]);
      if(!c)throw new OnboardingError(404,'case_missing');
      const args=[owner,c.revision];
      const {rows:skills}=await db.query('SELECT skill,label,outcome,reason FROM verification.skill_results WHERE owner=$1 AND revision=$2 ORDER BY label',args);
      const {rows:evidence}=await db.query(`SELECT e.id,e.kind,e.mime,e.size,e.skill,e.id_type,e.analysis_state,e.duplicate_identity,
        COALESCE((SELECT json_agg(json_build_object('id',f.id,'reason',f.reason,'model_version',f.model_version,'confidence',f.confidence,
        'flagged',f.flagged,'abstained',f.abstained,'advisory',f.advisory,'label',f.label,'details',f.details,
        'heatmap',f.heatmap IS NOT NULL,'created_at',f.created_at) ORDER BY f.created_at)
        FROM verification.findings f WHERE f.evidence=e.id),'[]'::json) AS findings
        FROM verification.evidence_summary e WHERE e.owner=$1 AND e.revision=$2 ORDER BY e.kind,e.skill,e.id`,args);
      const {rows:history}=await db.query('SELECT id,actor,role,revision,action,reason,details,created_at FROM verification.events WHERE owner=$1 ORDER BY base_version DESC',[owner]);
      return {application:c,skills,evidence,history};
    });
    res.json(detail);
  });
  // ELA heat map of a submitted document, for verification staff only. Sealed in private
  // storage like the evidence itself; never cached, never framed, never sniffed.
  router.get('/findings/:id/heatmap',async(req,res)=>{
    const id=z.uuid().parse(req.params.id);
    if(!store)throw new OnboardingError(404,'not_found');
    const {rows:[f]}=await pool.query(`SELECT f.heatmap FROM verification.findings f
      WHERE f.id=$1 AND f.heatmap IS NOT NULL AND EXISTS(SELECT 1 FROM onboarding.submitted_evidence se WHERE se.evidence=f.evidence)`,[id]);
    if(!f)throw new OnboardingError(404,'not_found');
    res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"sandbox; default-src 'none'",'X-Content-Type-Options':'nosniff'});
    res.type('image/jpeg').send(await store.get(f.heatmap));
  });
  router.post('/cases/:owner/decisions',async(req,res)=>{
    const owner=z.uuid().parse(req.params.owner);
    const d=decision.parse(req.body);
    try{
      const {rows:[row]}=await pool.query('SELECT verification.decide($1,$2,$3,$4,$5,$6,$7::jsonb) AS version',
        [sessionKey(req),owner,d.version,d.requestId,d.action,d.reason,JSON.stringify(d.skills)]);
      res.json(row);
    }catch(e){
      const code=(e as {code?:string}).code;
      if(code==='42501')throw new OnboardingError(403,'role_denied');
      if(code==='P0002')throw new OnboardingError(404,'case_missing');
      if(code==='40001'||code==='23505')throw new OnboardingError(409,'decision_conflict');
      if(code==='22023')throw new OnboardingError(400,'invalid_decision');
      throw e;
    }
  });
  return router;
}
