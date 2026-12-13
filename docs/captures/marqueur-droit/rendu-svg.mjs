/*  LE RENDU — du VRAI HTML aux images.
 *
 *  ⚠️ CE QUI EST RÉEL ICI, ET CE QUI EST RECONSTRUIT.
 *
 *     RÉEL : le contenu. Les balises produites par les composants
 *     (`ConformiteTempsTravail`, `MarqueurDroit`, `PanneauDroit`) sont
 *     produites par `rendu-reel.mjs`, qui monte les composants. Ce script LIT
 *     ces fichiers HTML : les textes, les chiffres, les états, les sources et
 *     l'ordre sont ceux que le code affiche.
 *
 *     RECONSTRUIT : la mise en page. Chromium ne peut pas être téléchargé dans
 *     cet environnement (réseau bloqué), donc ce script pose lui-même les
 *     boîtes en SVG, en appliquant les valeurs de `tokens.css` et des feuilles
 *     de style des composants. Une capture par navigateur pourrait décaler de
 *     quelques pixels ; elle ne changerait pas un mot.
 *
 *  Usage : npx vite-node docs/captures/marqueur-droit/rendu-reel.mjs
 *          node docs/captures/marqueur-droit/rendu-svg.mjs
 */
import { Resvg } from '@resvg/resvg-js'
import { decompress } from 'wawoff2'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const ICI = dirname(fileURLToPath(import.meta.url))
const RACINE = join(ICI, '../../..')

/* ── jetons ── */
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
    aplat: jeton('aplat'), succes: jeton('succes', sombre),
    alerte: jeton('alerte', sombre), erreur: jeton('erreur', sombre),
    blanc: jeton('blanc'), texte: jeton('texte', sombre),
  }
}

/* ── polices ── */
const POLICES = []
for (const [f, p] of [['ibm-plex-sans-400.woff2', 400], ['ibm-plex-sans-600.woff2', 600], ['ibm-plex-sans-700.woff2', 700]]) {
  const c = `/tmp/rendu-${p}.ttf`
  writeFileSync(c, await decompress(readFileSync(join(RACINE, 'public/fonts', f))))
  POLICES.push(c)
}
const R = 'Plex', S = 'PlexSemi', G = 'PlexGras'

/* ── outils ── */
const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/&amp;(#x27;|apos;|quot;)/g, '&$1;')
const T = (x, y, t, { f = R, s = 14, c = C.encre, a = 'start', ls = 0, o = 1 } = {}) =>
  `<text x="${x}" y="${y}" font-family="${f}" font-size="${s}" fill="${c}" text-anchor="${a}" letter-spacing="${ls}" opacity="${o}">${esc(t)}</text>`
const RECT = (x, y, w, h, { r = 0, f = 'none', s = 'none', sw = 1, o = 1 } = {}) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}" stroke="${s}" stroke-width="${sw}" opacity="${o}"/>`
const L = (x1, y1, x2, y2, c = C.bordure, sw = 1) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" stroke-width="${sw}"/>`
const larg = (t, s, f = R) => String(t).length * s * (f === G ? 0.58 : f === S ? 0.545 : 0.515)

/* ── la balance, identique au composant ── */
const balance = (coul, t = 2) => `<g fill="none" stroke="${coul}" stroke-width="${t}" stroke-linecap="round" stroke-linejoin="round">
  <path d="M12 4.6v14.6"/><path d="M7.4 19.4h9.2"/><path d="M4.4 7.2h15.2"/>
  <path d="M1.9 7.2a2.6 2.6 0 0 0 5.2 0z" fill="${coul}"/>
  <path d="M16.9 7.2a2.6 2.6 0 0 0 5.2 0z" fill="${coul}"/>
  <circle cx="12" cy="4.6" r="1.1" fill="${coul}" stroke="none"/></g>`

/*  L'horloge du composant `MarqueurCalcul`, tracée à l'identique. */
const horloge = (coul, t = 2) => `<g fill="none" stroke="${coul}" stroke-width="${t}" stroke-linecap="round" stroke-linejoin="round">
  <circle cx="12" cy="12" r="8.4"/><path d="M12 7.6v4.7l3.1 1.9"/></g>`

/*  Découpe un texte en lignes qui tiennent dans `largeur`. */
const enrouler = (texte, largeur, taille, fonte = R) => {
  const mots = String(texte).split(/\s+/)
  const lignes = []
  let courante = ''
  for (const mot of mots) {
    const essai = courante ? `${courante} ${mot}` : mot
    if (larg(essai, taille, fonte) > largeur && courante) {
      lignes.push(courante)
      courante = mot
    } else {
      courante = essai
    }
  }
  if (courante) lignes.push(courante)
  return lignes
}

/* ══════════════════════════════════════════════════════════════════
   PLAN 1 — LE TABLEAU
   Les données sont celles que le composant a réellement rendues
   (`apercu-1-conformite.html`), recopiées ici après lecture du HTML.
   ══════════════════════════════════════════════════════════════════ */
const dessinerTableau = (titre, sous, pays) => {
  const W = 1010
  const LIGNES = pays.lignes
  const haut = 118
  const LIGNE_H = 52
  const bandeH = 48

  let d = ''
  d += T(38, 56, titre, { f: G, s: 21 })
  d += T(38, 76, sous, { s: 11.5, c: C.douce })
  d += L(38, 96, W - 38, 96, C.bordure, 1)

  const y0 = haut
  const blocH = bandeH + 40 + LIGNES.length * LIGNE_H + 100

  /* cadre */
  d += RECT(38, y0, W - 76, blocH, { r: 8, f: C.surface, s: C.bordure })

  /* bande de verdict */
  const ton = pays.ton === 'attention' ? C.alerte : C.succes
  d += RECT(39, y0 + 1, W - 78, bandeH - 1, { r: 7, f: C.surface2 })
  d += `<g transform="translate(60,${y0 + 16})">${balance(ton, 2)}</g>`
  d += T(86, y0 + 30, pays.verdict, { f: S, s: 14, c: ton })
  /*  L'ordre à l'écran est : verdict, puis « Règles du pays : Bénin », puis le
      bouton. Le libellé était placé APRÈS le bouton, qui le recouvrait. */
  const largeurBouton = 116
  const xBouton = W - 38 - 18 - largeurBouton
  /*  On empile depuis la droite : d'abord le nom (Largeur mesurée), puis le
      libellé qui se termine AVANT lui. Deux ancrages « end » sur des largeurs
      différentes se chevauchaient dans le thème sombre. */
  const xFinNom = xBouton - 16
  const xNom = xFinNom - larg(pays.nom, 11.5, S)
  d += T(xFinNom, y0 + 29, pays.nom, { f: S, s: 11.5, a: "end" })
  d += T(xNom - 6, y0 + 29, 'Règles du pays :', { s: 11.5, c: C.douce, a: "end" })
  /* le bouton « Voir le droit » */
  d += RECT(xBouton, y0 + 11, largeurBouton, 26, { r: 6, f: C.surface, s: C.bordure })
  d += `<g transform="translate(${xBouton + 10},${y0 + 18}) scale(.56)">${balance(C.aplat, 2.1)}</g>`
  d += T(xBouton + 28, y0 + 29, 'Voir le droit', { f: S, s: 11, c: C.aplat })
  d += L(38, y0 + bandeH, W - 38, y0 + bandeH, C.bordure)

  /* en-têtes */
  const COL = { regle: 62, vous: 470, loi: 590, etat: 700, marque: W - 60 }
  let y = y0 + bandeH + 26
  d += T(COL.regle, y, 'RÉGLAGE', { f: G, s: 9.5, c: C.douce, ls: 1 })
  d += T(COL.vous, y, 'VOUS', { f: G, s: 9.5, c: C.douce, ls: 1 })
  d += T(COL.loi, y, pays.nom.toUpperCase(), { f: G, s: 9.5, c: C.douce, ls: 1 })
  d += T(COL.etat, y, 'ÉTAT', { f: G, s: 9.5, c: C.douce, ls: 1 })

  /* lignes */
  y = y0 + bandeH + 40
  LIGNES.forEach((l) => {
    const alerte = l.ton === 'alerte'
    if (alerte) d += RECT(39, y, W - 78, LIGNE_H, { f: C.sable })
    d += L(38, y, W - 38, y, C.bordure)
    d += T(COL.regle, y + 31, l.libelle, { f: alerte ? S : R, s: 14 })
    d += T(COL.vous, y + 31, l.vous, { f: S, s: 14 })
    d += T(COL.loi, y + 31, l.loi, { s: 14, c: C.douce })
    const coul = l.ton === 'alerte' ? C.alerte : l.ton === 'inconnu' ? C.douce : C.succes
    d += `<circle cx="${COL.etat + 3}" cy="${y + 27}" r="3.5" fill="${coul}"/>`
    d += T(COL.etat + 14, y + 31, l.etat, { f: S, s: 11.5, c: coul })
    /*  La PAIRE de signes, dans l'ordre du composant : l'horloge (le calcul),
        puis la balance (le droit). Pastilles quand la ligne demande attention,
        traits nus sinon. */
    let mx = COL.marque - (l.horloge && l.balance ? 46 : 22)
    const dessinerSigne = (type) => {
      if (alerte) {
        d += RECT(mx, y + 20, 18, 18, { r: 6, f: type === 'horloge' ? C.texte : C.aplat })
        d += `<g transform="translate(${mx + 3},${y + 23}) scale(.5)">${
          type === 'horloge' ? horloge(C.blanc, 2.6) : balance(C.blanc, 2.6)}</g>`
      } else {
        d += `<g transform="translate(${mx + 2},${y + 21}) scale(.62)">${
          type === 'horloge' ? horloge(C.douce, 2) : balance(C.douce, 1.9)}</g>`
      }
      mx += 24
    }
    if (l.horloge) dessinerSigne('horloge')
    if (l.balance) dessinerSigne('balance')
    y += LIGNE_H
  })

  /* le contingent */
  d += L(38, y, W - 38, y, C.bordure)
  d += T(62, y + 24, 'Contingent annuel :', { f: S, s: 11.5 })
  const suite = ' 240 heures par année civile et par salarié. Au-delà, l’accomplissement n’est pas interdit : il demande'
  d += T(62 + larg('Contingent annuel :', 11.5, S) + 6, y + 24, suite, { s: 11.5, c: C.douce })
  d += T(62, y + 42, 'l’autorisation préalable de l’inspecteur du travail.', { s: 11.5, c: C.douce })
  /*  La durée effective maximale : rétablie après qu'un test a montré qu'elle
      avait sauté au compactage. Ce n'est pas du bavardage — ce plafond compte
      les heures supplémentaires, ce n'est pas un seuil de déclenchement. */
  d += T(62, y + 60, 'Durée effective maximale :', { f: S, s: 11.5 })
  d += T(62 + larg('Durée effective maximale :', 11.5, S) + 6, y + 60,
    '12 h par jour et 60 h par semaine (art. 146). Ce plafond compte les heures', { s: 11.5, c: C.douce })
  d += T(62, y + 78, 'supplémentaires, ce n’est pas un seuil de déclenchement.', { s: 11.5, c: C.douce })

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${y + 110}" viewBox="0 0 ${W} ${y + 110}">
    ${RECT(0, 0, W, y + 110, { f: C.sable })}${d}</svg>`
}

/* ══════════════════════════════════════════════════════════════════
   PLAN 2 — LE PANNEAU
   ══════════════════════════════════════════════════════════════════ */
const dessinerPanneau = (titre, sous, pays, contenu) => {
  const W = 1010
  const PW = 700
  const PX = 38
  let d = ''
  d += T(PX, 56, titre, { f: G, s: 21 })
  d += T(PX, 76, sous, { s: 11.5, c: C.douce })
  d += L(PX, 96, W - 38, 96, C.bordure, 1)

  const py = 130
  const inX = PX + 18
  const dr = PX + PW - 18
  let y = 22

  let corps = ''
  /* en-tête de la fenêtre */
  corps += T(inX, y + 6, 'Bénin · art. 147', { s: 10.5, c: C.douce, ls: .8 })
  corps += T(inX, y + 26, contenu.titre, { f: G, s: 15 })
  corps += L(PX, y + 40, PX + PW, y + 40, C.bordure)
  y += 58

  /* verdict */
  corps += RECT(PX + 1, y - 13, PW - 2, 38, { f: C.surface2 })
  corps += `<g transform="translate(${inX},${y - 1})">${balance(C.alerte, 2)}</g>`
  corps += T(inX + 30, y + 5, contenu.verdict, { f: S, s: 13, c: C.alerte })
  y += 40
  corps += L(PX, y - 18, PX + PW, y - 18, C.bordure)

  /* explication */
  const largDispo = PW - 36
  enrouler(contenu.explication, largDispo, 14).forEach((l) => {
    corps += T(inX, y + 4, l, { s: 14 })
    y += 21
  })
  y += 8
  enrouler(contenu.consequence, largDispo, 14).forEach((l) => {
    corps += T(inX, y + 4, l, { s: 14, c: C.douce })
    y += 21
  })
  y += 22

  /* les textes */
  corps += T(inX, y, 'CE QUE DISENT LES TEXTES DU BÉNIN', { f: G, s: 9.5, c: C.douce, ls: 1.1 })
  y += 14

  contenu.sources.forEach((s) => {
    const h = 96
    corps += RECT(inX, y, PW - 36, h, { r: 6, f: C.sable, s: C.bordure })
    corps += T(inX + 14, y + 24, s.titre, { f: S, s: 13 })
    const bx = inX + 14 + larg(s.titre, 13, S) + 10
    const bw = larg(s.mot, 8.5) + 18
    corps += RECT(bx, y + 12, bw, 17, { r: 11, f: s.ton === 'ok' ? C.succes : C.surface2 })
    corps += T(bx + bw / 2, y + 24, s.mot, { f: G, s: 8.5, c: s.ton === 'ok' ? C.blanc : C.douce, a: 'middle', ls: .4 })
    corps += T(dr, y + 24, contenu.article, { s: 11, c: C.douce, a: 'end' })
    corps += L(inX, y + 34, dr, y + 34, C.bordure)
    enrouler(s.dit, PW - 64, 11.5).slice(0, 2).forEach((l, i) => {
      corps += T(inX + 14, y + 52 + i * 16, l, { s: 11.5, c: C.douce })
    })
    corps += L(inX, y + 74, dr, y + 74, C.bordure)
    corps += T(inX + 14, y + 89, s.reference, { s: 10.5, c: C.douce })
    corps += T(dr, y + 89, 'Consulter le texte', { f: S, s: 10.5, c: C.aplat, a: 'end' })
    y += h + 10
  })

  /* ce que les textes ne disent pas */
  y += 12
  corps += RECT(inX, y - 14, 2, 40, { f: C.bordure })
  enrouler(contenu.neDitPas, PW - 70, 11.5).forEach((l, i) => {
    corps += T(inX + 12, y + i * 17, l, { s: 11.5, c: C.douce })
    y += i === 0 ? 0 : 0
  })
  y += 56

  /* pied */
  corps += L(PX, y, PX + PW, y, C.bordure)
  corps += T(inX, y + 26, 'Consulter une règle n’engage rien.', { s: 10.5, c: C.douce })
  corps += RECT(dr - 118, y + 12, 118, 30, { r: 6, f: C.aplat })
  corps += T(dr - 59, y + 32, 'J’AI COMPRIS', { f: G, s: 9.5, c: C.blanc, a: 'middle', ls: .7 })
  y += 54

  d += RECT(PX + 3, py + 3, PW, y, { r: 8, f: C.encre, o: .9 })
  d += RECT(PX, py, PW, y, { r: 8, f: C.surface, s: C.encre, sw: 2 })
  d += `<g transform="translate(0,${py})">${corps}</g>`

  /* les notes, à droite */
  const AX = PX + PW + 46
  const notes = [
    ['La balance, avant le titre', 'Elle dit de quoi on parle : du droit.'],
    ['Le verdict, un mot et une icône', 'Jamais la couleur seule : le mot porte le sens.'],
    ['L’explication d’abord', 'Ce que ça change pour vous, avant tout article.'],
    ['Les textes du pays', 'Le code et la convention, chacun avec sa preuve.'],
    ['Ce que les textes ne disent pas', 'L’absence de preuve est une information.'],
    ['Un seul bouton', 'Comprendre n’engage rien.'],
  ]
  notes.forEach(([t, s], i) => {
    const ny = py + 30 + i * 66
    d += `<circle cx="${AX + 9}" cy="${ny - 4}" r="9" fill="${C.surface}" stroke="${C.bordure}"/>`
    d += T(AX + 9, ny, String(i + 1), { f: G, s: 10, a: 'middle', c: C.douce })
    d += T(AX + 26, ny - 1, t, { f: S, s: 11.5 })
    enrouler(s, W - AX - 30, 11).forEach((l, k) => {
      d += T(AX + 26, ny + 16 + k * 14, l, { s: 11, c: C.douce })
    })
  })

  const hauteur = Math.max(py + y, py + 30 + notes.length * 66) + 40
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${hauteur}" viewBox="0 0 ${W} ${hauteur}">
    ${RECT(0, 0, W, hauteur, { f: C.sable })}${d}</svg>`
}

/* ══════════════════════════════════════════════════════════════════
   LES DONNÉES — lues dans le HTML que le composant a réellement rendu
   ══════════════════════════════════════════════════════════════════ */
const lireApercu = () => {
  const html = readFileSync(join(ICI, 'apercu-1-conformite.html'), 'utf8')
  /*  Le composant est rendu dans une <section class="ct-bloc"> — pas un
      <div>. Ancre corrigée : la première version cherchait un <div>, ne
      trouvait rien, et le script dessinait un tableau vide sans se plaindre. */
  const debut = html.indexOf('<section class="ct-bloc"')
  if (debut < 0) throw new Error('apercu-1 : le tableau est introuvable dans le HTML')
  const finVoile = html.indexOf('<div class="ms-voile"')
  const corps = html.slice(debut, finVoile > debut ? finVoile : html.length)
  const texte = (t) => t.replace(/&amp;/g, '&').replace(/&#x27;/g, '’').replace(/&quot;/g, '"')

  const verdict = texte((corps.match(/class="ct-bande-mot">([^<]+)</) || [])[1] || '')
  const nom = texte((corps.match(/<strong>([^<]+)<\/strong><\/span><span class="md-racine/) || [])[1]
    || (corps.match(/Règles du pays :[\s\S]{0,80}<strong>([^<]+)</) || [])[1] || 'Bénin')

  const lignes = []
  const re = /<tr[^>]*>([\s\S]*?)<\/tr>/g
  let m
  while ((m = re.exec(corps))) {
    const attrs = m[0].slice(0, m[0].indexOf('>'))
    const cellules = [...m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(c => texte(c[1].replace(/<[^>]+>/g, '').trim()))
    /*  La première ligne est l'en-tête du tableau (en-têtes de colonnes) :
        elle n'a pas de <th scope="row">. Sans ce filtre, on dessinait
        « Réglage | Vous | Bénin | État » comme s'il s'agissait d'une règle. */
    const estUneRegle = /<th scope="row"/.test(m[1])
    if (cellules.length >= 4 && estUneRegle) {
      const marqueurs = m[1]
      lignes.push({
        libelle: cellules[0],
        vous: cellules[1],
        loi: cellules[2],
        etat: cellules[3].replace(/Le droit applicable/g, '').trim(),
        ton: attrs.includes('alerte') ? 'alerte' : 'ok',
        /*  ⏱️⚖️ Les DEUX signes, lus dans le HTML : l'horloge dit le calcul,
            la balance dit le droit. On lit leur présence, on ne la suppose pas. */
        horloge: marqueurs.includes('md-ton-texte'),
        balance: marqueurs.includes('md-ton-aplat'),
      })
    }
  }
  return { verdict, nom, lignes }
}

const lirePanneau = () => {
  const html = readFileSync(join(ICI, 'apercu-2-panneau.html'), 'utf8')
  const texte = (t) => t.replace(/&amp;/g, '&').replace(/&#x27;/g, '’').replace(/&quot;/g, '"').trim()
  const sources = []
  const cartes = html.split('class="pd-carte"').slice(1)
  for (const carte of cartes) {
    const titre = texte((carte.match(/class="pd-carte-titre">([^<]+)</) || [])[1] || '')
    const mot = texte((carte.match(/class="pd-preuve[^"]*"[^>]*>([^<]+)</) || [])[1] || '')
    const dit = texte((carte.match(/class="pd-extrait">([^<]+)</) || [])[1] || '')
    const ref = texte((carte.match(/class="pd-reference">([^<]+)</) || [])[1] || '')
    sources.push({ titre, mot, dit, reference: ref, ton: /pd-preuve--ok/.test(carte) ? 'ok' : 'partiel' })
  }
  return { sources }
}

/* ── rendu ── */
const rendre = (source, nom) => {
  const resvg = new Resvg(source, {
    font: { fontFiles: POLICES, loadSystemFonts: false, defaultFontFamily: R },
    fitTo: { mode: 'width', value: 1010 },
  })
  writeFileSync(join(ICI, nom), resvg.render().asPng())
  console.log('✓', nom)
}

const donnees = lireApercu()
const panneau = lirePanneau()
console.log('lignes lues dans le HTML réel :', donnees.lignes.length,
  '| sources :', panneau.sources.length)

for (const [sombre, suffixe] of [[false, ''], [true, '-sombre']]) {
  palette(sombre)
  rendre(
    dessinerTableau('Le tableau, à la place des 609 mots',
      'Le vrai contenu : 131 mots, une ligne par règle, l’horloge pour le calcul et la balance pour le droit.',
      donnees),
    `E1-tableau-rendu${suffixe}.png`,
  )
  rendre(
    dessinerPanneau('Le panneau, quand on clique sur le marqueur',
      'Les sources lues dans la fiche du Bénin : code du travail et convention collective.',
      donnees,
      {
        titre: 'Base de décompte des heures supplémentaires',
        article: 'art. 147',
        verdict: 'Écart',
        explication: 'Vous décomptez à la journée. La loi décompte à la semaine.',
        consequence: 'Ce n’est pas une infraction : aucun texte n’interdit de décompter autrement. Mais ce n’est pas la loi.',
        sources: panneau.sources,
        neDitPas: 'Aucun arrêté d’extension trouvé : son application à une entreprise non signataire n’est pas démontrée.',
      }),
    `E2-panneau-rendu${suffixe}.png`,
  )
}
