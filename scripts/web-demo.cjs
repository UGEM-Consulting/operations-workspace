// The live demo (AGENTS.md "Live demo"): the web app's development server with fictional records, on this computer only.
// Every setting here is a placeholder: the demo never calls the API, so no real address or secret is needed or read.
const { spawn } = require('node:child_process');
const { lstatSync } = require('node:fs');
const path = require('node:path');
require('./check-node.cjs');
const port = process.env.DEMO_PORT || '3100';
const env = { ...process.env, DEMO_MODE: '1', NODE_ENV: 'development',
  API_BASE_URL: 'http://127.0.0.1:9', BFF_SHARED_SECRET: 'demo-placeholder-not-a-secret-000000', WEB_ORIGIN: `http://localhost:${port},http://127.0.0.1:${port}` };
// A hosted deployment's setting must never reach the demo; the web app refuses to run the demo with one.
delete env.DEPLOYMENT_PURPOSE;
const next = require.resolve('next/dist/bin/next', { paths: [path.join(__dirname, '../apps/web')] });
// The visual check's demo compiles with Turbopack (less memory). It refuses a linked node_modules, which some worktrees have: webpack there.
const installed = lstatSync(path.join(__dirname, '../node_modules'), { throwIfNoEntry: false });
const turbopack = process.env.DEMO_FOR_CHECK === '1' && !!installed && !installed.isSymbolicLink();
const child = spawn(process.execPath, [next, 'dev', turbopack ? '--turbopack' : '--webpack', '--port', port], { cwd: path.join(__dirname, '../apps/web'), env, stdio: 'inherit' });
child.on('exit', code => process.exit(code ?? 0));
