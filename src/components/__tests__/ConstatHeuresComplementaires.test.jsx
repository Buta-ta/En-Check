// @vitest-environment jsdom
/**
 * L'ENCADRÉ DES HEURES COMPLÉMENTAIRES — ce qu'il écrit, et ce qu'il refuse
 * ═══════════════════════════════════════════════════════════════════════════
 * Le module `constatHeuresComplementaires` est prouvé séparément (chiffres et
 * tri). Ici on regarde le RENDU, sur un constat produit par le vrai module —
 * pas un objet fabriqué à la main : un objet à la main prouverait que le
 * composant marche sur des données qui n'existent nulle part.
 *
 * ⚠️ CE QU'ON GARDE PAR-DESSUS TOUT : aucun pourcentage de majoration, aucun
 *    montant. Si quelqu'un ajoute un « taux par défaut » pour faire joli, ces
 *    tests tombent.
 */

import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'

import ConstatHeuresComplementaires from '../ConstatHeuresComplementaires'
import { constatHeuresComplementaires } from '../../lib/constatHeuresComplementaires'

const pays = new Map([['ent-1', 'BJ']])

const salarie = (id, prenom, nom) => ({
  id, first_name: prenom, last_name: nom, enterprise_id: 'ent-1', matricule: `EN-${id}`,
})

const ligne = (employee, dateStr, heures) => ({
  employee, dateStr, totalSecondes: heures * 3600,
})

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  root.unmount()
  host.remove()
})

const N = (t) => String(t ?? '').replace(/[\u00a0\u202f\u2009]/g, ' ')
const texte = () => N(host.textContent || '')

/*  ⚠️ `act` EST OBLIGATOIRE ICI, ET SON ABSENCE MENT.
    React 19 planifie le rendu : sans file à vider, `textContent` vaut '' et
    un test d'absence (« l'encadré ne s'affiche pas ») passe au vert sans
    jamais avoir monté le composant. C'est la panne la plus trompeuse du banc
    — cinq tests ci-dessous tombaient pour cette seule raison, et deux
    passaient pour la mauvaise. */
async function rendre(constat) {
  await act(async () => {
    root.render(<ConstatHeuresComplementaires constat={constat} />)
  })
}

describe('1. Le temps partiel est nommé, chiffré, et non valorisé', () => {
  const constat = constatHeuresComplementaires({
    lignes: [ligne(salarie('e1', 'Dossou', 'AGOSSOU'), '2026-03-16', 30)],
    paysParEntreprise: pays,
    heuresContractuellesParEmploye: new Map([['e1', 20]]),
  })

  beforeEach(async () => rendre(constat))

  it('titre, nom, contrat et heures complémentaires', () => {
    const t = texte()
    expect(t).toContain('Heures complémentaires (temps partiel)')
    expect(t).toContain('Dossou AGOSSOU')
    expect(t).toContain('contrat 20 h/semaine')
    expect(t).toContain('10 h complémentaires')
  })

  it('cite l’arrêté 469 et l’oppose au « supplémentaire »', () => {
    const t = texte()
    expect(t).toContain('arrêté n° 469 du 31/12/2004')
    expect(t).toMatch(/pas des heures supplémentaires/)
  })

  it('renvoie le taux à la convention, et à aucun texte national', () => {
    const t = texte()
    expect(t).toMatch(/convention collective de branche/)
    expect(t).toMatch(/d’aucun texte national/)
    expect(t).toContain('ne calcule aucun montant')
  })

  it('⚠️ aucun pourcentage de majoration, aucun montant', () => {
    const t = texte()
    expect(t).not.toMatch(/\d+\s*%/)
    expect(t).not.toMatch(/\d[\d\s.,]*\s*(FCFA|XOF)/)
  })

  it('le plafond du dixième est expliqué avec le contrat du salarié', () => {
    //  30 h pour 20 h de contrat : 10 h complémentaires, dont 8 hors plafond.
    expect(texte()).toContain('2 h pour 20 h/semaine')
  })
})

describe('2. Le mur légal parle avant le plafond', () => {
  it('une semaine à 40 h pour 30 h de contrat déclenche la phrase du mur', async () => {
    await rendre(constatHeuresComplementaires({
      lignes: [ligne(salarie('e2', 'Ada', 'HOUNKPE'), '2026-03-16', 40)],
      paysParEntreprise: pays,
      heuresContractuellesParEmploye: new Map([['e2', 30]]),
    }))
    const t = texte()
    expect(t).toContain('au mur légal')
    expect(t).toContain('avenant')
  })
})

describe('3. Rien à dire → rien à l’écran', () => {
  it('un temps plein ne fait pas apparaître l’encadré', async () => {
    await rendre(constatHeuresComplementaires({
      lignes: [ligne(salarie('e3', 'Koffi', 'ADJOVI'), '2026-03-16', 38)],
      paysParEntreprise: pays,
      heuresContractuellesParEmploye: new Map([['e3', 40]]),
    }))
    //  ⚠️ Le composant rend `null` : pas de carte vide, pas de « conforme ».
    expect(host.textContent).toBe('')
  })

  it('⚠️ une durée inconnue ne devient jamais un temps plein silencieux', async () => {
    const constat = constatHeuresComplementaires({
      lignes: [ligne(salarie('e4', 'Ines', 'DOSSOU'), '2026-03-16', 30)],
      paysParEntreprise: pays,
    })
    await rendre(constat)
    //  Aucune heure complémentaire calculable → pas d'encadré. L'ignorance est
    //  dite ailleurs (le module la porte), pas déguisée en conformité ici.
    expect(host.textContent).toBe('')
    expect(constat.total.salariesADureeInconnue).toBe(1)
  })

  it('un constat absent ne casse pas le montage', async () => {
    await rendre(undefined)
    expect(host.textContent).toBe('')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 193 — L'ENCADRÉ NE DIT PLUS LE CONTRAIRE DU BULLETIN
// ═══════════════════════════════════════════════════════════════════════════
// ⚠️ CE QUI ÉTAIT ÉCRIT EN DUR, ET QUI ÉTAIT DEVENU FAUX :
//    « le produit les compte et ne les valorise pas », et plus bas « le
//    produit ne calcule aucun montant pour ces heures ». Depuis le round 192,
//    un taux saisi et fondé est payé sur le bulletin. Sur le même écran,
//    l'encadré disait « non valorisées » et la paie versait des francs.
//
// Ces trois cas figent le fait — et le quatrième vérifie qu'on n'a pas
// remplacé un mensonge par un autre.

/** Un vrai constat, produit par le vrai module — pas un objet à la main. */
function rendreAvec(taux, { dateReference = null } = {}) {
  const constat = constatHeuresComplementaires({
    lignes: [ligne(salarie('e1', 'Dossou', 'AGOSSOU'), '2026-03-16', 30)],
    paysParEntreprise: pays,
    heuresContractuellesParEmploye: new Map([['e1', 20]]),
    tauxHeuresComplementaires: taux,
    /*  ⚠️ SANS DATE DE RÉFÉRENCE, L'ÂGE EST « INCONNU » — ET L'ENCADRÉ S'OUVRE.
        C'est le comportement correct du module : une date inconnue n'est pas
        une date récente. Mais le test « un texte récent n'affiche pas de ligne
        d'âge » ne mesurait donc pas ce qu'il annonçait : il concluait sur une
        absence due à une autre cause. On rend la référence injectable pour
        qu'il puisse enfin dire ce qu'il veut dire. */
    dateReference,
  })
  //  eslint-disable-next-line no-unused-expressions
  return (async () => { await rendre(constat); return texte() })()
}

const TAUX_FONDE = {
  taux: 10,
  nature: 'convention',
  source_reference: 'Convention collective du 17 mai 2005',
  source_preuve: 'LU',
  article_cite: 'art. 66',
  motif: null,
  date_effet: '2026-01-01',
  source_lu_le: '2026-09-01',
}

describe('ROUND 193 — le taux dans l’encadré', () => {
  it('🔴 aucun taux : « comptées et non valorisées » — le cas d’origine reste', async () => {
    const t = await rendreAvec(null)
    expect(t).toContain('non valorisées')
    expect(t).toContain('aucun montant')
  })

  it('🔴 taux fondé : « comptées et payées », avec son taux et son article', async () => {
    const t = await rendreAvec(TAUX_FONDE)
    expect(t).toContain('payées')
    expect(t).toContain('10')
    expect(t).toContain('art. 66')
    expect(t).not.toContain('non valorisées')
  })

  it('⚠️ un taux enregistré mais non fondé se DISTINGUE de « rien n’est fixé »', async () => {
    const t = await rendreAvec({ ...TAUX_FONDE, source_preuve: 'NON_LU' })
    expect(t).toContain('Un taux est enregistré, mais il n’est pas payé')
    expect(t).toContain('n’a pas été lue')
  })

  it('⚠️ un texte ancien est signalé, et le taux reste annoncé comme payé', async () => {
    const t = await rendreAvec(
      { ...TAUX_FONDE, source_lu_le: '2020-01-01' },
      { dateReference: '2026-03-31' },
    )
    expect(t).toContain('Âge de la preuve')
    expect(t).toContain('payées')
  })

  it('un texte récent n’affiche PAS de ligne d’âge inutile', async () => {
    const aujourdhui = new Date().toISOString().slice(0, 10)
    const t = await rendreAvec(
      { ...TAUX_FONDE, source_lu_le: aujourdhui },
      { dateReference: aujourdhui },
    )
    expect(t).not.toContain('Âge de la preuve')
  })
})
