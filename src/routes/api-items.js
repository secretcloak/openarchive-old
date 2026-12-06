'use strict';
/**
 * Public REST API for library items (FR-28): GET /api/v1/items, GET /api/v1/items/{id},
 * and POST /api/v1/items for logged-in uploaders.
 */
const fsp = require('node:fs/promises');
const express = require('express');
const items = require('../services/items');
const { acceptUpload, uploadErrors, upload } = require('./library');
const { HttpError } = require('../middleware/problem');

function createItemsApi() {
  const router = express.Router();

  router.get('/items', async (req, res, next) => {
    try {
      const params = items.parseSearchParams(req.query);
      const result = await items.search(params);
      const base = req.app.locals.baseUrl;
      const link = (page) => {
        const qs = new URLSearchParams({ ...req.query, page: String(page) });
        return `${base}/api/v1/items?${qs}`;
      };
      res.set('Cache-Control', 'public, max-age=60');
      res.json({
        data: result.items.map((i) => items.toApi(i, base)),
        meta: { total: result.total, page: result.page, pages: result.pages, limit: result.limit },
        links: {
          self: link(result.page),
          next: result.page < result.pages ? link(result.page + 1) : null,
          prev: result.page > 1 ? link(result.page - 1) : null,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/items/:slug', async (req, res, next) => {
    try {
      const item = await items.getItem(req.params.slug, null);
      if (!item) throw new HttpError(404, 'Not Found', 'No public item with that id.');
      res.set('Cache-Control', 'public, max-age=300');
      res.json(items.toApi(item, req.app.locals.baseUrl));
    } catch (err) {
      next(err);
    }
  });

  router.post('/items', (req, res, next) => {
    upload.single('file')(req, res, async (uploadErr) => {
      try {
        if (uploadErr) {
          const errors = uploadErrors(uploadErr);
          if (!errors) throw uploadErr;
          throw Object.assign(new HttpError(uploadErr.code === 'LIMIT_FILE_SIZE' ? 413 : 400, 'Bad Request', errors.file), { errors });
        }
        let metadata;
        try {
          metadata = items.validateMetadata(req.body || {});
        } catch (err) {
          if (req.file) await fsp.unlink(req.file.path).catch(() => {});
          throw err;
        }
        const file = await acceptUpload(req.file, metadata.type);
        const item = await items.createItem({ ownerId: req.user.id, metadata, file });
        const body = items.toApi({ ...item, owner_username: req.user.username }, req.app.locals.baseUrl);
        res.status(201).location(`/api/v1/items/${item.slug}`).json({ ...body, status: item.status });
      } catch (err) {
        if (err instanceof items.ValidationError) {
          return next(Object.assign(new HttpError(422, 'Unprocessable Content', 'Some fields are invalid.'), { errors: err.errors }));
        }
        next(err);
      }
    });
  });

  return router;
}

module.exports = { createItemsApi };
