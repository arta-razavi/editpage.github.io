import { writeTheme } from './theme.js?v=regions1';

export const isHtml = path => /\.html?$/i.test(path);
export const folder = path => path?.slice(0, path.lastIndexOf('/') + 1) || '';

// The href must work in a downloaded site and in project Pages sites under /repo/.
export function pageLink(from, to) {
  const source = folder(from).split('/').filter(Boolean);
  const target = to.split('/');
  while (source.length && source[0] === target[0]) {
    source.shift();
    target.shift();
  }
  return '../'.repeat(source.length) + target.map(encodeURIComponent).join('/');
}

export function pagePath(value, tree) {
  let path = value.trim().replace(/\s+/g, '-');
  if (!path || path.split('/').some(part => !/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]*$/u.test(part))) {
    throw Error('Enter a page name or a path like docs/about.html.');
  }
  if (!isHtml(path)) path += '.html';
  const key = path.toLowerCase();
  if (tree.some(node => {
    const p = node.path.toLowerCase();
    return p === key || p.startsWith(key + '/') || key.startsWith(p + '/');
  })) throw Error('That path is already in use. Choose another name.');
  return path;
}

export function blankPage(path, theme) {
  const title = path.split('/').pop().replace(/\.html?$/i, '').replace(/[-_]+/g, ' ');
  // pagePath restricts titles to letters, numbers, spaces and periods.
  return writeTheme(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${title}</title>
</head>
<body>
</body>
</html>
`, theme);
}

// New pages have no GitHub blob SHA yet. Their draft keys already provide a
// repository- and branch-specific index, so they survive a refresh or a pull.
export function restorePages(state, storage) {
  const prefix = JSON.stringify(['EditPage', state.owner, state.repo, state.branch]).slice(0,-1) + ',';
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    let parts;
    try { parts = JSON.parse(key); } catch { continue; }
    const path = parts[4];
    if (parts[5] !== null || !isHtml(path) || state.tree.some(n => n.path === path)) continue;
    state.tree.push({path, type:'blob'});
  }
}
