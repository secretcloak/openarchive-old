import 'server-only';
import type { MetadataRoute } from 'next';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/db';
import { CATEGORIES } from '@/lib/categories';
import { INFO_PAGES } from '@/lib/info-pages';
import { env } from './env';

const { items, collections } = schema;

/** A sitemap file may hold at most 50,000 addresses; leave room for the fixed pages. */
export const SITEMAP_ITEM_LIMIT = 45_000;

/**
 * Everything search engines should find (FR-30): fixed pages, library sections, published
 * items and public collections. Drafts, rejected or removed items, private and link-only
 * collections, accounts and admin pages are never listed.
 */
export async function sitemapEntries(): Promise<MetadataRoute.Sitemap> {
  const base = env.APP_URL;
  const [itemRows, collectionRows] = await Promise.all([
    db.select({ slug: items.slug, updatedAt: items.updatedAt }).from(items)
      .where(eq(items.status, 'approved')).orderBy(desc(items.publishedAt)).limit(SITEMAP_ITEM_LIMIT),
    db.select({ slug: collections.slug, updatedAt: collections.updatedAt }).from(collections)
      .where(and(eq(collections.visibility, 'public'), sql`EXISTS (SELECT 1 FROM collection_items ci WHERE ci.collection_id = ${collections.id})`))
      .orderBy(desc(collections.updatedAt)).limit(5_000),
  ]);
  return [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/search`, changeFrequency: 'daily', priority: 0.5 },
    { url: `${base}/collections`, changeFrequency: 'daily', priority: 0.6 },
    { url: `${base}/archive`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${base}/link-doctor`, changeFrequency: 'monthly', priority: 0.5 },
    ...CATEGORIES.map((c) => ({ url: `${base}/library/${c.slug}`, changeFrequency: 'daily' as const, priority: 0.8 })),
    ...INFO_PAGES.map((p) => ({ url: `${base}${p.href}`, changeFrequency: 'monthly' as const, priority: 0.3 })),
    ...itemRows.map((r) => ({ url: `${base}/items/${r.slug}`, lastModified: r.updatedAt, changeFrequency: 'monthly' as const, priority: 0.7 })),
    ...collectionRows.map((r) => ({ url: `${base}/collections/${r.slug}`, lastModified: r.updatedAt, changeFrequency: 'weekly' as const, priority: 0.5 })),
  ];
}

/** robots.txt (FR-30): crawl the public site, skip private, transactional and replay pages. */
export function robotsRules(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/admin', '/account', '/upload', '/report', '/api/', '/replay/',
          '/login', '/register', '/forgot-password', '/reset-password', '/verify-email', '/check-email',
          '/items/*/file', '/items/*/download', '/items/*/edit', '/collections/*/edit',
        ],
      },
    ],
    sitemap: `${env.APP_URL}/sitemap.xml`,
    host: env.APP_URL,
  };
}
