'use strict';
/**
 * Library items: upload, browse, view, download and search (FR-06 to FR-09, FR-11, FR-12, FR-14, FR-15).
 */
const crypto = require('node:crypto');
const db = require('../db');
const { getCategory, CATEGORIES } = require('./categories');
const { getLicense } = require('./licenses');

const PAGE_SIZE = 24;
const LANGUAGES = {
  en: 'English', ar: 'Arabic', de: 'German', es: 'Spanish', fr: 'French', hi: 'Hindi',
  it: 'Italian', ja: 'Japanese', pt: 'Portuguese', ru: 'Russian', ur: 'Urdu', zh: 'Chinese', other: 'Other',
};
const SORTS = {
  relevance: 'rank DESC, i.published_at DESC',
  newest: 'i.published_at DESC',
  oldest: 'i.published_at ASC',
  views: 'i.view_count DESC, i.published_at DESC',
  title: 'i.title ASC',
};

class ValidationError extends Error {
  constructor(errors) {
    super('Validation failed');
    this.errors = errors;
  }
}

const PUBLIC_COLUMNS = `i.id, i.slug, i.title, i.creator, i.description, i.type, i.language, i.year,
  i.license, i.tags, i.status, i.rejection_reason, i.sha256, i.size_bytes, i.mime, i.view_count,
  i.download_count, i.created_at, i.published_at, i.owner_id, u.username AS owner_username`;

function slugify(title) {
  const base = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'item';
  return `${base}-${crypto.randomBytes(3).toString('hex')}`;
}

function parseTags(input) {
  const list = Array.isArray(input) ? input : String(input || '').split(',');
  return [...new Set(list.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 15).map((t) => t.slice(0, 40));
}

/** Validates item metadata from a form or API body. Returns clean values or throws. */
function validateMetadata(input, { requireDeclaration = true } = {}) {
  const errors = {};
  const title = String(input.title || '').trim();
  const creator = String(input.creator || '').trim();
  const description = String(input.description || '').trim();
  const type = String(input.type || '');
  const language = String(input.language || 'en');
  const license = String(input.license || '');
  const yearRaw = String(input.year || '').trim();
  const year = yearRaw ? Number(yearRaw) : null;

  if (title.length < 2 || title.length > 200) errors.title = 'Enter a title between 2 and 200 characters.';
  if (creator.length > 200) errors.creator = 'Keep the creator under 200 characters.';
  if (description.length > 5000) errors.description = 'Keep the description under 5,000 characters.';
  if (!getCategory(type)) errors.type = 'Choose a category.';
  if (!LANGUAGES[language]) errors.language = 'Choose a language.';
  if (!getLicense(license)) errors.license = 'Choose an open licence. “All rights reserved” material is not accepted.';
  if (yearRaw && (!Number.isInteger(year) || year < -3000 || year > new Date().getFullYear())) {
    errors.year = 'Enter a year such as 1923.';
  }
  if (requireDeclaration && !['on', 'true', true].includes(input.declaration)) {
    errors.declaration = 'Confirm that you have the right to share this file under the chosen licence.';
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return { title, creator: creator || null, description: description || null, type, language, license, year, tags: parseTags(input.tags) };
}

/** Creates a pending item for a stored file (FR-14, FR-15). */
async function createItem({ ownerId, metadata, file }) {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO resources (sha256, mime, size_bytes, storage_path, refcount)
       VALUES ($1, $2, $3, $4, 1)
       ON CONFLICT (sha256) DO UPDATE SET refcount = resources.refcount + 1`,
      [file.sha256, file.mime, file.size, file.path],
    );
    const { rows } = await client.query(
      `INSERT INTO items (slug, owner_id, title, creator, description, type, language, year, license, tags,
                          sha256, size_bytes, mime, original_filename)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING *`,
      [slugify(metadata.title), ownerId, metadata.title, metadata.creator, metadata.description, metadata.type,
        metadata.language, metadata.year, metadata.license, metadata.tags, file.sha256, file.size, file.mime,
        file.originalName ? file.originalName.slice(0, 255) : null],
    );
    await client.query('COMMIT');
    return rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/** Finds an item by slug. Pending and rejected items are visible only to their owner and admins. */
async function getItem(slug, viewer) {
  const { rows } = await db.query(
    `SELECT ${PUBLIC_COLUMNS}, r.storage_path FROM items i
     LEFT JOIN users u ON u.id = i.owner_id
     LEFT JOIN resources r ON r.sha256 = i.sha256
     WHERE i.slug = $1`,
    [slug],
  );
  const item = rows[0];
  if (!item) return null;
  if (item.status !== 'approved') {
    const allowed = viewer && (viewer.role === 'admin' || String(viewer.id) === String(item.owner_id));
    if (!allowed) return null;
  }
  return item;
}

async function recordView(itemId) {
  await db.query('UPDATE items SET view_count = view_count + 1 WHERE id = $1', [itemId]);
  await db.query(
    `INSERT INTO item_daily_stats (item_id, views) VALUES ($1, 1)
     ON CONFLICT (item_id, day) DO UPDATE SET views = item_daily_stats.views + 1`,
    [itemId],
  );
}

async function recordDownload(itemId) {
  await db.query('UPDATE items SET download_count = download_count + 1 WHERE id = $1', [itemId]);
  await db.query(
    `INSERT INTO item_daily_stats (item_id, downloads) VALUES ($1, 1)
     ON CONFLICT (item_id, day) DO UPDATE SET downloads = item_daily_stats.downloads + 1`,
    [itemId],
  );
}

/** Normalises search parameters from a query string so the state can live in the URL (FR-12). */
function parseSearchParams(query) {
  const q = String(query.q || '').trim().slice(0, 200);
  const type = getCategory(query.type) ? query.type : '';
  const language = LANGUAGES[query.language] ? query.language : '';
  const license = getLicense(query.license) ? query.license : '';
  const yearFrom = /^-?\d{1,4}$/.test(query.year_from || '') ? Number(query.year_from) : null;
  const yearTo = /^-?\d{1,4}$/.test(query.year_to || '') ? Number(query.year_to) : null;
  let sort = SORTS[query.sort] ? query.sort : q ? 'relevance' : 'newest';
  if (sort === 'relevance' && !q) sort = 'newest';
  const page = Math.max(1, Math.min(1000, Number.parseInt(query.page, 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(query.limit, 10) || PAGE_SIZE));
  return { q, type, language, license, yearFrom, yearTo, sort, page, limit };
}

/**
 * Ranked keyword search with filters (FR-11, FR-12). websearch_to_tsquery understands
 * "quoted phrases", -excluded words and OR. Uses parameterised SQL only (NFR-12).
 */
async function search(params) {
  const where = [`i.status = 'approved'`];
  const values = [];
  const add = (v) => {
    values.push(v);
    return `$${values.length}`;
  };

  let rank = '0';
  if (params.q) {
    const tsq = `websearch_to_tsquery('english', ${add(params.q)})`;
    // Fall back to fuzzy title matching for typos (FR-13)
    where.push(`(i.search_vector @@ ${tsq} OR similarity(i.title, $1) > 0.3)`);
    rank = `ts_rank_cd(i.search_vector, ${tsq}) + similarity(i.title, $1) * 0.5`;
  }
  if (params.type) where.push(`i.type = ${add(params.type)}`);
  if (params.language) where.push(`i.language = ${add(params.language)}`);
  if (params.license) where.push(`i.license = ${add(params.license)}`);
  if (params.yearFrom !== null) where.push(`i.year >= ${add(params.yearFrom)}`);
  if (params.yearTo !== null) where.push(`i.year <= ${add(params.yearTo)}`);

  const whereSql = where.join(' AND ');
  const offset = (params.page - 1) * params.limit;
  const [{ rows }, count] = await Promise.all([
    db.query(
      `SELECT ${PUBLIC_COLUMNS}, ${rank} AS rank FROM items i
       LEFT JOIN users u ON u.id = i.owner_id
       WHERE ${whereSql}
       ORDER BY ${SORTS[params.sort]}, i.id DESC
       LIMIT ${add(params.limit)} OFFSET ${add(offset)}`,
      values,
    ),
    db.query(`SELECT count(*)::int AS total FROM items i WHERE ${whereSql}`, values.slice(0, values.length - 2)),
  ]);
  const total = count.rows[0].total;
  return { items: rows, total, page: params.page, pages: Math.max(1, Math.ceil(total / params.limit)), limit: params.limit };
}

/** Lists for the home page (FR-06). */
async function homeLists() {
  const base = `SELECT ${PUBLIC_COLUMNS} FROM items i LEFT JOIN users u ON u.id = i.owner_id WHERE i.status = 'approved'`;
  const [recent, popular, trending, counts] = await Promise.all([
    db.query(`${base} ORDER BY i.published_at DESC LIMIT 8`),
    db.query(`${base} ORDER BY i.view_count DESC, i.published_at DESC LIMIT 8`),
    db.query(
      `SELECT ${PUBLIC_COLUMNS}, sum(s.views + s.downloads * 3) AS score
       FROM item_daily_stats s JOIN items i ON i.id = s.item_id LEFT JOIN users u ON u.id = i.owner_id
       WHERE i.status = 'approved' AND s.day > current_date - 7
       GROUP BY i.id, u.username ORDER BY score DESC LIMIT 8`,
    ),
    db.query(`SELECT type, count(*)::int AS n FROM items WHERE status = 'approved' GROUP BY type`),
  ]);
  const byType = Object.fromEntries(counts.rows.map((r) => [r.type, r.n]));
  return {
    recent: recent.rows,
    popular: popular.rows,
    trending: trending.rows,
    categoryCounts: Object.fromEntries(CATEGORIES.map((c) => [c.slug, byType[c.slug] || 0])),
    total: counts.rows.reduce((s, r) => s + r.n, 0),
  };
}

async function listByOwner(ownerId) {
  const { rows } = await db.query(
    `SELECT ${PUBLIC_COLUMNS} FROM items i LEFT JOIN users u ON u.id = i.owner_id
     WHERE i.owner_id = $1 ORDER BY i.created_at DESC`,
    [ownerId],
  );
  return rows;
}

/** Owners can edit metadata; an edit sends an approved item back to review (FR-15). */
async function updateItem(slug, user, input) {
  const item = await getItem(slug, user);
  if (!item || (String(item.owner_id) !== String(user.id) && user.role !== 'admin')) return null;
  const m = validateMetadata(input, { requireDeclaration: false });
  const { rows } = await db.query(
    `UPDATE items SET title = $1, creator = $2, description = $3, type = $4, language = $5, year = $6,
       license = $7, tags = $8, updated_at = now(),
       status = CASE WHEN $9 THEN status ELSE 'pending' END
     WHERE id = $10 RETURNING *`,
    [m.title, m.creator, m.description, m.type, m.language, m.year, m.license, m.tags, user.role === 'admin', item.id],
  );
  return rows[0];
}

async function deleteItem(slug, user) {
  const item = await getItem(slug, user);
  if (!item || (String(item.owner_id) !== String(user.id) && user.role !== 'admin')) return false;
  await db.query('DELETE FROM items WHERE id = $1', [item.id]);
  await db.query('UPDATE resources SET refcount = greatest(refcount - 1, 0) WHERE sha256 = $1', [item.sha256]);
  return true;
}

/** Shape used by the public API (FR-28). */
function toApi(item, baseUrl) {
  const license = getLicense(item.license);
  return {
    id: item.slug,
    title: item.title,
    creator: item.creator,
    description: item.description,
    type: item.type,
    language: item.language,
    year: item.year,
    license: license ? { id: license.id, name: license.name, url: license.url } : item.license,
    tags: item.tags,
    sha256: item.sha256 ? item.sha256.trim() : null,
    size_bytes: item.size_bytes ? Number(item.size_bytes) : null,
    mime: item.mime,
    views: item.view_count,
    downloads: item.download_count,
    published_at: item.published_at,
    url: `${baseUrl}/items/${item.slug}`,
    download_url: `${baseUrl}/items/${item.slug}/download`,
  };
}

module.exports = {
  LANGUAGES, SORTS, PAGE_SIZE, ValidationError,
  validateMetadata, createItem, getItem, recordView, recordDownload, parseSearchParams, search, homeLists,
  listByOwner, updateItem, deleteItem, toApi, slugify, parseTags,
};
