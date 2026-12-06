'use strict';
/** The five library categories and the file types each accepts (proposal §5). */
const CATEGORIES = [
  { slug: 'texts', name: 'Texts & Books', singular: 'Text', description: 'Public-domain books, manuals and open-access papers.', mimes: ['application/pdf', 'application/epub+zip', 'text/plain'] },
  { slug: 'audio', name: 'Audio', singular: 'Audio', description: 'Audiobooks, lectures, music and podcasts.', mimes: ['audio/mpeg', 'audio/ogg'] },
  { slug: 'video', name: 'Video', singular: 'Video', description: 'Educational films, documentaries and short clips.', mimes: ['video/mp4', 'video/webm'] },
  { slug: 'images', name: 'Images', singular: 'Image', description: 'Historical photos, maps and artwork.', mimes: ['image/jpeg', 'image/png', 'image/svg+xml'] },
  { slug: 'software', name: 'Software', singular: 'Software', description: 'Open-source tools, datasets and code samples.', mimes: ['application/zip'] },
];

const bySlug = new Map(CATEGORIES.map((c) => [c.slug, c]));

function categoryForMime(mime) {
  return CATEGORIES.find((c) => c.mimes.includes(mime)) || null;
}

module.exports = { CATEGORIES, getCategory: (slug) => bySlug.get(slug) || null, categoryForMime };
