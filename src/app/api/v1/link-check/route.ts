import { apiRateLimit } from '@/lib/server/api';
import { getCurrentUser } from '@/lib/server/dal';
import { LinkCheckError, runLinkDoctor } from '@/lib/server/link-check';
import { problem } from '@/lib/server/problem';
import { clientIp } from '@/lib/server/request';

/**
 * POST /api/v1/link-check (FR-24)
 * Body: {"urls": ["https://…", …]} or {"text": "a bibliography…"}, optional "at": "2024-05-01".
 * Answers with each link's status and the archived copy closest to "at" (default: now).
 */
export async function POST(req: Request) {
  const limited = await apiRateLimit(req);
  if (limited) return limited;
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) {
    return problem(415, 'Unsupported Media Type', 'Send JSON: {"urls": ["https://…"]} or {"text": "…"}', req);
  }
  const body = await req.json().catch(() => null);
  const urls = Array.isArray(body?.urls) ? body.urls.filter((u: unknown): u is string => typeof u === 'string') : null;
  const text = typeof body?.text === 'string' ? body.text : urls?.join('\n') ?? '';
  const at = typeof body?.at === 'string' ? new Date(body.at) : undefined;
  if (at && Number.isNaN(at.getTime())) return problem(422, 'Unprocessable Content', '"at" must be a date such as 2024-05-01.', req);
  try {
    const user = await getCurrentUser();
    const result = await runLinkDoctor(text.slice(0, 100_000), { userId: user?.id ?? null, ip: await clientIp(), at });
    return Response.json(
      { at: result.at.toISOString(), count: result.results.length, results: result.results },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    if (err instanceof LinkCheckError) return problem(err.status, err.status === 429 ? 'Too Many Requests' : 'Unprocessable Content', err.message, req);
    throw err;
  }
}
