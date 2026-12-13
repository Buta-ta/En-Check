/*  ESSAI DE PICTOGRAMME — la balance, à ses tailles réelles.
    Le seul juge ici, c'est l'œil à 12 px : une balance en traits fins
    se referme en tache. On compare donc quatre dessins côte à côte.
*/
import { Resvg } from '@resvg/resvg-js'
import { decompress } from 'wawoff2'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ICI = dirname(fileURLToPath(import.meta.url))
const RACINE = join(ICI, '../../..')
const tokens = readFileSync(join(RACINE, 'src/styles/tokens.css'), 'utf8')
const jeton = (n) => tokens.match(new RegExp(`--charte-${n}:\\s*(#[0-9A-Fa-f]{3,8})`))[1]
const APLAT = jeton('aplat'), ENCRE = jeton('encre'), BLANC = jeton('blanc')
const SABLE = jeton('sable'), DOUCE = jeton('douce'), SURFACE = jeton('surface'), BORDURE = jeton('bordure')

const POLICES = []
for (const [f, p] of [['ibm-plex-sans-400.woff2', 400], ['ibm-plex-sans-700.woff2', 700]]) {
  const c = `/tmp/glyph-${p}.ttf`
  writeFileSync(c, await decompress(readFileSync(join(RACINE, 'public/fonts', f))))
  POLICES.push(c)
}
const R = 'Plex', G = 'PlexGras'
const txt = (x, y, t, { f = R, s = 12, c = ENCRE, a = 'start' } = {}) =>
  `<text x="${x}" y="${y}" font-family="${f}" font-size="${s}" fill="${c}" text-anchor="${a}">${t}</text>`

/* ── 1. Traits fins (le dessin d'origine) ── */
const A = (c, t = 2) => `<g fill="none" stroke="${c}" stroke-width="${t}" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 4.2v15.1"/><path d="M7.6 19.3h8.8"/><path d="M4.6 7.6h14.8"/>
  <path d="M5.9 7.6 3.3 13a2.9 2.9 0 0 0 5.2 0z"/><path d="M18.1 7.6 15.5 13a2.9 2.9 0 0 0 5.2 0z"/>
  <circle cx="12" cy="4.4" r="1" fill="${c}" stroke="none"/></g>`

/* ── 2. Plateaux pleins ── */
const B = (c, t = 2) => `<g fill="none" stroke="${c}" stroke-width="${t}" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 4.6v14.6"/><path d="M7.4 19.4h9.2"/><path d="M4.4 7.2h15.2"/>
  <path d="M1.9 7.2a2.6 2.6 0 0 0 5.2 0z" fill="${c}"/>
  <path d="M16.9 7.2a2.6 2.6 0 0 0 5.2 0z" fill="${c}"/>
  <circle cx="12" cy="4.6" r="1.1" fill="${c}" stroke="none"/></g>`

/* ── 3. Plateaux pleins, bras courts (plus massif) ── */
const C = (c, t = 2.4) => `<g fill="none" stroke="${c}" stroke-width="${t}" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 5v14.2"/><path d="M7 19.4h10"/><path d="M4.6 7h14.8"/>
  <path d="M2.4 7a2.3 2.3 0 0 0 4.6 0z" fill="${c}"/>
  <path d="M17 7a2.3 2.3 0 0 0 4.6 0z" fill="${c}"/>
  <circle cx="12" cy="5" r="1.2" fill="${c}" stroke="none"/></g>`

/* ── 4. Le fléau en toit (l'idée de la balance penchée) ── */
const D = (c, t = 2) => `<g fill="none" stroke="${c}" stroke-width="${t}" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 5v14"/><path d="M7 19h10"/><path d="M3.6 8.4 12 5.2l8.4 3.2"/>
  <path d="M1.2 8.6a2.4 2.4 0 0 0 4.8 0z" fill="${c}"/>
  <path d="M18 8.6a2.4 2.4 0 0 0 4.8 0z" fill="${c}"/></g>`

const variantes = [['1 · traits fins', A], ['2 · plateaux pleins', B], ['3 · massif', C], ['4 · fléau en toit', D]]
const tailles = [12, 15, 18, 24, 32]

let corps = ''
corps += `<rect x="0" y="0" width="1240" height="520" fill="${SABLE}"/>`
corps += txt(38, 46, 'La balance à ses tailles réelles', { f: G, s: 19 })
corps += txt(38, 64, 'Le trait nu se juge à 12 px. Ce qui se referme en tache est éliminé.', { s: 11, c: DOUCE })

variantes.forEach(([nom, dessin], i) => {
  const y = 104 + i * 100
  corps += txt(38, y + 10, nom, { f: G, s: 12 })
  let x = 210
  tailles.forEach((t) => {
    /* encre sur sable */
    corps += `<g transform="translate(${x} ${y - t / 2 + 6}) scale(${t / 24})">${dessin(ENCRE)}</g>`
    corps += txt(x + t / 2, y + 34, `${t} px`, { s: 9.5, c: DOUCE, a: 'middle' })
    /* blanc sur la pastille argile, comme dans un tableau */
    corps += `<rect x="${x + 62}" y="${y - 12}" width="18" height="18" rx="6" fill="${APLAT}"/>`
    corps += `<g transform="translate(${x + 65} ${y - 9}) scale(.5)">${dessin(BLANC, 2.6)}</g>`
    x += 150
  })
})

corps += `<rect x="38" y="470" width="1164" height="1" fill="${BORDURE}"/>`
corps += txt(38, 496, 'La colonne de droite de chaque bloc : la pastille 18 px telle qu’elle apparaîtrait dans un tableau.', { s: 11, c: DOUCE })

const svgSource = `<svg xmlns="http://www.w3.org/2000/svg" width="1240" height="520" viewBox="0 0 1240 520">${corps}</svg>`
const resvg = new Resvg(svgSource, { font: { fontFiles: POLICES, loadSystemFonts: false, defaultFontFamily: R } })
writeFileSync(join(ICI, 'essai-pictogramme.png'), resvg.render().asPng())
console.log('✓ essai-pictogramme.png')
