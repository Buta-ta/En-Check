/**
 * L'ORGANIGRAMME SUR PAPIER
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ POURQUOI UN DESSIN, ET PAS UNE CAPTURE D'ÉCRAN
 *
 *    `html2canvas` photographie le DOM : il faut que l'arbre soit
 *    entièrement déplié et visible, sinon on photographie la fenêtre — donc
 *    les noms coupés en haut de la modale, exactement ce qu'on voulait
 *    éviter. Et sur trente personnes, le cliché fait plusieurs milliers de
 *    pixels de haut, compressé dans une seule page A4 : illisible.
 *
 *    Ici on REDESSINE l'arbre avec jsPDF. Conséquence utile : le papier ne
 *    dépend plus de la taille de la fenêtre, la pagination est choisie, et
 *    un arbre replié dans l'écran sort complet sur le papier — un
 *    organigramme qui part en réunion ne doit pas dépendre d'un clic.
 *
 * ⚠️ CE FICHIER NE CONNAÎT PAS REACT
 *    Il reçoit `arbreGlobal` (le même que la vue) et rend un document. Un
 *    test peut donc l'appeler sans navigateur, comme `registrePersonnelPdf`.
 *
 * ⚠️ POLICE HELVETICA = WINANSI
 *    Pas d'émoji, pas de « · », pas de flèche. Les libellés de niveau
 *    viennent de `libelleNiveau`, déjà en texte simple.
 */

import { jsPDF } from 'jspdf'
import { initialesDe, libelleNiveau, nomComplet } from './organigrammeArbre'

/*  La charte, en dur : jsPDF ne lit pas les variables CSS. Ce sont les
    valeurs de `src/styles/tokens.css` (thème clair), pas des inventions. */
const ENCRE = [42, 23, 8]
const DOUCE = [107, 74, 50]
const ARGILE = [126, 74, 38]
const TRAIT = [150, 126, 102]

const MARGE = 14
const LARGEUR_CARTE = 62
const HAUTEUR_CARTE = 21
const ECART_H = 7
const ECART_V = 13
const BAS_DE_CARTE = HAUTEUR_CARTE + 4

/**  La largeur d'une feuille de sous-branches = somme des enfants + écarts. */
const largeurDe = (noeud) => {
  if (!noeud.enfants || noeud.enfants.length === 0) return LARGEUR_CARTE
  const enfants = noeud.enfants.reduce((somme, enfant) => somme + largeurDe(enfant), 0)
  return Math.max(LARGEUR_CARTE, enfants + ECART_H * (noeud.enfants.length - 1))
}

/**  Hauteur totale de la descendance : ce qui décide du saut de page. */
const hauteurDe = (noeud) => {
  if (!noeud.enfants || noeud.enfants.length === 0) return HAUTEUR_CARTE
  return BAS_DE_CARTE + ECART_V + Math.max(...noeud.enfants.map(hauteurDe))
}

/**
 *  ⚠️ NETTOYER AVANT D'ÉCRIRE, PAS APRÈS.
 *  Helvetica ne connaît que WinAnsi : un point médian ou un tiret cadratin
 *  sort en bouillie, et ça ne se voit qu'à l'impression. Les noms de poste
 *  viennent de la base, donc du clavier de quelqu'un : on ne peut rien
 *  supposer. Le remplacement garde le sens (« Directeur — Operations » se
 *  lit « Directeur - Operations »), il ne supprime pas le mot.
 */
const texte = (valeur) => String(valeur ?? '')
  .replace(/[\u2018\u2019\u201B]/g, "'")
  .replace(/[\u201C\u201D\u201F]/g, '"')
  .replace(/[\u2013\u2014\u2015]/g, '-')
  .replace(/\u2026/g, '...')
  .replace(/[\u00B7\u2022\u25CF]/g, '-')
  .replace(/[\u00A0\u202F\u2009]/g, ' ')

/**  Coupe un texte à la largeur utile, sans jamais dépasser `maxLignes`. */
const couper = (doc, valeur, largeur, maxLignes) => {
  const lignes = doc.splitTextToSize(texte(valeur), largeur)
  return lignes.slice(0, maxLignes)
}

/**
 * Dessine une carte : le nom, le poste, et la ligne du bas (niveau + effectif).
 * Le rectangle est doublé — le « double feutre » de la charte : une feuille
 * d'encre sous une feuille de sable, décalée de 1 mm.
 */
const dessinerCarte = (doc, noeud, x, y) => {
  const personne = noeud.personne
  const bas = y + HAUTEUR_CARTE

  doc.setDrawColor(...ENCRE)
  doc.setFillColor(...ENCRE)
  doc.roundedRect(x + 1, y + 1, LARGEUR_CARTE, HAUTEUR_CARTE, 1.6, 1.6, 'F')

  doc.setFillColor(251, 244, 233)
  doc.roundedRect(x, y, LARGEUR_CARTE, HAUTEUR_CARTE, 1.6, 1.6, 'FD')

  //  L'avatar : un cercle d'encre, les initiales dedans.
  const centreY = y + 6.4
  doc.setDrawColor(...ENCRE)
  doc.circle(x + 6.2, centreY, 3.9, 'D')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(6.4)
  doc.setTextColor(...ENCRE)
  doc.text(texte(initialesDe(personne)).slice(0, 2), x + 6.2, centreY + 0.9, { align: 'center' })

  //  Le nom : deux lignes au plus. Au-delà, c'est la fenêtre qui mentirait.
  const largeurTexte = LARGEUR_CARTE - 14
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(7.4)
  const lignesNom = couper(doc, nomComplet(personne), largeurTexte, 2)
  lignesNom.forEach((ligne, i) => {
    doc.text(ligne, x + 11.6, y + 5.2 + i * 3.3)
  })

  //  Le poste : une seule ligne, coupée. Le papier n'a pas de survol.
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(5.6)
  doc.setTextColor(...DOUCE)
  const poste = couper(doc, personne.position || 'Poste a preciser', largeurTexte, 1)
  doc.text(poste, x + 11.6, y + 5.2 + lignesNom.length * 3.3 + 2.6)

  //  Le filet de séparation, puis la ligne du bas.
  doc.setDrawColor(...TRAIT)
  doc.setLineWidth(0.25)
  doc.line(x + 2.4, bas - 6.6, x + LARGEUR_CARTE - 2.4, bas - 6.6)

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(4.9)
  doc.setTextColor(...ARGILE)
  doc.text(texte(libelleNiveau(noeud.profondeur)).toUpperCase(), x + 2.6, bas - 2.6)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(4.9)
  doc.setTextColor(...DOUCE)
  const nbEnfants = noeud.nbEnfants ?? (noeud.enfants ? noeud.enfants.length : 0)
  const effectif = nbEnfants > 0 ? `${nbEnfants} direct${nbEnfants > 1 ? 's' : ''}` : 'Sans subordonne'
  doc.text(effectif, x + LARGEUR_CARTE - 2.6, bas - 2.6, { align: 'right' })

  return bas
}

/**
 * Dessine une branche et sa descendance. `dessineUniquement` permet de
 * n'écrire qu'une partie de l'arbre sur une page (le reste va sur la
 * suivante), sans jamais perdre un nom.
 */
const dessinerBranche = (doc, noeud, x, y) => {
  const bas = dessinerCarte(doc, noeud, x, y)
  const enfants = noeud.enfants || []
  if (enfants.length === 0) return bas

  const centre = x + LARGEUR_CARTE / 2
  const hautEnfants = bas + ECART_V
  const largeurEnfants = enfants.reduce((somme, enfant) => somme + largeurDe(enfant), 0)
    + ECART_H * (enfants.length - 1)
  let curseur = centre - largeurEnfants / 2
  const centres = enfants.map((enfant) => {
    const largeur = largeurDe(enfant)
    const cx = curseur + largeur / 2
    curseur += largeur + ECART_H
    return cx
  })

  //  Le trait qui descend du chef, la barre horizontale, puis un trait par
  //  enfant. C'est ce dessin qui fait lire une pyramide plutôt qu'une liste.
  doc.setDrawColor(...TRAIT)
  doc.setLineWidth(0.3)
  doc.line(centre, bas, centre, bas + ECART_V / 2)
  doc.line(Math.min(centre, ...centres), bas + ECART_V / 2, Math.max(centre, ...centres), bas + ECART_V / 2)
  centres.forEach((cx) => {
    doc.line(cx, bas + ECART_V / 2, cx, hautEnfants)
  })

  enfants.forEach((enfant, i) => {
    dessinerBranche(doc, enfant, centres[i] - LARGEUR_CARTE / 2, hautEnfants)
  })

  return hautEnfants + Math.max(...enfants.map(hauteurDe))
}

/**
 * Écrit l'organigramme entier dans un document jsPDF.
 *
 * @param {Array} arbreGlobal les racines, telles que la vue les affiche
 * @param {{entreprise?: string, editeLe?: string, filtre?: string}} contexte
 * @returns {import('jspdf').jsPDF} le document, NON téléchargé.
 *   Séparer le rendu du téléchargement : un test inspecte le document sans
 *   écrire de fichier.
 */
export function ecrireOrganigrammePdf(arbreGlobal = [], contexte = {}, { jsPDFCtor = jsPDF } = {}) {
  const racines = Array.isArray(arbreGlobal) ? arbreGlobal : []
  //  Le sens de la feuille suit l'arbre : une pyramide est plus large que
  //  haute, une entreprise d'une seule personne n'a pas besoin d'un paysage.
  const largeurArbre = racines.reduce((somme, r) => somme + largeurDe(r), 0)
    + ECART_H * Math.max(0, racines.length - 1)
  const paysage = largeurArbre > 150

  const doc = new jsPDFCtor({
    unit: 'mm',
    format: 'a4',
    orientation: paysage ? 'landscape' : 'portrait',
  })
  const largeurPage = doc.internal.pageSize.getWidth()
  const hauteurPage = doc.internal.pageSize.getHeight()
  const utile = largeurPage - MARGE * 2

  const entete = () => {
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(15)
    doc.setTextColor(...ENCRE)
    doc.text('Organigramme', MARGE, 15)

    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8)
    doc.setTextColor(...DOUCE)
    const precisions = [
      contexte.entreprise || null,
      contexte.editeLe ? `Edite le ${contexte.editeLe}` : null,
      contexte.filtre || null,
      `${racines.length} sommet${racines.length > 1 ? 's' : ''}`,
    ].filter(Boolean)
    doc.text(precisions.join('     '), MARGE, 20.5)

    doc.setDrawColor(...ENCRE)
    doc.setLineWidth(0.7)
    doc.line(MARGE, 23, largeurPage - MARGE, 23)
  }

  entete()

  if (racines.length === 0) {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(...DOUCE)
    doc.text('Aucun collaborateur a afficher.', MARGE, 38)
    return doc
  }

  //  ⚠️ CHAQUE RACINE COMMENCE SUR SA PROPRE LIGNE, et une racine plus haute
  //  que la page est dessinée quand même : un nom absent du papier serait
  //  pire qu'un nom qui déborde. On ne coupe jamais une branche.
  let y = 32
  const plancher = hauteurPage - MARGE
  for (const racine of racines) {
    const hauteur = hauteurDe(racine)
    if (y + hauteur > plancher && y > 32) {
      doc.addPage()
      entete()
      y = 32
    }
    const largeur = largeurDe(racine)
    const x = Math.max(MARGE, (largeurPage - largeur) / 2)
    dessinerBranche(doc, racine, x, y)
    y += hauteur + ECART_V + 6
  }

  //  Le pied : la page sur le total, et la règle de lecture. Il est posé
  //  APRÈS le dessin, sinon on ne connaît pas le nombre de pages.
  const total = doc.internal.getNumberOfPages()
  for (let page = 1; page <= total; page += 1) {
    doc.setPage(page)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(6.4)
    doc.setTextColor(...DOUCE)
    doc.text(
      `Page ${page} sur ${total}`,
      largeurPage - MARGE,
      hauteurPage - 6,
      { align: 'right' },
    )
  }

  return doc
}

/** Le nom de fichier : daté, pour ne pas empiler des « organigramme (3) ». */
export function nomFichierOrganigramme(entreprise, date = new Date()) {
  const morceau = (valeur) => texte(valeur)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  const jour = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  const socle = morceau(entreprise)
  return `organigramme${socle ? `-${socle}` : ''}-${jour}.pdf`
}
