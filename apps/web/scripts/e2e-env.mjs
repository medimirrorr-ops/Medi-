// Shared by scripts/e2e-api.mjs (starts the API) and e2e/care.spec.ts (verifies accounts with the ops CLI).
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const repo = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const apiDir = join(repo, 'services', 'api');
const venv = ['Scripts/python.exe', 'bin/python'].map((p) => join(repo, 'ml', '.venv', p)).find((p) => existsSync(p));
export const python = process.env.PYTHON ?? venv ?? 'python';
export const tmp = join(apiDir, '.e2e');
export const E2E_ENV = {
  DATABASE_URL: `sqlite:///${join(tmp, 'e2e.db').replace(/\\/g, '/')}`,
  UPLOAD_DIR: join(tmp, 'uploads'),
  RATE_LIMIT_PER_MIN: '100000',
  JWT_SECRET: 'e2e-only-secret',
  APP_ENV: 'test', // ignore services/api/.env (no real AI key or database during tests)
  ALLOWED_ORIGINS: 'http://localhost:3100,http://127.0.0.1:3100',
  ANTHROPIC_API_KEY: '',
};
