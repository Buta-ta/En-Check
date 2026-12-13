/*  MAQUETTES DU MARQUEUR DE DROIT — rendu réel, pas une image inventée.

    Pourquoi ce script existe : `generate_image` invente ses polices et ses
    couleurs, et la charte de ce dépôt interdit les deux. Ces maquettes sont
    donc écrites à la main — SVG, boîte par boîte — et rendues par resvg avec
    les VRAIES polices IBM Plex du dépôt et les VRAIS jetons de
    `src/styles/tokens.css`. Aucune couleur recopiée, aucun jeton inventé.

    Usage : node docs/captures/marqueur-droit/capture.mjs
*/
import { Resvg } from '@resvg/resvg-js'
import { decompress } from 'wawoff2'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ICI = dirname(fileURLToPath(import.meta.url))
const RACINE = join(ICI, '../../..')

/* ── Les jetons, lus à la source ── */
const tokens = readFileSync(join(RACINE, 'src/styles/tokens.css'), 'utf8')
const jeton = (nom, sombre = false) => {
  const bloc = sombre ? tokens.slice(tokens.indexOf("[data-theme='dark']")) : tokens
  const m = bloc.match(new RegExp(`--charte-${nom}:\\s*(#[0-9A-Fa-f]{3,8})`))
  if (!m) throw new Error(`jeton introuvable : ${nom}`)
  return m[1]
}
/*  Les couleurs sont MUTABLES : une maquette claire et une maquette sombre
    partagent le même dessin. On les bascule avant chaque rendu. */
let SABLE, SURFACE, SURFACE2, BORDURE, ENCRE, DOUCE, APLAT, ALERTE, SUCCES, BLANC
const palette = (sombre) => {
  SABLE = jeton('sable', sombre)
  SURFACE = jeton('surface', sombre)
  SURFACE2 = jeton('surface2', sombre)
  BORDURE = jeton('bordure', sombre)
  ENCRE = jeton('encre', sombre)
  DOUCE = jeton('douce', sombre)
  APLAT = jeton('aplat', sombre)
  ALERTE = jeton('alerte', sombre)
  SUCCES = jeton('succes', sombre)
  BLANC = jeton('blanc')
}
palette(false)

/* ── Les polices, converties en TTF pour resvg ── */
const POLICES = []
for (const [fichier, poids, famille] of [
  ['ibm-plex-sans-400.woff2', '400', 'Plex'],
  ['ibm-plex-sans-600.woff2', '600', 'PlexSemi'],
  ['ibm-plex-sans-700.woff2', '700', 'PlexGras'],
]) {
  const ttf = await decompress(readFileSync(join(RACINE, 'public/fonts', fichier)))
  const chemin = `/tmp/marqueur-${poids}.ttf`
  writeFileSync(chemin, ttf)
  POLICES.push(chemin)
}
const R = 'Plex'      // 400
const S = 'PlexSemi'  // 600
const G = 'PlexGras'  // 700

/* ── Petits outils de dessin ── */
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const txt = (x, y, t, { f = R, s = 13, c = ENCRE, a = 'start', ls = 0, o = 1 } = {}) =>
  `<text x="${x}" y="${y}" font-family="${f}" font-size="${s}" fill="${c}"
     text-anchor="${a}" letter-spacing="${ls}" opacity="${o}">${esc(t)}</text>`
const rect = (x, y, w, h, { r = 0, f = 'none', s = 'none', sw = 1, o = 1 } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" stroke="${s}" stroke-width="${sw}" opacity="${o}"/>`
const ligne = (x1, y1, x2, y2, c = BORDURE, sw = 1) =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${sw}"/>`
const cercle = (x, y, r, f) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`

/*  LA BALANCE — dessinée à la main.
    Contrainte : lisible à 12 px. D'où le trait à 2, et les plateaux en
    gouttes pleines plutôt qu'en arcs, qui se referment en tache en dessous
    de 16 px. Coordonnées pensées sur une grille de 24. */
/*  ⚠️ PLATEAUX PLEINS, ET PAS DES GOUTTES VIDES.
    L'essai `essai-pictogramme.png` a tranché : en gouttes creuses, la balance
    se referme en étoile à 12 px. Pleines, elle tient jusqu'à 12 px. C'est la
    même leçon qu'au logotype : en petit, c'est la MASSE qui porte le sens. */
const balance = (couleur, echelle = 1, trac = 2) => `
  <g transform="scale(${echelle})" fill="none" stroke="${couleur}"
     stroke-width="${trac}" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 4.6v14.6"/>
    <path d="M7.4 19.4h9.2"/>
    <path d="M4.4 7.2h15.2"/>
    <path d="M1.9 7.2a2.6 2.6 0 0 0 5.2 0z" fill="${couleur}"/>
    <path d="M16.9 7.2a2.6 2.6 0 0 0 5.2 0z" fill="${couleur}"/>
    <circle cx="12" cy="4.6" r="1.1" fill="${couleur}" stroke="none"/>
  </g>`

const entete = (titre, sous) => `
  ${txt(38, 52, titre, { f: G, s: 21 })}
  ${txt(38, 72, sous, { s: 11.5, c: DOUCE })}`

const sectionTitre = (x, y, t) =>
  txt(x, y, t.toUpperCase(), { f: G, s: 9.5, c: DOUCE, ls: 1.15 })

const svg = (w, h, corps) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
     ${rect(0, 0, w, h, { f: SABLE })}${corps}</svg>`

/* ══════════════════════════════════════════════════════════════════
   MAQUETTE A — le marqueur et la page allégée
   ══════════════════════════════════════════════════════════════════ */
const L = 1240
const dessinerA = () => {
let a = ''
a += entete('Le marqueur de droit',
  'Un seul signe, partout. Du plus discret au plus explicatif : la pastille, le trait nu, le bouton.')
a += rect(38, 96, L - 76, 2, { f: BORDURE, o: .55 })

/* — les trois tailles — */
a += sectionTitre(38, 142, 'Les trois tailles')
a += rect(38, 158, L - 76, 78, { r: 8, f: SURFACE, s: BORDURE })
a += rect(41, 161, L - 82, 78, { r: 7, f: 'none', s: ENCRE, sw: 1.2, o: .14 })

a += rect(70, 189, 18, 18, { r: 6, f: APLAT })
a += `<g transform="translate(73,192) scale(.5)">${balance(BLANC, 1, 2.6)}</g>`
a += txt(98, 202, 'La pastille, 18 px — à côté d’un chiffre, dans un tableau', { s: 11.5 })
a += ligne(452, 176, 452, 218, BORDURE)
a += `<g transform="translate(486,192) scale(.63)">${balance(ENCRE, 1, 2)}</g>`
a += txt(511, 202, 'Le trait nu, 15 px — dans une phrase', { s: 11.5 })
a += ligne(760, 176, 760, 218, BORDURE)
a += rect(792, 185, 122, 26, { r: 6, f: SURFACE, s: BORDURE })
a += `<g transform="translate(802,192) scale(.56)">${balance(APLAT, 1, 2.1)}</g>`
a += txt(821, 202, 'Voir le droit', { f: S, s: 11, c: APLAT })
a += txt(928, 202, 'Le bouton, 26 px — la porte d’entrée du sujet', { s: 11.5 })

/* — le survol — */
a += sectionTitre(38, 288, 'Le survol, une phrase, jamais un paragraphe')
a += rect(38, 304, L - 76, 92, { r: 8, f: SURFACE, s: BORDURE })
a += txt(70, 334, 'DÉCOMPTE DES HEURES', { f: G, s: 9.5, c: DOUCE, ls: 1.1 })
a += txt(70, 362, 'à la journée', { f: S, s: 15 })
a += rect(186, 348, 18, 18, { r: 6, f: APLAT })
a += `<g transform="translate(189,351) scale(.5)">${balance(BLANC, 1, 2.6)}</g>`
a += cercle(232, 357, 3.6, ALERTE)
a += txt(242, 362, 'Écart', { f: S, s: 11.5, c: ALERTE })
/* l'infobulle */
a += rect(420, 318, 336, 34, { r: 6, f: ENCRE })
a += txt(436, 340, 'Vous décomptez à la journée. La loi décompte à la semaine.', { s: 11.5, c: SABLE })
a += `<path d="M520 352 l8 8 8 -8z" fill="${ENCRE}"/>`

/* — la page — */
a += sectionTitre(38, 458, 'La page, une fois allégée')
/*  La hauteur se CALCULE à partir des lignes, elle ne se devine pas : à la
    première écriture, le pied tombait 28 px sous le cadre. */
const LIGNES_TOP = 604
const LIGNE_H = 52
const NB_LIGNES = 5
const HAUTEUR_PAGE = (LIGNES_TOP + NB_LIGNES * LIGNE_H) - 474 + 46
a += rect(38, 474, L - 76, HAUTEUR_PAGE, { r: 8, f: SURFACE, s: BORDURE })
a += rect(41, 477, L - 82, HAUTEUR_PAGE - 2, { r: 7, f: 'none', s: ENCRE, sw: 1.4, o: .7 })

/* bande de verdict */
a += rect(38, 474, L - 76, 52, { r: 8, f: SURFACE2, o: .55 })
a += cercle(70, 500, 3.8, ALERTE)
a += txt(82, 504, 'Conforme — 1 point à corriger', { f: S, s: 12.5, c: ALERTE })
a += rect(298, 491, 18, 18, { r: 6, f: APLAT })
a += `<g transform="translate(301,494) scale(.5)">${balance(BLANC, 1, 2.6)}</g>`
a += rect(L - 200, 487, 116, 26, { r: 6, f: SURFACE, s: BORDURE })
a += `<g transform="translate(L - 189,494) scale(.56)">${balance(APLAT, 1, 2.1)}</g>`
a += txt(L - 170, 504, 'Voir le droit', { f: S, s: 11, c: APLAT })
a += ligne(38, 526, L - 38, 526, BORDURE)

/* en-têtes de colonnes */
const colX = { regle: 62, vous: 560, loi: 700, etat: 840 }
a += txt(colX.regle, 552, 'RÉGLAGE', { f: G, s: 9, c: DOUCE, ls: 1.1 })
a += txt(colX.vous, 552, 'VOUS', { f: G, s: 9, c: DOUCE, ls: 1.1 })
a += txt(colX.loi, 552, 'BÉNIN · BJ', { f: G, s: 9, c: DOUCE, ls: 1.1 })
a += txt(colX.etat, 552, 'ÉTAT', { f: G, s: 9, c: DOUCE, ls: 1.1 })

const lignes = [
  ['Majoration de la 41e à la 48e h', '12 %', '12 %', 'Au minimum', SUCCES, false],
  ['Majoration au-delà de la 48e h', '35 %', '35 %', 'Au minimum', SUCCES, false],
  ['Dimanche (jour)', '60 %', '50 %', 'Plus favorable', SUCCES, false],
  ['Décompte des heures', 'jour', 'semaine', 'Écart', ALERTE, true],
  ['Durée journalière maximale', '10 h', '12 h', 'Sous le plafond', SUCCES, false],
]
lignes.forEach(([lib, vous, loi, etat, coul, accent], i) => {
  const y = LIGNES_TOP + i * LIGNE_H
  if (accent) a += rect(40, y + 6, L - 80, 48, { r: 6, f: SABLE })
  a += ligne(38, y, L - 38, y, BORDURE, 1)
  a += txt(colX.regle, y + 31, lib, { f: accent ? S : R, s: 13 })
  a += txt(colX.vous, y + 31, vous, { f: S, s: 13 })
  a += txt(colX.loi, y + 31, loi, { s: 13, c: DOUCE })
  a += cercle(colX.etat, y + 27, 3.6, coul)
  a += txt(colX.etat + 11, y + 31, etat, { f: S, s: 11.5, c: coul })
  /* le marqueur, au bout de chaque ligne */
  if (accent) {
    a += rect(L - 82, y + 20, 18, 18, { r: 6, f: APLAT })
    a += `<g transform="translate(${L - 79},${y + 23}) scale(.5)">${balance(BLANC, 1, 2.6)}</g>`
  } else {
    a += `<g transform="translate(${L - 80},${y + 23}) scale(.6)">${balance(DOUCE, 1, 1.9)}</g>`
  }
})

const PIED_Y = 474 + HAUTEUR_PAGE
a += ligne(38, PIED_Y - 46, L - 38, PIED_Y - 46, BORDURE)
a += txt(62, PIED_Y - 17, '180 mots au lieu de 609', { s: 11.5, c: DOUCE })
a += txt(L - 62, PIED_Y - 17, 'un seul point demande votre attention', { s: 11.5, c: DOUCE, a: 'end' })

return svg(L, PIED_Y + 20, a)
}

/* ══════════════════════════════════════════════════════════════════
   MAQUETTE B — le panneau, deux écritures
   ══════════════════════════════════════════════════════════════════ */
const W = 1240
const dessinerB = () => {
let b = ''
b += entete('Le panneau, quand on clique sur le marqueur',
  'Deux écritures du même contenu. À gauche : l’explication seule. À droite : l’explication, puis le texte de loi.')
b += rect(38, 96, W - 76, 2, { f: BORDURE, o: .55 })

const CADRE_X = [38, 630]
const largeurPanneau = 572

/*  Fabrique du panneau : le même cadre, deux corps.
    c'est le point important de la maquette — la DIFFÉRENCE est dans le corps,
    pas dans l'habillage. */
const panneau = (x, variante) => {
  let p = ''
  const y0 = 150
  const h = variante === 'A' ? 424 : 442
  /* planche + ombre dure (3 px, blur 0 — C9) */
  p += rect(x + 3, y0 + 3, largeurPanneau, h, { r: 8, f: ENCRE, o: .9 })
  p += rect(x, y0, largeurPanneau, h, { r: 8, f: SURFACE, s: ENCRE, sw: 2 })

  /* l'en-tête */
  p += rect(x + 18, y0 + 20, 22, 22, { r: 6, f: APLAT })
  p += `<g transform="translate(${x + 21},${y0 + 23}) scale(.58)">${balance(BLANC, 1, 2.4)}</g>`
  p += txt(x + 52, y0 + 33, 'Décompte des heures supplémentaires', { f: G, s: 13.5 })
  p += txt(x + 52, y0 + 50, 'Bénin (BJ) · loi 98-004 · art. 147', { s: 11, c: DOUCE })
  p += ligne(x, y0 + 64, x + largeurPanneau, y0 + 64, BORDURE)

  /* le verdict — icône + mot, jamais la couleur seule (C7) */
  p += rect(x + 1, y0 + 65, largeurPanneau - 2, 38, { f: SABLE })
  p += `<g transform="translate(${x + 18},${y0 + 74}) scale(.72)">${balance(ALERTE, 1, 2)}</g>`
  p += txt(x + 46, y0 + 89, 'Ce n’est pas une faute — mais ce n’est pas la loi.', { f: S, s: 11.5, c: ALERTE })
  p += ligne(x, y0 + 103, x + largeurPanneau, y0 + 103, BORDURE)

  let y = y0 + 132
  p += txt(x + 18, y, 'Vous décomptez à la journée. La loi décompte à la semaine.', { s: 13 })
  y += 22
  if (variante === 'A') {
    p += txt(x + 18, y, 'En clair : une heure faite un mardi soir compte comme', { s: 13 })
    y += 19
    p += txt(x + 18, y, 'supplémentaire chez vous dès la 9e heure du jour. La loi ne', { s: 13 })
    y += 19
    p += txt(x + 18, y, 'la compte qu’au-delà de 40 heures dans la semaine. Vous', { s: 13 })
    y += 19
    p += txt(x + 18, y, 'pouvez donc payer des heures que la loi ne considère pas', { s: 13 })
    y += 19
    p += txt(x + 18, y, 'comme supplémentaires.', { s: 13 })
    y += 26
    /* la citation */
    p += rect(x + 18, y - 12, 3, 58, { f: APLAT })
    p += txt(x + 32, y + 4, '« Les heures effectuées au-delà de la durée légale', { s: 12, c: DOUCE })
    p += txt(x + 32, y + 21, 'hebdomadaire ouvrent droit à une majoration… »', { s: 12, c: DOUCE })
    p += txt(x + 32, y + 38, 'Loi 98-004, art. 147', { f: S, s: 10.5, c: DOUCE })
    y += 68
    p += txt(x + 18, y, 'Aucun texte n’interdit de décompter autrement.', { s: 12, c: DOUCE })
    y += 17
    p += txt(x + 18, y, 'C’est pourquoi nous le signalons sans le corriger.', { s: 12, c: DOUCE })
  } else {
    p += txt(x + 18, y, 'En clair : vous pouvez payer des heures que la loi ne', { s: 13 })
    y += 19
    p += txt(x + 18, y, 'considère pas comme supplémentaires.', { s: 13 })
    y += 30
    /* le bloc « ce que dit le texte » */
    const bh = 116
    p += rect(x + 18, y - 12, largeurPanneau - 36, bh, { r: 6, f: SABLE, s: BORDURE })
    p += txt(x + 32, y + 8, 'Ce que dit le texte', { f: S, s: 11.5 })
    p += txt(x + largeurPanneau - 32, y + 8, 'art. 147', { s: 11, c: DOUCE, a: 'end' })
    p += ligne(x + 18, y + 20, x + largeurPanneau - 18, y + 20, BORDURE)
    p += txt(x + 32, y + 40, '« Les heures effectuées au-delà de la durée', { s: 12, c: DOUCE })
    p += txt(x + 32, y + 57, 'légale hebdomadaire ouvrent droit à une', { s: 12, c: DOUCE })
    p += txt(x + 32, y + 74, 'majoration de 12 % de la 41e à la 48e heure… »', { s: 12, c: DOUCE })
    p += ligne(x + 18, y + 86, x + largeurPanneau - 18, y + 86, BORDURE)
    p += txt(x + 32, y + 100, 'Convention collective générale du 30 décembre 2005 — lue partiellement',
      { s: 10.5, c: DOUCE })
    y += bh + 24
    p += txt(x + 18, y, 'Aucun texte n’interdit de décompter autrement.', { s: 12, c: DOUCE })
  }

  /* le pied */
  const py = y0 + h
  p += ligne(x, py - 46, x + largeurPanneau, py - 46, BORDURE)
  p += txt(x + 18, py - 27, 'Ce point ne bloque rien', { s: 10.5, c: DOUCE })
  /* UN SEUL bouton d'action maximal par écran : ici, l'action, c'est comprendre. */
  p += rect(x + largeurPanneau - 138, py - 38, 120, 28, { r: 6, f: APLAT })
  p += txt(x + largeurPanneau - 78, py - 19, 'J’AI COMPRIS', { f: G, s: 9.5, c: BLANC, a: 'middle', ls: .7 })
  return p
}

b += sectionTitre(CADRE_X[0], 138, 'A — L’explication, et rien d’autre')
b += sectionTitre(CADRE_X[1], 138, 'B — L’explication, puis le texte de loi')
b += panneau(CADRE_X[0], 'A')
b += panneau(CADRE_X[1], 'B')

/* la note de bas de planche */
b += txt(38, 668, 'Même cadre, même balance, même bouton : ce qui change est la quantité de preuve, pas le dessin.',
  { s: 11.5, c: DOUCE })
b += txt(38, 690, 'La forme B est ma recommandation : elle répond à « pourquoi je lis ça ? » avant de citer le texte.',
  { s: 11.5, c: DOUCE })

return svg(W, 712, b)
}

/* ── rendu, dans les deux thèmes ──
   Le dépôt interdit de livrer une maquette sans son pendant sombre : un
   marqueur qui disparaît sur espresso est un marqueur qui n'existe pas. */
const rendre = (source, nom) => {
  const resvg = new Resvg(source, {
    font: { fontFiles: POLICES, loadSystemFonts: false, defaultFontFamily: R },
    fitTo: { mode: 'width', value: 1240 },
  })
  const png = resvg.render().asPng()
  writeFileSync(join(ICI, nom), png)
  console.log('✓', nom, `${Math.round(png.length / 1024)} Ko`)
}

if (process.env.DUMP) {
  palette(false)
  writeFileSync('/tmp/ma.svg', dessinerA())
  process.exit(0)
}
for (const [sombre, suffixe] of [[false, ''], [true, '-sombre']]) {
  palette(sombre)
  rendre(dessinerA(), `A-marqueur-et-page-allegee${suffixe}.png`)
  rendre(dessinerB(), `B-panneau-deux-ecritures${suffixe}.png`)
}
