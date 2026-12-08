/**
 * Page access rules (FR-03), checked by src/proxy.ts before a page renders.
 * Anything not listed as public needs a signed-in user (deny by default). This is a fast,
 * cookie-only first check; pages and server actions confirm the user and role on the server
 * through the Data Access Layer (src/lib/server/dal.ts).
 */
export const PUBLIC_PATHS: RegExp[] = [
  /^\/$/,
  /^\/(login|register|verify-email|check-email|forgot-password|reset-password)$/,
  /^\/(search|library|items|collections|archive|web|replay|report|link-doctor|about|help|contact|terms|privacy|copyright)(\/.*)?$/,
  /^\/(healthz|robots\.txt|sitemap\.xml|manifest\.webmanifest|favicon\.svg|icon.*|apple-icon.*|opengraph-image.*|twitter-image.*)$/,
  /^\/api\/v1(\/.*)?$/, // API routes check access themselves and answer with 401/403
];

export const ADMIN_PATHS: RegExp[] = [/^\/admin(\/.*)?$/];

export type Access = 'public' | 'user' | 'admin';

export function accessFor(pathname: string): Access {
  if (ADMIN_PATHS.some((r) => r.test(pathname))) return 'admin';
  if (PUBLIC_PATHS.some((r) => r.test(pathname))) return 'public';
  return 'user';
}

/** Only allow redirects back to pages on this site after logging in. */
export function safeNext(next: unknown): string {
  return typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/';
}
