'use strict';
const fsp = require('node:fs/promises');
const express = require('express');
const multer = require('multer');
const items = require('../services/items');
const storage = require('../services/storage');
const { stripImageMetadata } = require('../services/metadata-strip');
const { CATEGORIES, getCategory, categoryForMime } = require('../services/categories');
const { LICENSES, getLicense } = require('../services/licenses');
const { HttpError } = require('../middleware/problem');

const upload = multer({
  dest: storage.tempDir(),
  limits: { fileSize: storage.MAX_UPLOAD_BYTES, files: 1, fields: 30 },
});

/** Accepts one uploaded file, checks its real type and stores it. Returns file info or throws. */
async function acceptUpload(file, declaredType) {
  if (!file) throw new items.ValidationError({ file: 'Choose a file to upload.' });
  try {
    const mime = await storage.sniffMime(file.path, file.originalname);
    if (!mime) {
      throw new items.ValidationError({ file: 'This file type is not accepted. Use PDF, EPUB, TXT, MP3, OGG, MP4, WebM, JPG, PNG, SVG or ZIP.' });
    }
    const category = categoryForMime(mime);
    if (declaredType && declaredType !== category.slug) {
      throw new items.ValidationError({ type: `This file looks like ${category.name.toLowerCase()}, so choose that category.` });
    }
    await stripImageMetadata(file.path, mime);
    const stored = await storage.storeFile(file.path);
    return { ...stored, mime, originalName: file.originalname, category: category.slug };
  } catch (err) {
    await fsp.unlink(file.path).catch(() => {});
    throw err;
  }
}

function uploadErrors(err) {
  if (err instanceof multer.MulterError) {
    return { file: err.code === 'LIMIT_FILE_SIZE' ? 'Files can be up to 50 MB.' : 'The upload could not be read. Try again.' };
  }
  return null;
}

/** Builds a URL for the current search with some parameters changed (keeps state in the URL). */
function searchUrl(params, changes = {}) {
  const merged = { ...params, ...changes };
  const qs = new URLSearchParams();
  if (merged.q) qs.set('q', merged.q);
  if (merged.type) qs.set('type', merged.type);
  if (merged.language) qs.set('language', merged.language);
  if (merged.license) qs.set('license', merged.license);
  if (merged.yearFrom !== null && merged.yearFrom !== undefined) qs.set('year_from', merged.yearFrom);
  if (merged.yearTo !== null && merged.yearTo !== undefined) qs.set('year_to', merged.yearTo);
  if (merged.sort && merged.sort !== (merged.q ? 'relevance' : 'newest')) qs.set('sort', merged.sort);
  if (merged.page && merged.page > 1) qs.set('page', merged.page);
  const s = qs.toString();
  return `/search${s ? `?${s}` : ''}`;
}

const FILE_CSP = "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'";

function createLibraryRouter() {
  const router = express.Router();

  router.get('/', async (req, res, next) => {
    try {
      const lists = await items.homeLists();
      res.render('pages/home', { title: 'Home', categories: CATEGORIES, ...lists });
    } catch (err) {
      next(err);
    }
  });

  router.get('/search', async (req, res, next) => {
    try {
      const params = items.parseSearchParams(req.query);
      const result = await items.search(params);
      res.render('library/search', {
        title: params.q ? `Search: ${params.q}` : 'Search the library',
        params, result, categories: CATEGORIES, licenses: LICENSES, languages: items.LANGUAGES,
        searchUrl: (changes) => searchUrl(params, changes),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/library/:type', async (req, res, next) => {
    try {
      const category = getCategory(req.params.type);
      if (!category) throw new HttpError(404, 'Not Found', 'There is no such category.');
      const params = items.parseSearchParams({ ...req.query, type: category.slug, q: '' });
      const result = await items.search(params);
      res.render('library/category', {
        title: category.name, category, params, result, categories: CATEGORIES,
        pageUrl: (page) => `/library/${category.slug}?${new URLSearchParams({ ...(params.sort !== 'newest' ? { sort: params.sort } : {}), ...(page > 1 ? { page } : {}) })}`.replace(/\?$/, ''),
      });
    } catch (err) {
      next(err);
    }
  });

  // ---- Upload wizard (FR-14)
  router.get('/upload', (req, res) => {
    res.render('library/upload', {
      title: 'Upload an item', values: { language: 'en' }, errors: {},
      categories: CATEGORIES, licenses: LICENSES, languages: items.LANGUAGES,
    });
  });

  router.post('/upload', (req, res, next) => {
    upload.single('file')(req, res, async (uploadErr) => {
      const values = req.body || {};
      const render = (status, errors) =>
        res.status(status).render('library/upload', {
          title: 'Upload an item', values, errors, categories: CATEGORIES, licenses: LICENSES, languages: items.LANGUAGES,
        });
      if (uploadErr) {
        const errors = uploadErrors(uploadErr);
        return errors ? render(uploadErr.code === 'LIMIT_FILE_SIZE' ? 413 : 400, errors) : next(uploadErr);
      }
      try {
        let metadataErrors = {};
        try {
          items.validateMetadata(values);
        } catch (err) {
          if (!(err instanceof items.ValidationError)) throw err;
          metadataErrors = err.errors;
        }
        if (Object.keys(metadataErrors).length) {
          if (req.file) await fsp.unlink(req.file.path).catch(() => {});
          return render(422, metadataErrors);
        }
        const file = await acceptUpload(req.file, values.type);
        const item = await items.createItem({ ownerId: req.user.id, metadata: items.validateMetadata(values), file });
        res.redirect(303, `/items/${item.slug}?uploaded=1`);
      } catch (err) {
        if (err instanceof items.ValidationError) return render(422, err.errors);
        next(err);
      }
    });
  });

  // ---- Item page (FR-08, FR-09)
  router.get('/items/:slug', async (req, res, next) => {
    try {
      const item = await items.getItem(req.params.slug, req.user);
      if (!item) throw new HttpError(404, 'Not Found', 'This item does not exist or is not public.');
      if (item.status === 'approved') await items.recordView(item.id);
      res.render('library/item', {
        title: item.title,
        item,
        category: getCategory(item.type),
        license: getLicense(item.license),
        languageName: items.LANGUAGES[item.language] || item.language,
        isOwner: req.user && String(req.user.id) === String(item.owner_id),
        justUploaded: req.query.uploaded === '1',
        permanentUrl: `${req.app.locals.baseUrl}/items/${item.slug}`,
      });
    } catch (err) {
      next(err);
    }
  });

  async function sendBlob(req, res, next, { download }) {
    try {
      const item = await items.getItem(req.params.slug, req.user);
      if (!item || !item.storage_path) throw new HttpError(404, 'Not Found', 'This file does not exist or is not public.');
      if (download && item.status === 'approved') await items.recordDownload(item.id);
      res.setHeader('Content-Security-Policy', item.mime === 'application/pdf' ? FILE_CSP : `sandbox; ${FILE_CSP}`);
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('Digest', `sha-256=${Buffer.from(item.sha256.trim(), 'hex').toString('base64')}`);
      const ext = { 'application/pdf': 'pdf', 'application/epub+zip': 'epub', 'text/plain': 'txt', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'video/mp4': 'mp4', 'video/webm': 'webm', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/svg+xml': 'svg', 'application/zip': 'zip' }[item.mime];
      const filename = `${item.slug}.${ext || 'bin'}`;
      if (download) res.attachment(filename);
      else res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      res.sendFile(item.storage_path, { headers: { 'Content-Type': item.mime }, maxAge: '30d', immutable: true }, (err) => {
        if (err && !res.headersSent) next(err);
      });
    } catch (err) {
      next(err);
    }
  }

  router.get('/items/:slug/file', (req, res, next) => sendBlob(req, res, next, { download: false }));
  router.get('/items/:slug/download', (req, res, next) => sendBlob(req, res, next, { download: true }));

  // ---- Owner actions (FR-15)
  router.get('/items/:slug/edit', async (req, res, next) => {
    try {
      const item = await items.getItem(req.params.slug, req.user);
      if (!item || (String(item.owner_id) !== String(req.user.id) && req.user.role !== 'admin')) {
        throw new HttpError(404, 'Not Found', 'This item does not exist or is not yours.');
      }
      res.render('library/edit', {
        title: `Edit ${item.title}`, item, values: { ...item, tags: item.tags.join(', ') }, errors: {},
        categories: CATEGORIES, licenses: LICENSES, languages: items.LANGUAGES,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/items/:slug/edit', async (req, res, next) => {
    try {
      const updated = await items.updateItem(req.params.slug, req.user, req.body);
      if (!updated) throw new HttpError(404, 'Not Found', 'This item does not exist or is not yours.');
      res.redirect(303, `/items/${updated.slug}`);
    } catch (err) {
      if (err instanceof items.ValidationError) {
        const item = await items.getItem(req.params.slug, req.user).catch(() => null);
        return res.status(422).render('library/edit', {
          title: 'Edit item', item, values: req.body, errors: err.errors,
          categories: CATEGORIES, licenses: LICENSES, languages: items.LANGUAGES,
        });
      }
      next(err);
    }
  });

  router.post('/items/:slug/delete', async (req, res, next) => {
    try {
      const ok = await items.deleteItem(req.params.slug, req.user);
      if (!ok) throw new HttpError(404, 'Not Found', 'This item does not exist or is not yours.');
      res.redirect(303, '/account/uploads');
    } catch (err) {
      next(err);
    }
  });

  router.get('/account/uploads', async (req, res, next) => {
    try {
      const list = await items.listByOwner(req.user.id);
      res.render('library/my-uploads', { title: 'My uploads', items: list });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createLibraryRouter, acceptUpload, uploadErrors, upload, searchUrl };
