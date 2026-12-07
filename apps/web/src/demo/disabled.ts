// Stands in for src/demo/router in every build without DEMO_MODE=1 on a development server (next.config.ts), so no
// fictional record or demo route ever reaches a production or staging build.
export function demoResponse(): Response { throw new Error('Demo mode is not part of this build.'); }
