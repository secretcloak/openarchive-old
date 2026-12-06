'use strict';
/**
 * Removes embedded metadata (EXIF, including GPS location) from uploaded images (NFR-13).
 * JPEG: drops APP1 (EXIF/XMP) and APP13 (IPTC) segments. PNG: drops eXIf, tEXt, iTXt and zTXt chunks.
 */
const fsp = require('node:fs/promises');

function stripJpeg(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) return buf; // unexpected layout: leave the file unchanged
    const marker = buf[i + 1];
    if (marker === 0xda) {
      out.push(buf.subarray(i)); // start of scan: rest is image data
      return Buffer.concat(out);
    }
    const len = buf.readUInt16BE(i + 2);
    const segment = buf.subarray(i, i + 2 + len);
    if (marker !== 0xe1 && marker !== 0xed) out.push(segment);
    i += 2 + len;
  }
  return buf;
}

function stripPng(buf) {
  const drop = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt']);
  const out = [buf.subarray(0, 8)];
  let i = 8;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.subarray(i + 4, i + 8).toString('latin1');
    const chunk = buf.subarray(i, i + 12 + len);
    if (!drop.has(type)) out.push(chunk);
    i += 12 + len;
    if (type === 'IEND') break;
  }
  return Buffer.concat(out);
}

async function stripImageMetadata(file, mime) {
  if (mime !== 'image/jpeg' && mime !== 'image/png') return;
  const buf = await fsp.readFile(file);
  const cleaned = mime === 'image/jpeg' ? stripJpeg(buf) : stripPng(buf);
  if (cleaned !== buf) await fsp.writeFile(file, cleaned);
}

module.exports = { stripImageMetadata, stripJpeg, stripPng };
