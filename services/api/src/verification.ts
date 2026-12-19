import express from 'express';
import type pg from 'pg';
import {z} from 'zod';
import {transaction} from './database.ts';
import {OnboardingError} from './onboarding.ts';
import {rolesWith} from './permissions.ts';
import type {EvidenceStore} from './evidence.ts';
import {MACHINE_ITEMS,MARKS,RUBRIC_VERSION,rubricFor} from './rubric.ts';

const reason=z.string().trim().min(1).max(1000);
const decision=z.strictObject({
  requestId:z.uuid(),version:z.number().int().nonnegative(),
  action:z.enum(['Start','Approve','Reject','RequestInformation','RevokeSkill']),
  reason,skills:z.array(z.strictObject({skill:z.string().min(1).max(40),
    outcome:z.enum(['Confirmed','Rejected','Revoked']),reason})).max(16)
});
export function verification(pool:pg.Pool, actor:(req:express.Request)=>Promise<{id:string;role:string}>, sessionKey:(req:express.Request)=>string, store?:EvidenceStore){
  const router=express.Router();
  router.use(async(req,_res,next)=>{
    const a=await actor(req);
    if(!rolesWith('verification.review').includes(a.role))throw new OnboardingError(403,'role_denied');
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
  // AI-02: the demonstration rubric for one submitted video, the advisory finding and every
  // verifier review so far. The finding only suggests the five measurable items.
  async function videoEvidence(id:string){
    const {rows:[e]}=await pool.query(`SELECT e.id,e.owner,e.skill,k.trade,k.label,k.instruction FROM onboarding.evidence e
      JOIN onboarding.skills k ON k.slug=e.skill
      WHERE e.id=$1 AND e.kind='video' AND EXISTS(SELECT 1 FROM onboarding.submitted_evidence se WHERE se.evidence=e.id)`,[id]);
    if(!e)throw new OnboardingError(404,'not_found');
    return e as {id:string;owner:string;skill:string;trade:string;label:string;instruction:string};
  }
  router.get('/evidence/:id/video-review',async(req,res)=>{
    const id=z.uuid().parse(req.params.id);
    const e=await videoEvidence(id);
    const {rows:[finding]}=await pool.query(`SELECT id,label,reason,details,model_version,created_at FROM verification.findings
      WHERE evidence=$1 AND left(model_version,6)='video-' ORDER BY created_at DESC LIMIT 1`,[id]);
    const {rows:reviews}=await pool.query(`SELECT r.id::text,r.marks,r.note,r.rubric_version,r.created_at,a.display_name AS reviewer
      FROM verification.video_reviews r JOIN identity_v3.accounts a ON a.id=r.reviewer WHERE r.evidence=$1 ORDER BY r.created_at DESC,r.id DESC LIMIT 50`,[id]);
    const checks=new Map<string,{status:string;evidence:string}>(((finding?.details?.checks??[]) as {id:string;status:string;evidence:string}[]).map(c=>[c.id,c]));
    res.json({
      evidence:{id:e.id,skill:e.skill,skillLabel:e.label,trade:e.trade},
      rubric:{version:RUBRIC_VERSION,items:rubricFor(e).map(item=>({...item,suggestion:checks.get(item.id)??null}))},
      finding:finding??null,
      reviews,
    });
  });
  const review=z.strictObject({
    marks:z.record(z.string().regex(/^[a-z_]{2,20}$/),z.enum(MARKS)),
    note:z.string().trim().min(5).max(1000),
    finding:z.uuid().nullable().default(null),
  });
  router.post('/evidence/:id/video-reviews',async(req,res)=>{
    const id=z.uuid().parse(req.params.id);
    const body=review.parse(req.body);
    const a=await actor(req);
    const e=await videoEvidence(id);
    const expected=rubricFor(e).map(i=>i.id).sort();
    const given=Object.keys(body.marks).sort();
    if(expected.length!==given.length||expected.some((k,i)=>k!==given.at(i)))throw new OnboardingError(400,'rubric_incomplete');
    if(body.finding){
      const {rowCount}=await pool.query('SELECT 1 FROM verification.findings WHERE id=$1 AND evidence=$2',[body.finding,id]);
      if(!rowCount)throw new OnboardingError(400,'finding_mismatch');
    }
    const {rows:[row]}=await pool.query(`INSERT INTO verification.video_reviews(evidence,reviewer,rubric_version,finding,marks,note)
      VALUES($1,$2,$3,$4,$5::jsonb,$6) RETURNING id::text,created_at`,[id,a.id,RUBRIC_VERSION,body.finding,JSON.stringify(body.marks),body.note]);
    res.status(201).json(row);
  });
  // Agreement between the advisory suggestions and the latest verifier marks, per measurable
  // item. "unclear" marks are counted separately and left out of the agreement rate.
  router.get('/video-agreement',async(_req,res)=>{
    const {rows}=await pool.query(`SELECT DISTINCT ON (r.evidence) r.marks,f.details->'checks' AS checks
      FROM verification.video_reviews r JOIN verification.findings f ON f.id=r.finding
      WHERE r.finding IS NOT NULL ORDER BY r.evidence,r.created_at DESC,r.id DESC`);
    const items=MACHINE_ITEMS.map(item=>{
      let agree=0,disagree=0,unclear=0;
      for(const r of rows){
        const mark=new Map(Object.entries(r.marks as Record<string,string>)).get(item);
        const ai=((r.checks??[]) as {id:string;status:string}[]).find(c=>c.id===item)?.status;
        if(!mark||!ai)continue;
        if(mark==='unclear')unclear++;
        else if(mark===ai)agree++;
        else disagree++;
      }
      return {item,agree,disagree,unclear,rate:agree+disagree?Math.round(1000*agree/(agree+disagree))/1000:null};
    });
    res.json({rubric:RUBRIC_VERSION,videos:rows.length,items,advisory:true});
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
      if(code==='P0001'&&(e as {message?:string}).message==='physical_check_required')throw new OnboardingError(409,'physical_check_required');
      throw e;
    }
  });
  return router;
}
