import pkg from '../../../../package.json';

/** Public REST API root (FR-28). */
export function GET() {
  return Response.json({
    name: 'OpenArchive API',
    version: 'v1',
    build: pkg.version,
    endpoints: {
      items: '/api/v1/items{?q,type,language,license,tag,year_from,year_to,sort,page,limit}',
      item: '/api/v1/items/{id}',
      snapshots: '/api/v1/snapshots?url={url}',
      snapshot: '/api/v1/snapshots/{id}',
      snapshot_diff: '/api/v1/snapshots/{id}/diff?to={id}',
      captures: 'POST /api/v1/captures (signed in)',
      capture: '/api/v1/captures/{id}',
      capture_events: '/api/v1/captures/{id}/events (Server-Sent Events)',
      link_check: 'POST /api/v1/link-check {urls|text, at?}',
    },
    documentation: 'https://github.com/secretcloak/openarchive/blob/main/docs/API.md',
  });
}
