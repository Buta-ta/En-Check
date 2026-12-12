/**
 * L'ORGANIGRAMME EN PDF — ce qui atterrit sur la feuille.
 *
 * ⚠️ On ne teste pas jsPDF : on teste ce qu'on lui DONNE. Trois choses
 *    comptent, et aucune ne se voit à l'écran :
 *
 *    1. TOUS LES NOMS SONT ÉCRITS. Le défaut d'origine était justement des
 *       noms coupés : un PDF qui en perd un reproduirait la panne sur papier.
 *    2. L'ARBRE EST COMPLET, indépendamment de l'écran. Un arbre replié dans
 *       la modale doit sortir entier.
 *    3. AUCUN CARACTÈRE QUE LA POLICE NE SAIT PAS DESSINER (WinAnsi).
 */

import { describe, expect, it, vi } from 'vitest'
import { ecrireOrganigrammePdf, nomFichierOrganigramme } from '../organigrammePdf'

const fauxCtor = (recu) => {
  return class {
    constructor(options) { recu.format = options; return creerFauxJsPdfPour(recu, options) }
  }
}
//  Le constructeur doit renvoyer l'instance partagée pour qu'on relise après.
const creerFauxJsPdfPour = (recu, options = {}) => {
  //  ⚠️ LE FAUX DOCUMENT DOIT SUIVRE LE FORMAT DEMANDÉ. La première version
  //  rendait toujours 210x297 : le test « aucune carte hors du papier » lisait
  //  donc une A4 fantôme et signalait un débordement de 17 mm qui n'existait
  //  pas. Un faux qui ignore son argument ne prouve rien sur cet argument.
  const [largeur, hauteur] = Array.isArray(options.format)
    ? options.format
    : options.orientation === 'landscape' ? [297, 210] : [210, 297]
  const doc = {
    internal: {
      pageSize: { getWidth: () => largeur, getHeight: () => hauteur },
      getNumberOfPages: () => recu.pages,
    },
    setFont() {}, setFontSize() {}, setTextColor() {}, setDrawColor() {},
    setFillColor() {}, setLineWidth() {},
    setPage() {},
    addPage() { recu.pages += 1 },
    text(t, x, y) { recu.textes.push({ t: String(t), x, y }) },
    splitTextToSize: (t, largeur) => {
      const max = Math.max(1, Math.floor(largeur / 1.6))
      const out = []
      for (let i = 0; i < t.length; i += max) out.push(t.slice(i, i + max))
      return out.length ? out : ['']
    },
    roundedRect: (x, y, w, h) => recu.rectangles.push({ x, y, w, h }),
    circle: (x, y, r) => recu.cercles.push({ x, y, r }),
    line: (x1, y1, x2, y2) => recu.lignes.push({ x1, y1, x2, y2 }),
    save() {},
  }
  return doc
}

const personne = (id, prenom, nom, extra = {}) => ({
  id,
  first_name: prenom,
  last_name: nom,
  position: 'Poste',
  ...extra,
})

const noeud = (p, enfants = []) => ({
  personne: p,
  profondeur: 0,
  enfants,
  nbEnfants: enfants.length,
})

/**  Le texte complet écrit dans le document, une ligne par appel. */
const texteComplet = (recu) => recu.textes.map((t) => t.t).join('\n')

describe('l’organigramme en PDF', () => {
  it('⚠️ écrit TOUS les noms, à toutes les profondeurs', () => {
    const arbre = [
      noeud(personne('1', 'Hippo', 'BIYOKILA'), [
        noeud(personne('2', 'Emma', 'BAYLE'), [
          noeud(personne('3', 'La vie', 'MOKONO')),
        ]),
        noeud(personne('4', 'Mercia', 'MAYOUMA')),
        noeud(personne('5', 'Reine', 'LOCKO')),
      ]),
    ]
    const recu = { textes: [], pages: 1, rectangles: [], cercles: [], lignes: [], format: null }
    const doc = ecrireOrganigrammePdf(arbre, { entreprise: 'EN-NOUS' }, { jsPDFCtor: fauxCtor(recu) })
    expect(doc).toBeTruthy()

    const texte = texteComplet(recu)
    //  C'est exactement la panne d'origine : des noms qu'on ne voit pas.
    for (const nom of ['Hippo', 'BIYOKILA', 'Emma', 'BAYLE', 'MOKONO', 'MAYOUMA', 'LOCKO']) {
      expect(texte).toContain(nom)
    }
    expect(texte).toContain('EN-NOUS')
  })

  it('dessine une carte par personne — aucune n’est oubliée', () => {
    const arbre = [
      noeud(personne('1', 'A', 'UN'), [
        noeud(personne('2', 'B', 'DEUX')),
        noeud(personne('3', 'C', 'TROIS')),
      ]),
    ]
    const recu = { textes: [], pages: 1, rectangles: [], cercles: [], lignes: [], format: null }
    ecrireOrganigrammePdf(arbre, {}, { jsPDFCtor: fauxCtor(recu) })
    //  Deux rectangles par carte (l'ombre d'encre + la feuille de sable).
    expect(recu.rectangles.length).toBe(3 * 2)
    expect(recu.cercles.length).toBe(3)
  })

  it('⚠️ rend l’arbre ENTIER même si l’écran l’avait replié', () => {
    //  Le PDF ne reçoit que l'arbre : il ne connaît pas `collapsedIds`.
    //  Ce test le fige — une future refonte ne doit pas lui passer la vue.
    const arbre = [noeud(personne('1', 'Chef', 'UN'), [noeud(personne('2', 'Cache', 'DEUX'))])]
    const recu = { textes: [], pages: 1, rectangles: [], cercles: [], lignes: [], format: null }
    ecrireOrganigrammePdf(arbre, {}, { jsPDFCtor: fauxCtor(recu) })
    expect(texteComplet(recu)).toContain('Cache')
  })

  it('numérote les pages « Page n sur N »', () => {
    const arbre = [noeud(personne('1', 'A', 'UN'))]
    const recu = { textes: [], pages: 1, rectangles: [], cercles: [], lignes: [], format: null }
    ecrireOrganigrammePdf(arbre, {}, { jsPDFCtor: fauxCtor(recu) })
    expect(texteComplet(recu)).toMatch(/Page 1 sur 1/)
  })

  it('n’écrit AUCUN caractère que la police ne sait pas dessiner', () => {
    const arbre = [
      noeud(personne('1', 'A', 'UN', { position: 'Chef · équipe — 2' }), [
        noeud(personne('2', 'B', 'DEUX')),
      ]),
    ]
    const recu = { textes: [], pages: 1, rectangles: [], cercles: [], lignes: [], format: null }
    ecrireOrganigrammePdf(arbre, {}, { jsPDFCtor: fauxCtor(recu) })
    //  Helvetica/WinAnsi ne dessine ni le point médian ni le tiret cadratin.
    const texte = texteComplet(recu)
    expect(texte).not.toMatch(/[·—–]/)
  })

  it('un arbre vide ne lève pas : il dit qu’il n’y a personne', () => {
    const recu = { textes: [], pages: 1, rectangles: [], cercles: [], lignes: [], format: null }
    expect(() => ecrireOrganigrammePdf([], {}, { jsPDFCtor: fauxCtor(recu) })).not.toThrow()
    expect(texteComplet(recu)).toMatch(/Aucun collaborateur/i)
  })
})

describe('le titre porté sur la carte', () => {
  it('⚠️ le PDF dit le MÊME titre que l’écran, pas celui de la profondeur', () => {
    //  Deux vérités pour un même document : l'écran affiche le titre choisi,
    //  le papier afficherait « Chef d'équipe ». Personne ne le verrait avant
    //  la réunion où le document circule.
    const arbre = [
      noeud(personne('1', 'Chef', 'UN', { org_title: 'Responsable de site' })),
    ]
    const recu = { textes: [], pages: 1, rectangles: [], cercles: [], lignes: [], format: null }
    ecrireOrganigrammePdf(arbre, {}, { jsPDFCtor: fauxCtor(recu) })
    const texte = texteComplet(recu)
    expect(texte).toContain('RESPONSABLE DE SITE')
    expect(texte).not.toContain("CHEF D'EQUIPE")
  })

  it('sans titre choisi, la profondeur reprend la main', () => {
    const arbre = [noeud({ ...personne('1', 'Chef', 'UN'), org_title: null })]
    const recu = { textes: [], pages: 1, rectangles: [], cercles: [], lignes: [], format: null }
    ecrireOrganigrammePdf(arbre, {}, { jsPDFCtor: fauxCtor(recu) })
    expect(texteComplet(recu)).toContain('DIRECTION')
  })
})

describe('⚠️ la feuille doit contenir l’arbre, sinon elle le coupe', () => {
  /**  Un arbre large : 5 subordonnés côte à côte dépassent l'A4 portrait. */
  const arbreLarge = () => [
    noeud(personne('1', 'Chef', 'UN'), [
      noeud(personne('2', 'A', 'UN')),
      noeud(personne('3', 'B', 'DEUX')),
      noeud(personne('4', 'C', 'TROIS')),
      noeud(personne('5', 'D', 'QUATRE')),
      noeud(personne('6', 'E', 'CINQ')),
    ]),
  ]

  it('élargit la feuille au lieu de rogner les cartes de gauche et de droite', () => {
    const recu = { textes: [], pages: 1, rectangles: [], cercles: [], lignes: [], format: null }
    ecrireOrganigrammePdf(arbreLarge(), {}, { jsPDFCtor: fauxCtor(recu) })

    const [largeur] = recu.format.format
    //  Cinq cartes de 62 mm + quatre écarts de 7 mm + deux marges de 14 mm.
    expect(largeur).toBeGreaterThanOrEqual(5 * 62 + 4 * 7 + 2 * 14)
  })

  it('⚠️ AUCUNE CARTE NE SORT DU PAPIER', () => {
    const recu = { textes: [], pages: 1, rectangles: [], cercles: [], lignes: [], format: null }
    ecrireOrganigrammePdf(arbreLarge(), {}, { jsPDFCtor: fauxCtor(recu) })
    const [largeur, hauteur] = recu.format.format

    for (const rectangle of recu.rectangles) {
      expect(rectangle.x).toBeGreaterThanOrEqual(0)
      expect(rectangle.x + rectangle.w).toBeLessThanOrEqual(largeur + 1)
      expect(rectangle.y).toBeGreaterThanOrEqual(0)
      expect(rectangle.y + rectangle.h).toBeLessThanOrEqual(hauteur + 1)
    }
    //  Et le texte ne part pas hors champ non plus : c'est « BALANDILA »
    //  tronqué sur la capture du 13/12/2026.
    for (const { x } of recu.textes) {
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(largeur)
    }
  })

  it('garde une A4 pour un arbre étroit', () => {
    const recu = { textes: [], pages: 1, rectangles: [], cercles: [], lignes: [], format: null }
    ecrireOrganigrammePdf([noeud(personne('1', 'Seul', 'UN'))], {}, { jsPDFCtor: fauxCtor(recu) })
    expect(recu.format.format).toEqual([210, 297])
  })
})

describe('le nom du fichier', () => {
  it('est daté, accentué sans accent, et lisible', () => {
    const nom = nomFichierOrganigramme('EN-NOUS Bénin', new Date(2026, 11, 13))
    expect(nom).toBe('organigramme-en-nous-benin-2026-12-13.pdf')
  })

  it('supporte l’absence de nom d’entreprise', () => {
    expect(nomFichierOrganigramme('', new Date(2026, 0, 5))).toBe('organigramme-2026-01-05.pdf')
  })
})
