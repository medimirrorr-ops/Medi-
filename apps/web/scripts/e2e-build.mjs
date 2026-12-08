// Production build for the end-to-end tests: its own folder (.next-e2e) and the test API (port 8100), so the
// `next dev` and the API you may be running on ports 3000 and 8000 keep working.
import { execSync } from 'node:child_process';

execSync('npm run build', {
  stdio: 'inherit',
  env: { ...process.env, NEXT_DIST_DIR: '.next-e2e', API_URL: 'http://127.0.0.1:8100' },
});
