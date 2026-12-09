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
