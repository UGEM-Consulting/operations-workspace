import 'server-only';
/**
 * The live demo (AGENTS.md "Live demo"): DEMO_MODE=1 on `next dev` on this computer only. Pages and the BFF then answer
 * from fictional records in src/demo instead of the API. It refuses to run in a production build or any hosted deployment.
 */
export function isDemo(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.DEMO_MODE !== '1') return false;
  if (env.NODE_ENV === 'production' || env.DEPLOYMENT_PURPOSE) throw new Error('Demo mode runs only on a local development server.');
  return true;
}
/** The plain, non-secret cookie that keeps the demo's chosen role. */
export const DEMO_ROLE_COOKIE = 'workspace-demo-role';
/** The in-process router; a normal build replaces src/demo/router with src/demo/disabled (next.config.ts). */
export async function demoFetch(method: string, path: string, role: string | undefined, body?: string): Promise<Response> {
  const { demoResponse } = await import('@/demo/router');
  return demoResponse(method, path, role, body);
}
