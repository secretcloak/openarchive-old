'use strict';
/**
 * Accepted licences (proposal §5 licence policy): public domain / CC0, Creative Commons and
 * OSI-approved software licences. "All rights reserved" material is not accepted.
 */
const LICENSES = [
  { id: 'public-domain', name: 'Public Domain', short: 'PD', url: 'https://creativecommons.org/publicdomain/mark/1.0/' },
  { id: 'cc0-1.0', name: 'CC0 1.0 Universal', short: 'CC0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
  { id: 'cc-by-4.0', name: 'Creative Commons Attribution 4.0', short: 'CC BY', url: 'https://creativecommons.org/licenses/by/4.0/' },
  { id: 'cc-by-sa-4.0', name: 'Creative Commons Attribution-ShareAlike 4.0', short: 'CC BY-SA', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
  { id: 'cc-by-nc-4.0', name: 'Creative Commons Attribution-NonCommercial 4.0', short: 'CC BY-NC', url: 'https://creativecommons.org/licenses/by-nc/4.0/' },
  { id: 'cc-by-nc-sa-4.0', name: 'Creative Commons Attribution-NonCommercial-ShareAlike 4.0', short: 'CC BY-NC-SA', url: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' },
  { id: 'cc-by-nd-4.0', name: 'Creative Commons Attribution-NoDerivatives 4.0', short: 'CC BY-ND', url: 'https://creativecommons.org/licenses/by-nd/4.0/' },
  { id: 'mit', name: 'MIT License', short: 'MIT', url: 'https://opensource.org/license/mit' },
  { id: 'apache-2.0', name: 'Apache License 2.0', short: 'Apache-2.0', url: 'https://opensource.org/license/apache-2-0' },
  { id: 'gpl-3.0', name: 'GNU General Public License v3.0', short: 'GPL-3.0', url: 'https://opensource.org/license/gpl-3-0' },
  { id: 'bsd-3-clause', name: 'BSD 3-Clause License', short: 'BSD-3', url: 'https://opensource.org/license/bsd-3-clause' },
];

const byId = new Map(LICENSES.map((l) => [l.id, l]));

module.exports = { LICENSES, getLicense: (id) => byId.get(id) || null };
