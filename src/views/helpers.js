'use strict';
/** Small formatting helpers available in every view. */
const { getCategory } = require('../services/categories');
const { getLicense } = require('../services/licenses');

function formatBytes(n) {
  const bytes = Number(n) || 0;
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}

function formatDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function formatNumber(n) {
  return new Intl.NumberFormat('en-GB').format(Number(n) || 0);
}

module.exports = { formatBytes, formatDate, formatNumber, getCategory, getLicense };
