export const DUREE_MESSAGER = 7600
const clamp = value => Math.max(0, Math.min(1, value))
const ease = value => { const n = clamp(value); return n * n * (3 - 2 * n) }
function tourner(x, y, angle, cx, cy) {
  const r = angle * Math.PI / 180
  return [cx + Math.cos(r) * (x - cx) - Math.sin(r) * (y - cy), cy + Math.sin(r) * (x - cx) + Math.cos(r) * (y - cy)]
}
export function poserMessager(svg, t) {
  const pieces = Object.fromEntries([...svg.querySelectorAll('[data-piece]')].map(element => [element.dataset.piece, element]))
  const marche = t > 0 && t < 2600
  const pas = marche ? Math.sin(t / 2600 * Math.PI * 4) * Math.sin(Math.PI * t / 2600) : 0
  const lever = ease((t - 3000) / 1050)
  const ouvrir = ease((t - 4300) / 700)
  const lettre = ease((t - 5050) / 650)
  const bras = -lever * 3 + pas * 2, avantBras = -lever * 68
  let [x, y] = tourner(545, 693, avantBras, 519, 505)
  ;[x, y] = tourner(x, y, bras, 511, 402)
  const transform = (nom, valeur) => pieces[nom]?.setAttribute('transform', valeur)
  transform('corps', `translate(${-135 * (1 - ease(t / 2600))} ${marche ? -Math.abs(pas) * 4 : 0})`)
  transform('jambe-gauche', `rotate(${pas * 7} 351 593)`)
  transform('jambe-droite', `rotate(${-pas * 7} 454 593)`)
  transform('bras-gauche', `rotate(${-pas * 3.85} 246 375)`)
  transform('bras-droit', `rotate(${bras} 511 402)`)
  transform('avant-bras', `rotate(${avantBras} 519 505)`)
  transform('enveloppe', `translate(${x + 8} ${y - 8}) rotate(${-6 + lever * 6})`)
  transform('rabat', `translate(0 -71) scale(1 ${ouvrir}) translate(0 71)`)
  transform('lettre', `translate(0 ${-lettre * 48})`)
  if (pieces.lettre) pieces.lettre.style.opacity = String(lettre)
  if (pieces.fermeture) pieces.fermeture.style.opacity = String(1 - ouvrir)
}
// Per-tab, bounded and scoped to account + enterprise + domain + unread signal.
// No localStorage of notification data, no mark-as-read, no reminder timer.
const jouees = new Set()
export function reserverSequence(cle) {
  if (!cle || jouees.has(cle)) return false
  jouees.add(cle)
  if (jouees.size > 256) jouees.delete(jouees.values().next().value)
  return true
}

export const DUREE_SALUT = 1800
export function poserSalut(svg, t) {
  poserMessager(svg, DUREE_MESSAGER)
  const enveloppe = svg.querySelector('[data-piece="enveloppe"]')
  if (enveloppe) enveloppe.style.opacity = '0'
  const lever = ease(t / 220) * (1 - ease((t - 1400) / 400))
  const vague = Math.sin(Math.max(0, t - 220) / 118 * Math.PI) * 12 * lever
  svg.querySelector('[data-piece="avant-bras"]')?.setAttribute('transform', `rotate(${-140 * lever + vague} 519 505)`)
}
