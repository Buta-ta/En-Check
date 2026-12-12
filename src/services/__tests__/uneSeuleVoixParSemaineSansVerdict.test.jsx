// src/services/__tests__/uneSeuleVoixParSemaineSansVerdict.test.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🗣️ UNE SEULE VOIX QUAND UNE SEMAINE N'A PAS DE VERDICT
//
// DÉFAUT D'ORIGINE (constat : carte « Contrôle hebdomadaire », décembre 2026).
//   La carte disait la semaine fautive, avec ses dates :
//       « Semaine du 28 déc. au 3 janv. — 0 h — aucun seuil applicable… »
//   et la ligne juste en dessous répétait la même chose, sans les dates :
//       « Les semaines n'ont pas pu être rattachées à une règle… »
//
//   Deux messages pour un seul fait. L'un nomme la semaine, l'autre non : lus
//   ensemble, ils donnent l'impression de deux problèmes distincts.
//
// LA RÈGLE (déjà écrite dans le composant, jamais tenue)
//   La carte et la ligne ne parlent JAMAIS du même silence. Quand des semaines
//   portent `regle_resolue: false`, c'est la carte qui les nomme — elle a les
//   dates — et la ligne se tait.
//
// ⚠️ La ligne garde TOUS ses autres rôles : aucun seuil choisi, alerte
//    désactivée, calcul absent, semaine en cours. Les tests de ces cas restent
//    dans `controleIndisponibleRendu.test.jsx`, inchangés.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import AlerteHebdoCard from '../../components/AlerteHebdoCard'
import ControleIndisponible from '../../components/ControleIndisponible'
import { pourquoiControleIndisponible } from '../../lib/controleDisponible'

const H = (h) => h * 3600

//  La forme exacte que produit `evaluerSemainesParPalier` quand un lundi n'a
//  pas pu être résolu : aucun seuil, aucun verdict, un motif.
const semaineSansVerdict = (debut, fin, secondes = 0) => ({
  debut,
  fin,
  secondes,
  heures: Math.round((secondes / 3600) * 100) / 100,
  depasse: false,
  depassement_heures: 0,
  depassement_niveau_haut_heures: 0,
  niveau: 'non_evalue',
  partielle: false,
  a_venir: false,
  lundi_regle: debut,
  seuil_applique: null,
  seuil_majeur_applique: null,
  seuil_source: null,
  regle_resolue: false,
  motif: 'aucune règle n’a pu être résolue pour ce lundi',
})

//  Décembre 2026 en EN-NOUS : quatre semaines jugées avec la règle de 60 h,
//  la dernière (28/12 → 03/01) restée sans date. C'est la capture du fondateur.
const decembre2026 = {
  disponible: false,
  motif: '1 semaine(s) sans règle résolue : aucun verdict n\'est prononcé pour elles',
  seuil: 60,
  source: 'employe',
  aujourd_hui: '2026-12-10',
  semaines: [
    { ...semaineSansVerdict('2026-11-30', '2026-12-06', H(0)), regle_resolue: true, seuil_applique: 60, seuil_source: 'employe' },
    semaineSansVerdict('2026-12-28', '2027-01-03', H(0)),
  ],
}

const carte = (plafond) => renderToStaticMarkup(<AlerteHebdoCard plafond={plafond} />)
const ligne = (plafond) => renderToStaticMarkup(<ControleIndisponible plafond={plafond} />)

describe('Une semaine sans verdict : une seule voix', () => {
  it('la carte la nomme, avec ses dates', () => {
    const html = carte(decembre2026)
    expect(html).toContain('Contrôle hebdomadaire')
    expect(html).toContain('28 déc.')
    expect(html).toContain('3 janv.')
    expect(html).toContain('aucun verdict n’est prononcé')
  })

  it('la ligne se TAIT — la carte a déjà parlé', () => {
    expect(ligne(decembre2026)).toBe('')
    expect(pourquoiControleIndisponible(decembre2026)).toBeNull()
  })

  it('le même fait n’est donc jamais dit deux fois à l’écran', () => {
    const html = carte(decembre2026) + ligne(decembre2026)
    const occurrences = html.match(/aucun verdict n’est prononcé/g) || []
    expect(occurrences).toHaveLength(1)
  })

  it('aucun mot rassurant n’est ajouté pour autant', () => {
    const html = carte(decembre2026) + ligne(decembre2026)
    expect(html.toLowerCase()).not.toContain('conforme')
    expect(html).not.toContain('Dépassement hebdomadaire')
  })
})

describe('Les autres silences restent à la ligne', () => {
  it('aucun seuil choisi : la ligne parle, la carte se taît', () => {
    const plafond = {
      disponible: false,
      motif: 'aucun seuil hebdomadaire valide enregistré',
      seuil: null,
      semaines: [],
    }
    expect(carte(plafond)).toBe('')
    expect(ligne(plafond)).toContain('Aucun seuil hebdomadaire choisi')
  })

  it('alerte désactivée : la ligne parle toujours', () => {
    const plafond = {
      disponible: false,
      motif: 'alerte désactivée par une décision enregistrée',
      semaines: [],
    }
    expect(ligne(plafond)).toContain('désactivée')
  })

  it('semaine en cours SANS semaine sans verdict : la ligne parle', () => {
    const plafond = {
      disponible: true,
      seuil: 60,
      source: 'employe',
      aujourd_hui: '2026-12-10',
      semaines: [
        { debut: '2026-12-07', fin: '2026-12-13', heures: 12, depasse: false, partielle: true, joursEchues: 3, a_venir: false, regle_resolue: true },
      ],
    }
    //  Nouveau titre du 13/12/2026 : il nomme l'objet, pas l'outil.
    expect(ligne(plafond)).toContain('Dépassement pas encore vérifié')
    expect(ligne(plafond)).toMatch(/pas encore terminée|partiellement/i)
  })

  it('dépassement prouvé : la carte parle, la ligne se tait', () => {
    const plafond = {
      disponible: true,
      seuil: 60,
      source: 'employe',
      aujourd_hui: '2026-12-10',
      semaines: [
        { debut: '2026-11-30', fin: '2026-12-06', heures: 64, depasse: true, depassement_heures: 4, regle_resolue: true, seuil_applique: 60, seuil_source: 'employe', partielle: false, a_venir: false },
      ],
    }
    expect(carte(plafond)).toContain('Dépassement hebdomadaire')
    expect(ligne(plafond)).toBe('')
  })
})
