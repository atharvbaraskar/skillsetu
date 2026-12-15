// Manual contract check (not part of npm test): the real AI-01 service answers in the shape
// the API expects. Run with the AI service on 127.0.0.1:8100 and the synthetic tuning set built.
import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { documentClient } from '../src/brain.ts';

const ai = documentClient(process.env.AI_ORIGIN ?? 'http://127.0.0.1:8100');
const dir = 'services/ai/data/synthetic_ids/tune/';
const files = readdirSync(dir);
const dupFile = files.find((f) => f.endsWith('_duplicate.jpg'))!;
const base = dupFile.slice(0, 3);
const otherBase = files.find((f) => f.endsWith('_clean.jpg') && !f.startsWith(base))!;
const clean = await ai.analyze(await readFile(dir + base + '_clean.jpg'));
const dup = await ai.analyze(await readFile(dir + dupFile));
const other = await ai.analyze(await readFile(dir + otherBase));
const pasted = await ai.analyze(await readFile(dir + files.find((f) => f.endsWith('_pasted.jpg'))!));
const cmp = await ai.compare(dup.signature.data, [
  { id: 'same-card', data: clean.signature.data },
  { id: 'other-card', data: other.signature.data },
]);
console.log(JSON.stringify({ clean: clean.label, duplicate: dup.label, pasted: pasted.label, pastedReasons: pasted.reasons.map((r) => r.code), heatmapBytes: Buffer.from(pasted.heatmapJpeg ?? '', 'base64').length, matches: cmp.matches }));
