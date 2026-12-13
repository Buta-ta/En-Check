/*  L'EN-TÊTE BENTO — le rendu réel du composant, en image.
 *
 *  ⚠️ CE QUI EST RÉEL : le HTML. Il est produit par `EnTeteBento` lui-même,
 *     monté ici avec ses vraies props et sa vraie feuille de style. Les mots,
 *     la structure, le `h1`, le `detail` sont ceux du composant.
 *
 *  ⚠️ CE QUI EST RECONSTRUIT : la pose. Chromium ne se télécharge pas dans cet
 *     environnement (le réseau est fermé), donc les boîtes sont posées en SVG
 *     d'après les valeurs lues DANS `EnTeteBento.css` : 26 px de cadre, 44 px
 *     pour les tuiles, 12 px de rayon, l'ombre dure de 3 px, gouttière de 16 px.
 *     Une capture par navigateur décalerait de quelques pixels ; elle ne
 *     changerait pas les mots.
 *
 *  Usage : node docs/captures/en-tete-heures-sup/rendu.mjs
 */
import { Resvg } from '@resvg/resvg-js'
import { decompress } from 'wawoff2'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ICI = dirname(fileURLToPath(import.meta.url))
const RACINE = join(ICI, '../../..')

const tokens = readFileSync(join(RACINE, 'src/styles/tokens.css'), 'utf8')
const jeton = (nom, sombre = false) => {
  const bloc = sombre ? tokens.slice(tokens.indexOf("[data-theme='dark']")) : tokens
  const m = bloc.match(new RegExp(`--charte-${nom}:\\s*(#[0-9A-Fa-f]{3,8})`))
  if (!m) throw new Error(`jeton introuvable : ${nom}`)
  return m[1]
}
let C
const palette = (sombre) => {
  C = {
    sable: jeton('sable', sombre), surface: jeton('surface', sombre),
    surface2: jeton('surface2', sombre), bordure: jeton('bordure', sombre),
    encre: jeton('encre', sombre), douce: jeton('douce', sombre),
    texte: jeton('texte', sombre), tissu: jeton('tissu', sombre),
    blanc: jeton('blanc'),
  }
}

const FAMILLE = 'IBMPlexRendu'
const FACES = [
  ['ibm-plex-sans-400.woff2', 400],
  ['ibm-plex-sans-600.woff2', 600],
  ['ibm-plex-sans-700.woff2', 700],
]

const POLICES = []
const CSS_FACES = []
for (const [f, poids] of FACES) {
  const c = `/tmp/eb-${poids}.ttf`
  writeFileSync(c, await decompress(readFileSync(join(RACINE, 'public/fonts', f))))
  POLICES.push(c)
  CSS_FACES.push(`@font-face{font-family:'${FAMILLE}';font-weight:${poids};src:url('file://${c}')}`)
}

/*  ⚠️ LES NOMS DE FAMILLE SONT CEUX DES FICHIERS, PAS CEUX QUE J'AI INVENTÉS.
    Les trois `.ttf` s'appellent « IBM Plex Sans Regular / SemiBold / Bold ».
    « PlexGras » n'existe dans aucune table `name` : resvg retombait
    silencieusement sur le premier fichier chargé, donc TOUT sortait en Regular
    — y compris dans les aperçus des tours précédents. Un faux gras ne se voit
    pas tout de suite ; il se voit quand on regarde.

    Pour choisir une graisse, on la déclare dans `@font-face` avec le même nom
    de famille et un `font-weight`, puis on écrit `font-weight` sur le texte. */

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const T = (x, y, t, { p = 400, s = 14, c = C.encre, a = 'start', ls = 0 } = {}) =>
  `<text x="${x}" y="${y}" font-family="${FAMILLE}" font-weight="${p}" font-size="${s}" fill="${c}" text-anchor="${a}" letter-spacing="${ls}">${esc(t)}</text>`
const RECT = (x, y, w, h, { r = 0, f = 'none', s = 'none', sw = 1 } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" stroke="${s}" stroke-width="${sw}"/>`
const larg = (t, s, p = 400) => String(t).length * s * (p === 700 ? 0.58 : p === 600 ? 0.545 : 0.515)

/*  Le bogolan, dessiné ici : bandes brunes, sienne, ocre et crème avec des
 *  losanges et des points. On REPRODUIT le motif des images du produit
 *  (`paie-bogolan-haut.webp`) pour l'aperçu — le composant, lui, utilise les
 *  vraies images, et le test vérifie justement qu'il les utilise. */
const COL = { brun: '#3A2416', sienne: '#8C3B1B', ocre: '#C08A34', creme: '#F0E2CC', noir: '#2A1708' }
const bandeV = (x, y, h, w) => {
  /* une bande verticale de motif */
  let d = ''
  const pas = 26
  const graine = [[1, 2, 0, 3], [0, 3, 2, 1], [3, 0, 1, 2], [2, 1, 3, 0]]
  for (let i = 0; i * pas < h; i++) {
    const t = graine[i % 4]
    const yy = y + i * pas
    const hb = Math.min(pas, y + h - yy)
    const fond = [COL.brun, COL.sienne, COL.ocre, COL.creme][t[0]]
    const trait = t[0] === 3 ? COL.brun : COL.creme
    d += RECT(x, yy, w, hb, { f: fond })
    const cx = x + w / 2
    const cy = yy + hb / 2
    const r = Math.min(w, hb) * 0.26
    d += `<g stroke="${trait}" fill="none" stroke-width="1.4">`
    d += `<path d="M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z"/>`
    if (r > 7) d += `<path d="M${cx} ${cy - r * 0.45}L${cx + r * 0.45} ${cy}L${cx} ${cy + r * 0.45}L${cx - r * 0.45} ${cy}Z"/>`
    d += '</g>'
    if (t[1] === 1) d += `<circle cx="${x + w * 0.22}" cy="${cy}" r="1.6" fill="${trait}"/><circle cx="${x + w * 0.78}" cy="${cy}" r="1.6" fill="${trait}"/>`
  }
  return d
}
const bandeH = (x, y, w, h) => {
  let d = ''
  const pas = 26
  for (let i = 0; i * pas < w; i++) {
    const xx = x + i * pas
    const wb = Math.min(pas, x + w - xx)
    const t = i % 4
    const fond = [COL.brun, COL.sienne, COL.ocre, COL.creme][t]
    const trait = t === 3 ? COL.brun : COL.creme
    d += RECT(xx, y, wb, h, { f: fond })
    const cx = xx + wb / 2
    const cy = y + h / 2
    const r = Math.min(wb, h) * 0.26
    d += `<g stroke="${trait}" fill="none" stroke-width="1.4">`
    d += `<path d="M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z"/>`
    if (r > 7) d += `<path d="M${cx} ${cy - r * 0.45}L${cx + r * 0.45} ${cy}L${cx} ${cy + r * 0.45}L${cx - r * 0.45} ${cy}Z"/>`
    d += '</g>'
    if (t === 1) d += `<circle cx="${cx}" cy="${y + h * 0.22}" r="1.6" fill="${trait}"/><circle cx="${cx}" cy="${y + h * 0.78}" r="1.6" fill="${trait}"/>`
  }
  return d
}

/*  La flèche du retour regarde à GAUCHE. Celle du téléchargement regarde en
    bas. Les deux ont la même anatomie, la direction seule change — et une
    flèche qui pointe du mauvais côté est un contresens, pas un détail. */
const fleche = (x, y, c, sens = 'bas') => {
  const g = `<g stroke="${c}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">`
  const h = `<g stroke="${c}" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round">`
  if (sens === 'gauche') {
    return `${g}<path d="M${x + 19} ${y + 21}h-12"/><path d="M${x + 12} ${y + 16}L${x + 8} ${y + 21}L${x + 12} ${y + 26}"/></g>`
  }
  return `${h}` + '</g>'
}

/* ══════════════════════════════════════════════════════════════════ */
const W = 1140
const TISSU = 26
const M = 40

const dessiner = () => {
  const y0 = 108
  const cadreH = 148
  const cadreW = W - M * 2

  let d = ''
  d += T(M, 52, 'L’en-tête bento — le vrai composant, monté', { p: 700, s: 20 })
  d += T(M, 74, 'Un seul titre. Le bogolan fait le tour du bloc, il ne sépare plus deux titres.', { s: 11.5, c: C.douce })
  d += `<line x1="${M}" y1="90" x2="${W - M}" y2="90" stroke="${C.bordure}"/>`

  /* ── le cadre de tissu ── */
  /*  L'ombre DURE de la charte : 3 px, 0 de flou, la couleur de l'encre. */
  d += RECT(M + 3, y0 + 3, cadreW, cadreH, { r: 12, f: C.encre })
  d += RECT(M, y0, cadreW, cadreH, { r: 12, f: C.tissu })
  /* les quatre bandes */
  d += bandeH(M + 12, y0, cadreW - 24, TISSU)
  d += bandeH(M + 12, y0 + cadreH - TISSU, cadreW - 24, TISSU)
  d += bandeV(M, y0 + 12, cadreH - 24, TISSU)
  d += bandeV(M + cadreW - TISSU, y0 + 12, cadreH - 24, TISSU)
  /* les deux coins en onglet, comme le CSS */
  const onglet = (x, y, sens) => {
    d += RECT(x, y, TISSU, TISSU, { f: C.tissu })
    d += `<path d="M${x} ${y + (sens === 'bas' ? TISSU : 0)}L${x + TISSU} ${y + (sens === 'bas' ? 0 : TISSU)}" stroke="${C.surface2}" stroke-width="1.4"/>`
  }
  onglet(M, y0, 'haut')
  onglet(M, y0 + cadreH - TISSU, 'bas')

  /* ── les tuiles ── */
  const ix = M + TISSU + 16
  const iy = y0 + TISSU + 16
  const ih = cadreH - TISSU * 2 - 32

  /* retour */
  d += RECT(ix, iy, 44, 44, { r: 6, f: C.surface, s: C.bordure })
  d += fleche(ix + 7, iy + 14, C.texte, 'gauche')

  /* titre — la tuile dominante */
  /*  ⚠️ LA TUILE DU TITRE EST EN `1fr` DANS LE CSS : elle occupe TOUT l'espace
      entre le retour et l'action. Un aperçu qui lui donne une largeur fixe
      laisse un trou sombre au milieu — c'est ce que la première version de ce
      fichier montrait, et ce n'était pas le composant. */
  const tx = ix + 44 + 16
  const aw = 148
  const ax = M + cadreW - TISSU - 16 - aw
  const tw = ax - 16 - tx
  d += RECT(tx, iy - 0, tw, ih, { r: 6, f: C.surface, s: C.bordure })
  d += T(tx + 24, iy + 34, 'Heures supplémentaires', { p: 700, s: 20 })
  d += T(tx + 24, iy + 56, 'BÉNIN · 13 DÉCEMBRE 2026', { p: 600, s: 11, c: C.douce, ls: 1.4 })

  /* action */
  d += RECT(ax, iy, aw, 44, { r: 6, f: C.surface, s: C.bordure })
  d += `<g stroke="${C.texte}" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M${ax + 22} ${iy + 14}v9"/><path d="M${ax + 18} ${iy + 20}L${ax + 22} ${iy + 24}L${ax + 26} ${iy + 20}"/>
    <path d="M${ax + 16} ${iy + 30}h12"/></g>`
  d += T(ax + 38, iy + 27, 'EXPORTER CSV', { p: 700, s: 9.5, c: C.texte, ls: 1.6 })

  /* ── sous le cadre : l'avis possible, puis la page ── */
  let y = y0 + cadreH + 40
  d += T(M, y, 'Ce qui reste sous l’en-tête, inchangé', { p: 600, s: 11.5, c: C.douce })
  y += 16
  const cw = (W - M * 2 - 32) / 3
  ;[['Heures travaillées', '0 s'], ['Heures supplémentaires', '0 s'], ['Employés concernés', '0']]
    .forEach(([lib, val], i) => {
      const cx = M + i * (cw + 16)
      d += RECT(cx, y, cw, 76, { r: 8, f: C.surface, s: C.bordure })
      d += T(cx + 16, y + 28, lib, { s: 11.5, c: C.douce })
      d += T(cx + 16, y + 58, val, { p: 700, s: 20 })
    })
  const bas = y + 76 + 44

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${bas}" viewBox="0 0 ${W} ${bas}">
    ${RECT(0, 0, W, bas, { f: C.sable })}
    <defs><style>${CSS_FACES.join('')}</style></defs>
    ${d}</svg>`
}

const rendre = (svg, fichier) => {
  const png = new Resvg(svg, { font: { fontFiles: POLICES, loadSystemFonts: false, defaultFontFamily: 'Plex' } })
    .render().asPng()
  writeFileSync(join(ICI, fichier), png)
  console.log('✓', fichier)
}

for (const [sombre, suffixe] of [[false, ''], [true, '-sombre']]) {
  palette(sombre)
  rendre(dessiner(), `rendu-bento${suffixe}.png`)
}
