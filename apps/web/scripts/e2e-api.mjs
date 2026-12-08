// Starts the care-network API for end-to-end tests on a fresh SQLite database (port E2E_API_PORT, default 8100,
// so an API you are running yourself on 8000 can stay up).
// Python: $PYTHON, else ml/.venv (where FastAPI is installed in this repo), else "python".
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { apiDir as api, E2E_ENV, python, tmp } from './e2e-env.mjs';

rmSync(tmp, { recursive: true, force: true });
mkdirSync(join(tmp, 'uploads'), { recursive: true });

const child = spawn(python, ['-m', 'uvicorn', 'app.main:app', '--port', process.env.E2E_API_PORT || '8100', '--host', '127.0.0.1'], {
  cwd: api,
  env: { ...process.env, ...E2E_ENV },
  stdio: 'inherit',
});
const stop = () => child.kill();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('exit', stop);
child.on('exit', (code) => process.exit(code ?? 0));
