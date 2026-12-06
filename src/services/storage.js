'use strict';
/**
 * Content-addressed blob store: each file is stored once under its SHA-256 hash, outside the
 * web root, with a generated name (NFR-13). The hash doubles as the public fingerprint (FR-09).
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const config = require('../config');

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024; // 50 MB (NFR-13)

function blobPath(sha256) {
  return path.join(path.resolve(config.storageDir), 'blobs', sha256.slice(0, 2), sha256.slice(2, 4), sha256);
}

function sha256File(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    fs.createReadStream(file)
      .on('error', reject)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')));
  });
}

/**
 * Detects the real type from the file's first bytes, ignoring the name and the browser's claim.
 * Returns an allow-listed MIME type or null.
 */
async function sniffMime(file, originalName = '') {
  const fh = await fsp.open(file, 'r');
  const buf = Buffer.alloc(512);
  const { bytesRead } = await fh.read(buf, 0, 512, 0);
  await fh.close();
  const b = buf.subarray(0, bytesRead);
  const ext = path.extname(originalName).toLowerCase();
  const starts = (...bytes) => bytes.every((v, i) => b[i] === v);
  const ascii = (offset, s) => b.subarray(offset, offset + s.length).toString('latin1') === s;

  if (ascii(0, '%PDF-')) return 'application/pdf';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (ascii(0, 'OggS')) return 'audio/ogg';
  if (ascii(0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (ascii(4, 'ftyp')) return 'video/mp4';
  if (starts(0x1a, 0x45, 0xdf, 0xa3)) return 'video/webm';
  if (starts(0x50, 0x4b, 0x03, 0x04)) {
    // EPUB is a ZIP whose first entry is "mimetype" containing application/epub+zip
    if (ascii(30, 'mimetype') && ascii(38, 'application/epub+zip')) return 'application/epub+zip';
    return 'application/zip';
  }
  const text = b.toString('utf8');
  if (ext === '.svg' && /<svg[\s>]/i.test(text)) return 'image/svg+xml';
  if (ext === '.txt' && !b.includes(0)) return 'text/plain';
  return null;
}

/** Moves a temp file into the store. Returns { sha256, size, path }. Duplicates are kept once. */
async function storeFile(tempFile) {
  const sha256 = await sha256File(tempFile);
  const dest = blobPath(sha256);
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const { size } = await fsp.stat(tempFile);
  try {
    await fsp.access(dest);
    await fsp.unlink(tempFile); // already stored: de-duplicate
  } catch {
    await fsp.rename(tempFile, dest).catch(async () => {
      await fsp.copyFile(tempFile, dest);
      await fsp.unlink(tempFile);
    });
  }
  return { sha256, size, path: dest };
}

function tempDir() {
  const dir = path.join(path.resolve(config.storageDir), 'tmp');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

module.exports = { MAX_UPLOAD_BYTES, blobPath, sha256File, sniffMime, storeFile, tempDir };
