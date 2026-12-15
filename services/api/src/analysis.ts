import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { DocumentRejected, type DocumentAnalyzer, type VideoAnalyzer } from './brain.ts';
import { seal, unseal, type EvidenceStore } from './evidence.ts';

// AI-01 and AI-02 worker (PRODUCT_BLUEPRINT: evidence screening). Takes submitted identity and
// certificate images and demonstration videos from onboarding.analysis_jobs, asks the internal
// AI service for an advisory screening, compares identity cards and video footage with other
// professionals' files, and stores the result as a finding for a human verifier. It never
// changes a case status and never judges skill.

export const MAX_ATTEMPTS = 3;
const STALE_MINUTES = 5;
const CANDIDATES = 500;
const VIDEO_CANDIDATES = 200;
const signatureAad = (evidence: string) => 'card-signature:' + evidence;
const videoAad = (evidence: string) => 'video-signature:' + evidence;

type Outcome = 'idle' | 'completed' | 'retry' | 'failed';

async function record(
  pool: pg.Pool,
  evidence: string,
  finding: { modelVersion: string; reason: string; flagged: boolean; abstained: boolean; label: string | null; details: object; heatmap: string | null },
  before?: (db: pg.PoolClient) => Promise<unknown>,
) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    if (before) await before(db);
    // One finding per evidence and method version, even if a crashed run is repeated.
    await db.query(
      `INSERT INTO verification.findings(evidence,model_version,reason,flagged,confidence,abstained,label,details,heatmap)
       SELECT $1,$2,$3,$4,NULL,$5,$6,$7::jsonb,$8
       WHERE NOT EXISTS (SELECT 1 FROM verification.findings WHERE evidence=$1 AND model_version=$2)`,
      [evidence, finding.modelVersion, finding.reason, finding.flagged, finding.abstained, finding.label, JSON.stringify(finding.details), finding.heatmap],
    );
    await db.query("UPDATE onboarding.analysis_jobs SET state='Completed',updated_at=now(),last_error=NULL WHERE evidence=$1", [evidence]);
    await db.query('COMMIT');
  } catch (e) {
    await db.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    db.release();
  }
}

export async function analyzeNext(pool: pg.Pool, store: EvidenceStore, ai: DocumentAnalyzer, key: Buffer, video?: VideoAnalyzer): Promise<Outcome> {
  const {
    rows: [job],
  } = await pool.query(
    `UPDATE onboarding.analysis_jobs j SET state='Running',attempts=j.attempts+1,updated_at=now()
     WHERE j.evidence=(
       SELECT q.evidence FROM onboarding.analysis_jobs q JOIN onboarding.evidence e ON e.id=q.evidence
       WHERE e.kind=ANY($2::text[]) AND e.ready
         AND ((q.state='Pending' AND q.next_at<=now()) OR (q.state='Running' AND q.updated_at<now()-make_interval(mins=>$1)))
       ORDER BY q.next_at,q.queued_at FOR UPDATE OF q SKIP LOCKED LIMIT 1)
     RETURNING j.evidence,j.attempts`,
    [STALE_MINUTES, video ? ['identity', 'certificate', 'video'] : ['identity', 'certificate']],
  );
  if (!job) return 'idle';
  const id: string = job.evidence;
  if (job.attempts > MAX_ATTEMPTS) {
    await pool.query("UPDATE onboarding.analysis_jobs SET state='Failed',updated_at=now(),last_error='attempts_exhausted' WHERE evidence=$1", [id]);
    return 'failed';
  }
  const {
    rows: [file],
  } = await pool.query('SELECT owner,kind,mime FROM onboarding.evidence WHERE id=$1', [id]);
  try {
    if (file.kind === 'video' && video) {
      await analyzeVideo(pool, store, video, key, id, file.owner);
      return 'completed';
    }
    if (!String(file.mime).startsWith('image/')) {
      await record(pool, id, {
        modelVersion: 'doc-v1',
        reason: 'PDF files are not screened automatically. Inspect the document by hand.',
        flagged: false,
        abstained: true,
        label: null,
        details: { skipped: 'pdf', advisory: true },
        heatmap: null,
      });
      return 'completed';
    }
    const bytes = await store.get(id);
    const result = await ai.analyze(bytes);
    const reasons = [...result.reasons];
    let label = result.label;
    let near: { evidence: string; owner: string; distance: number }[] = [];
    let signature: { owner: string; version: string; sealed: Buffer; cardFound: boolean } | undefined;
    const storeSignature = (db: pg.PoolClient) =>
      signature
        ? db.query(
            'INSERT INTO verification.document_signatures(evidence,owner,version,sealed,card_found) VALUES($1,$2,$3,$4,$5) ON CONFLICT (evidence) DO NOTHING',
            [id, signature.owner, signature.version, signature.sealed, signature.cardFound],
          )
        : Promise.resolve();
    if (file.kind === 'identity') {
      const { rows } = await pool.query(
        `SELECT s.evidence,s.owner,s.sealed FROM verification.document_signatures s
         WHERE s.version=$1 AND s.owner<>$2 AND EXISTS (SELECT 1 FROM onboarding.submitted_evidence se WHERE se.evidence=s.evidence)
         ORDER BY s.created_at DESC LIMIT $3`,
        [result.signature.version, file.owner, CANDIDATES],
      );
      if (rows.length) {
        const owners = new Map<string, string>(rows.map((r) => [r.evidence as string, r.owner as string]));
        const compared = await ai.compare(
          result.signature.data,
          rows.map((r) => ({ id: r.evidence, data: unseal(key, signatureAad(r.evidence), r.sealed).toString('utf8') })),
        );
        near = compared.matches
          .filter((m) => owners.has(m.id))
          .map((m) => ({ evidence: m.id, owner: owners.get(m.id) ?? '', distance: m.distance }));
      }
      if (near.length) {
        if (label !== 'Insufficient quality') label = 'Suspicious anomaly';
        reasons.unshift({
          code: 'near_duplicate',
          text: `Looks like the same card as ${near.length} identity document${near.length === 1 ? '' : 's'} submitted by other professionals. Compare them before deciding.`,
          level: 'strong',
        });
      }
      signature = {
        owner: file.owner,
        version: result.signature.version,
        sealed: seal(key, signatureAad(id), Buffer.from(result.signature.data, 'utf8')),
        cardFound: result.signature.cardFound,
      };
    }
    let heatmap: string | null = null;
    if (result.heatmapJpeg) {
      heatmap = randomUUID();
      await store.put(heatmap, Buffer.from(result.heatmapJpeg, 'base64'));
    }
    const flagged = label === 'Needs manual inspection' || label === 'Suspicious anomaly';
    const headline = reasons.find((r) => r.level !== 'info') ?? reasons[0];
    await record(
      pool,
      id,
      {
        modelVersion: result.methodVersion,
        reason: (label + (headline ? ': ' + headline.text : '')).slice(0, 1000),
        flagged,
        abstained: label === 'Insufficient quality',
        label,
        details: {
          reasons,
          scores: result.scores,
          software: result.software,
          regions: result.regions,
          nearDuplicates: near,
          cardFound: result.signature.cardFound,
          latencyMs: result.latencyMs,
          advisory: true,
        },
        heatmap,
      },
      storeSignature,
    );
    return 'completed';
  } catch (e) {
    if (e instanceof DocumentRejected) {
      const isVideo = file.kind === 'video';
      await record(pool, id, {
        modelVersion: isVideo ? 'video-v2' : 'doc-v1',
        reason: isVideo ? 'The review assistant could not read this video. Watch it by hand.' : 'The screening service could not read this image. Inspect the document by hand.',
        flagged: false,
        abstained: true,
        label: null,
        details: { skipped: 'unreadable', advisory: true },
        heatmap: null,
      });
      return 'completed';
    }
    const message = (e instanceof Error ? e.message : 'error').replace(/[^\w.-]/g, '_').slice(0, 200);
    const last = job.attempts >= MAX_ATTEMPTS;
    await pool.query(
      `UPDATE onboarding.analysis_jobs SET state=$2,last_error=$3,updated_at=now(),next_at=now()+make_interval(mins=>$4) WHERE evidence=$1`,
      [id, last ? 'Failed' : 'Pending', message, 2 * job.attempts],
    );
    return last ? 'failed' : 'retry';
  }
}

// Processes up to `limit` due jobs, one at a time (the AI service is CPU bound).
export async function analysisTick(pool: pg.Pool, store: EvidenceStore, ai: DocumentAnalyzer, key: Buffer, limit = 5, video?: VideoAnalyzer) {
  const counts = { completed: 0, retry: 0, failed: 0 };
  for (let i = 0; i < limit; i++) {
    const outcome = await analyzeNext(pool, store, ai, key, video);
    if (outcome === 'idle') break;
    if (outcome === 'completed') counts.completed++;
    else if (outcome === 'retry') counts.retry++;
    else counts.failed++;
  }
  return counts;
}

// AI-02: a demonstration video. The result says whether the recording is usable evidence and
// where the reviewer should look; the same footage under another account is flagged.
async function analyzeVideo(pool: pg.Pool, store: EvidenceStore, video: VideoAnalyzer, key: Buffer, id: string, owner: string) {
  const bytes = await store.get(id);
  const result = await video.analyze(bytes);
  let near: { evidence: string; owner: string; overlap: number }[] = [];
  if (result.signature.frames >= 3) {
    const { rows } = await pool.query(
      `SELECT s.evidence,s.owner,s.sealed FROM verification.video_signatures s
       WHERE s.version=$1 AND s.owner<>$2 AND s.frames>=3 AND EXISTS (SELECT 1 FROM onboarding.submitted_evidence se WHERE se.evidence=s.evidence)
       ORDER BY s.created_at DESC LIMIT $3`,
      [result.signature.version, owner, VIDEO_CANDIDATES],
    );
    if (rows.length) {
      const owners = new Map<string, string>(rows.map((r) => [r.evidence as string, r.owner as string]));
      const compared = await video.compare(
        result.signature.data,
        rows.map((r) => ({ id: r.evidence, data: unseal(key, videoAad(r.evidence), r.sealed).toString('utf8') })),
      );
      near = compared.matches.filter((m) => owners.has(m.id)).map((m) => ({ evidence: m.id, owner: owners.get(m.id) ?? '', overlap: m.overlap }));
    }
  }
  const reasons = [...result.reasons];
  let label = result.label;
  if (near.length) {
    if (label !== 'Insufficient quality') label = 'Suspicious anomaly';
    reasons.unshift({
      code: 'duplicate_footage',
      text: `The same footage appears in ${near.length} video${near.length === 1 ? '' : 's'} submitted by other professionals. Compare them before deciding.`,
      level: 'strong',
    });
  }
  const sealed = seal(key, videoAad(id), Buffer.from(result.signature.data, 'utf8'));
  const headline = reasons.find((r) => r.level !== 'info') ?? reasons[0];
  await record(
    pool,
    id,
    {
      modelVersion: result.methodVersion,
      reason: (label + (headline ? ': ' + headline.text : '')).slice(0, 1000),
      flagged: label === 'Needs manual inspection' || label === 'Suspicious anomaly',
      abstained: label === 'Insufficient quality',
      label,
      details: {
        kind: 'video',
        reasons,
        quality: result.quality,
        media: result.media,
        segments: result.segments,
        moments: result.moments,
        checks: result.checks,
        trade: result.trade,
        nearDuplicates: near,
        latencyMs: result.latencyMs,
        advisory: true,
      },
      heatmap: null,
    },
    (db) =>
      db.query(
        'INSERT INTO verification.video_signatures(evidence,owner,version,sealed,frames) VALUES($1,$2,$3,$4,$5) ON CONFLICT (evidence) DO NOTHING',
        [id, owner, result.signature.version, sealed, result.signature.frames],
      ),
  );
}
