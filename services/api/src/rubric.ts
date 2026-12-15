// Demonstration rubric for skill videos (video-rubric-v1). Five items can be measured on the
// recording by AI-02 and are shown as suggestions; the rest need a person who watches the video.
// Every item is marked by the verifier. Nothing here decides a case or judges skill on its own.

export const RUBRIC_VERSION = 'video-rubric-v1';
export const MACHINE_ITEMS = ['duration', 'visible', 'steady', 'continuous', 'activity'] as const;
export const MARKS = ['met', 'not_met', 'unclear'] as const;
export type Mark = (typeof MARKS)[number];

const MACHINE_TEXT = new Map<string, string>([
  ['duration', 'Long enough to show the task (at least 20 seconds)'],
  ['visible', 'Work area lit and visible for most of the video'],
  ['steady', 'Camera steady enough to follow the work'],
  ['continuous', 'One continuous recording: not a still picture, a slideshow or repeated footage'],
  ['activity', 'Hands-on activity is visible'],
]);

// The safe setup each trade's practical demonstration asks for (matches onboarding.skills instructions).
const SAFE_SETUP = new Map<string, string>([
  ['electrician', 'Uses a disconnected board: no live electricity'],
  ['plumber', 'Uses a dry practice pipe or a loose tap: no mains water pressure'],
  ['ac-technician', 'Does not open a powered or pressurised unit'],
  ['appliance-technician', 'The appliance is unplugged throughout'],
  ['carpenter', 'Works on a loose sample or scrap wood and handles blades safely'],
  ['mason', 'Works on a small dry sample at ground level'],
  ['mechanic', 'Works on a loose wheel or loose fasteners; no raised vehicle'],
  ['painter', 'Works on a small practice board or sample panel'],
]);

export type RubricItem = { id: string; text: string; source: 'machine' | 'reviewer' };

export function rubricFor(skill: { trade: string; instruction: string }): RubricItem[] {
  return [
    ...MACHINE_ITEMS.map((id) => ({ id, text: MACHINE_TEXT.get(id) ?? id, source: 'machine' as const })),
    { id: 'task', text: `Does the task asked for: ${skill.instruction}`, source: 'reviewer' },
    { id: 'safe_setup', text: SAFE_SETUP.get(skill.trade) ?? 'Uses the safe practice setup the task asks for', source: 'reviewer' },
    { id: 'tools', text: 'Uses tools suited to the trade and handles them safely', source: 'reviewer' },
    { id: 'result', text: 'Shows the finished result or explains the outcome', source: 'reviewer' },
    { id: 'own_work', text: "Looks like the applicant's own recording: no watermark and no sign it was taken from elsewhere", source: 'reviewer' },
  ];
}
