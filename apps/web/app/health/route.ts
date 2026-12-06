import type { HealthResponse } from '@skillsetu/contracts';
export function GET(){return Response.json({status:'ok',service:'web',phase:1} satisfies HealthResponse)}
