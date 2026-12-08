// Novu bridge: Novu Cloud calls this endpoint to run the workflow in src/lib/novu-workflow.ts. Requests are
// signed with NOVU_SECRET_KEY (checked by @novu/framework in production). Without that key the endpoint answers
// 404, and the Novu bridge is never created (it refuses to start without a key, which would break the build).
import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

type Handler = (req: NextRequest, ctx: unknown) => Promise<Response>;
let bridge: Promise<{ GET: Handler; POST: Handler; OPTIONS: Handler }> | null = null;

function load() {
  bridge ??= Promise.all([import('@novu/framework/next'), import('@/lib/novu-workflow')]).then(
    ([{ serve }, { notice }]) => serve({ workflows: [notice] }) as unknown as { GET: Handler; POST: Handler; OPTIONS: Handler },
  );
  return bridge;
}

function handle(method: 'GET' | 'POST' | 'OPTIONS') {
  return async (req: NextRequest, ctx: unknown) => {
    if (!process.env.NOVU_SECRET_KEY) return new Response('Not found', { status: 404 });
    return (await load())[method](req, ctx);
  };
}

export const GET = handle('GET');
export const POST = handle('POST');
export const OPTIONS = handle('OPTIONS');
