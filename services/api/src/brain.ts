import { z } from 'zod';

// Client for the FastAPI "SkillSetu Brain". Every answer is advisory. When the
// service is slow or down the caller falls back to manual trade selection (FR-07).
const trades = ['electrician', 'plumber', 'carpenter', 'painter', 'ac-technician', 'appliance-technician', 'mechanic', 'mason'] as const;
const interpretation = z.object({
  trade: z.enum(trades).nullable(),
  alternatives: z.array(z.enum(trades)).max(7),
  // Always three quick-pick trades from problem-lexicon-v2; older AI images omit it.
  suggestions: z.array(z.enum(trades)).max(3).default([]),
  skills: z.array(z.string().regex(/^[a-z][a-z-]{1,39}$/)).max(16),
  symptoms: z.array(z.string().max(40)).max(20),
  objects: z.array(z.string().max(60)).max(10),
  urgency: z.enum(['normal', 'high', 'emergency']),
  urgencyReasons: z.array(z.string().max(120)).max(5),
  hazards: z.array(z.string().max(20)).max(5),
  safety: z.array(z.string().max(400)).max(5),
  language: z.enum(['en', 'hi', 'mr', 'hinglish']),
  confidence: z.number().min(0).max(1),
  confidenceKind: z.literal('heuristic'),
  clarifyingQuestion: z.string().max(400).nullable(),
  reasons: z.array(z.string().max(300)).max(5),
  method: z.string().max(60),
  modelVersion: z.string().max(60),
  advisory: z.literal(true),
  latencyMs: z.number().nonnegative(),
});
export type Interpretation = z.infer<typeof interpretation>;
export interface Brain {
  classify(text: string): Promise<Interpretation | null>;
}

// 5 s: the AI service may ask an optional local model, which has its own 4 s limit.
export function brainClient(origin: string, timeoutMs = 5000): Brain {
  return {
    async classify(text) {
      try {
        const response = await fetch(origin + '/v1/classify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) return null;
        const parsed = interpretation.safeParse(await response.json());
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    },
  };
}

// Help assistant rewording (Phase F). The AI service asks its optional local Ollama model and
// answers {text: null} when none is configured. The API checks the result again (acceptRephrase).
export function helpRephraser(origin: string, timeoutMs = 5000) {
  const answer = z.object({ text: z.string().max(2000).nullable() });
  return async (text: string, locale: 'en' | 'hi' | 'mr') => {
    try {
      const response = await fetch(origin + '/v1/help/rephrase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, locale }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return null;
      const parsed = answer.safeParse(await response.json());
      return parsed.success ? parsed.data.text : null;
    } catch {
      return null;
    }
  };
}

// AI-01 document screening. Advisory only: the result is shown to a verifier, who decides.
const documentLabel = z.enum(['No obvious anomaly', 'Needs manual inspection', 'Suspicious anomaly', 'Insufficient quality']);
const documentResult = z.object({
  label: documentLabel,
  reasons: z.array(z.object({ code: z.string().regex(/^[a-z_]{2,40}$/), text: z.string().max(300), level: z.enum(['quality', 'strong', 'moderate', 'info']) })).max(20),
  scores: z.record(z.string().max(40), z.number().nullable()),
  software: z.string().max(80).nullable(),
  regions: z.array(z.array(z.number().int()).length(4)).max(10),
  signature: z.object({ version: z.string().regex(/^[a-z0-9-]{1,20}$/), width: z.number().int(), height: z.number().int(), cardFound: z.boolean(), data: z.string().max(40000) }),
  heatmapJpeg: z.string().max(2_000_000).nullable(),
  methodVersion: z.string().max(40),
  advisory: z.literal(true),
  latencyMs: z.number().nonnegative(),
});
export type DocumentResult = z.infer<typeof documentResult>;
const compareResult = z.object({
  matches: z.array(z.object({ id: z.string().max(64), distance: z.number() })).max(500),
  limit: z.number(),
  advisory: z.literal(true),
});
export interface DocumentAnalyzer {
  analyze(bytes: Buffer): Promise<DocumentResult>;
  compare(signature: string, candidates: { id: string; data: string }[]): Promise<{ matches: { id: string; distance: number }[]; limit: number }>;
}
// Throws on failure so the job is retried; never falls back to a made-up result.
export function documentClient(origin: string, timeoutMs = 30000): DocumentAnalyzer {
  return {
    async analyze(bytes) {
      const response = await fetch(origin + '/v1/documents/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(bytes),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 422 || response.status === 413) throw new DocumentRejected('ai_' + response.status);
      if (!response.ok) throw Error('ai_status_' + response.status);
      return documentResult.parse(await response.json());
    },
    async compare(signature, candidates) {
      const response = await fetch(origin + '/v1/documents/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 'card-sig-1', data: signature, candidates }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw Error('ai_status_' + response.status);
      return compareResult.parse(await response.json());
    },
  };
}
// The AI service refused the file itself (not an image it can read): retrying will not help.
export class DocumentRejected extends Error {}

// AI-02 skill-video review. Advisory only: says whether the recording is usable evidence and
// where to look; it never judges skill. The reviewer marks the rubric and the case is decided by a person.
const clock = z.number().nonnegative().max(100000);
const videoResult = z.object({
  label: documentLabel,
  reasons: z.array(z.object({ code: z.string().regex(/^[a-z_]{2,40}$/), text: z.string().max(300), level: z.enum(['strong', 'moderate', 'info']) })).max(20),
  quality: z.object({ score: z.number().int().min(0).max(100), usableShare: z.number(), steadyShare: z.number(), activityShare: z.number(), stillShare: z.number(), repeatShare: z.number() }),
  media: z.object({ durationS: clock, analysedS: clock, width: z.number().int().nonnegative(), height: z.number().int().nonnegative(), fps: z.number().nonnegative(), samples: z.number().int().nonnegative() }),
  segments: z.array(z.object({ start: clock, end: clock, kind: z.enum(['dark', 'bright', 'blur', 'no_detail', 'still', 'camera_moving', 'activity', 'no_activity']) })).max(120),
  moments: z.array(z.object({ start: clock, end: clock, kind: z.enum(['check', 'warning', 'activity', 'result']), text: z.string().max(200) })).max(8),
  checks: z.array(z.object({ id: z.enum(['duration', 'visible', 'steady', 'continuous', 'activity']), status: z.enum(['met', 'not_met']), evidence: z.string().max(120) })).length(5),
  trade: z.object({ assessed: z.literal(false), reason: z.string().max(300) }),
  signature: z.object({ version: z.string().regex(/^[a-z0-9-]{1,20}$/), frames: z.number().int().min(0).max(8), data: z.string().max(24000) }),
  methodVersion: z.string().max(40),
  advisory: z.literal(true),
  latencyMs: z.number().nonnegative(),
});
export type VideoResult = z.infer<typeof videoResult>;
const videoCompareResult = z.object({
  matches: z.array(z.object({ id: z.string().max(64), overlap: z.number().min(0).max(1) })).max(200),
  limit: z.number(),
  advisory: z.literal(true),
});
export interface VideoAnalyzer {
  analyze(bytes: Buffer): Promise<VideoResult>;
  compare(signature: string, candidates: { id: string; data: string }[]): Promise<{ matches: { id: string; overlap: number }[]; limit: number }>;
}
// Throws on failure so the job is retried; never falls back to a made-up result.
export function videoClient(origin: string, timeoutMs = 120000): VideoAnalyzer {
  return {
    async analyze(bytes) {
      const response = await fetch(origin + '/v1/videos/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: new Uint8Array(bytes),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 422 || response.status === 413) throw new DocumentRejected('ai_' + response.status);
      if (!response.ok) throw Error('ai_status_' + response.status);
      return videoResult.parse(await response.json());
    },
    async compare(signature, candidates) {
      const response = await fetch(origin + '/v1/videos/compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 'vid-sig-1', data: signature, candidates }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw Error('ai_status_' + response.status);
      return videoCompareResult.parse(await response.json());
    },
  };
}
