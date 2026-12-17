// Read-only geometry. Never resize, pad, restyle or move the host or its content.
export function trouverEspaceMessager(bounds, obstacles, { avecTexte = true, compact = false } = {}) {
  const gap = 5
  const blocks = obstacles.filter(b => b.width > 0 && b.height > 0)
    .map(b => ({ left: b.left - gap, top: b.top - gap, right: b.right + gap, bottom: b.bottom + gap }))
  const sizes = [
    ...(avecTexte ? (compact
      ? [{ width: 232, height: 44, texte: true }]
      : [{ width: 252, height: 64, texte: true }, { width: 232, height: 44, texte: true }]) : []),
    { width: 88, height: 64, texte: false },
    { width: 72, height: 52, texte: false },
    { width: 64, height: 44, texte: false },
  ]
  for (const size of sizes) {
    const xs = [...new Set([bounds.left, bounds.right - size.width, ...blocks.map(b => b.right)])].sort((a, b) => b - a)
    const ys = [...new Set([bounds.top, bounds.bottom - size.height, ...blocks.map(b => b.bottom)])].sort((a, b) => b - a)
    for (const top of ys) for (const left of xs) {
      const right = left + size.width, bottom = top + size.height
      if (left < bounds.left || top < bounds.top || right > bounds.right || bottom > bounds.bottom) continue
      if (blocks.some(b => left < b.right && right > b.left && top < b.bottom && bottom > b.top)) continue
      return { left, top, ...size }
    }
  }
  return null
}

export function mesurerEspaceMessager(host, { respecterPadding = true, ...options } = {}) {
  const rect = host.getBoundingClientRect()
  const style = getComputedStyle(host)
  // Do not establish a positioning context: if one does not already exist,
  // decline to draw rather than changing the validated header CSS.
  if (style.position === 'static' || rect.width === 0 || rect.height === 0) return null
  if (host.querySelector('[aria-expanded="true"], dialog[open], [role="dialog"]')) return null
  const number = value => Number.parseFloat(value) || 0
  const insetX = Math.max(8, number(style.borderLeftWidth) + 4)
  // In the low two-storey overtime header, top padding is empty paper, not
  // decoration. Allow its use only on opt-in; pseudo glue strips and controls
  // remain obstacles, the 8 px edge inset and every host style stay unchanged.
  const insetY = Math.max(8, respecterPadding ? number(style.paddingTop) : 0, number(style.borderTopWidth) + 4)
  const bounds = {
    left: Math.max(rect.left + insetX, 0), right: Math.min(rect.right - insetX, window.innerWidth),
    top: Math.max(rect.top + insetY, 0), bottom: Math.min(rect.bottom - 8, window.innerHeight),
  }
  // Respect any clipping ancestor without changing it.
  for (let p = host.parentElement; p; p = p.parentElement) {
    const ps = getComputedStyle(p), pr = p.getBoundingClientRect()
    if (/(hidden|clip|scroll|auto)/.test(ps.overflowX)) { bounds.left = Math.max(bounds.left, pr.left); bounds.right = Math.min(bounds.right, pr.right) }
    if (/(hidden|clip|scroll|auto)/.test(ps.overflowY)) { bounds.top = Math.max(bounds.top, pr.top); bounds.bottom = Math.min(bounds.bottom, pr.bottom) }
  }
  const obstacles = []
  // Existing folds / glue strips are decoration too, not available space.
  for (const pseudo of ['::before', '::after']) {
    const ps = getComputedStyle(host, pseudo)
    if (ps.content === 'none' || ps.content === 'normal' || !ps.content || ps.position !== 'absolute') continue
    const height = number(ps.height), width = number(ps.width) || rect.width
    if (!height) continue
    const left = ps.left !== 'auto' ? rect.left + number(ps.left) : rect.right - number(ps.right) - width
    const top = ps.top !== 'auto' ? rect.top + number(ps.top) : rect.bottom - number(ps.bottom) - height
    obstacles.push({ left, top, right: left + width, bottom: top + height, width, height })
  }
  const ignored = node => node.parentElement?.closest('[data-messager-notification], .voyant-annonce, script, style, [hidden]')
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.textContent.trim() || ignored(node)) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    for (const r of range.getClientRects()) obstacles.push(r)
  }
  // The bento title includes its double-feutre underneath the text. Treat
  // the entire labelled block (and country/company pills) as occupied paper.
  const selectors = '.eb-titre, .eb-pays, .eb-entreprise, button, a, input, select, textarea, svg, img, canvas, video, .ec-cultural-band, [role="button"], [role="listbox"], [role="menu"], [contenteditable="true"]'
  for (const element of host.querySelectorAll(selectors)) {
    if (element.closest('[data-messager-notification]')) continue
    const es = getComputedStyle(element)
    if (es.visibility !== 'hidden' && es.display !== 'none') obstacles.push(element.getBoundingClientRect())
  }
  const space = trouverEspaceMessager(bounds, obstacles, options)
  if (!space) return null
  const sx = host.offsetWidth ? rect.width / host.offsetWidth : 1
  const sy = host.offsetHeight ? rect.height / host.offsetHeight : 1
  return {
    ...space, left: (space.left - rect.left) / sx - number(style.borderLeftWidth),
    top: (space.top - rect.top) / sy - number(style.borderTopWidth),
    width: space.width / sx, height: space.height / sy,
  }
}
