// src/services/__tests__/controleIndisponibleSemainesDistinctes.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🗓️ « LA SEMAINE DU 14 … ET DU 21 … ET DU 28 … N’A PAS ENCORE COMMENCÉ »
//
//   Constat du 10/12/2026, fiche de Hippo (décembre 2026). La phrase disait :
//
//     « La semaine du 14 déc. au 20 déc. et du 21 déc. au 27 déc. et du
//       28 déc. au 3 janv. n’a pas encore commencé »
//
//   Deux choses fausses, et une troisième qui gênait la lecture :
//     · toutes ces semaines n’étaient pas « à venir » — celle du 14 avait
//       commencé le 7 ;
//     · trois semaines sous un « La semaine » au singulier ;
//     · et surtout, les deux situations ne disent pas la même chose : une
//       semaine pas commencée n’a rien à montrer ; une semaine commencée a des
//       heures, et son verdict viendra.
//
//   Ce fichier fige la séparation. Aucun mot technique, aucun « conforme ».
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import { pourquoiControleIndisponible } from '../../lib/controleDisponible'

const sem = (debut, fin, extra = {}) => ({
  debut, fin, heures: 0, depasse: false, niveau: 'non_evalue',
  partielle: true, joursEchues: 0, a_venir: true, ...extra,
})

const plafond = (...semaines) => ({
  disponible: true, seuil: 60, source: 'employe',
  aujourd_hui: '2026-12-10', semaines,
})

describe('🗓️ semaines à venir et semaine commencée ne se mélangent pas', () => {
  const etat = pourquoiControleIndisponible(plafond(
    sem('2026-12-07', '2026-12-13', { a_venir: false, joursEchues: 3, heures: 20 }),
    sem('2026-12-14', '2026-12-20'),
    sem('2026-12-21', '2026-12-27'),
  ))

  it('la phrase existe (la ligne doit parler, pas se taire)', () => {
    expect(etat).not.toBeNull()
  })

  it('les semaines pas commencées sont au PLURIEL et nommées', () => {
    expect(etat.raison).toMatch(/^Les semaines du 14 déc\. au 20 déc\. et du 21 déc\. au 27 déc\./)
    expect(etat.raison).toMatch(/n’ont pas encore commencé/)
  })

  it('la semaine COMMENCÉE n’est jamais dite « pas encore commencée »', () => {
    //  Elle est nommée, et son sort est le bon : commencée, pas finie.
    //
    //  ⚠️ LA FORMULATION A CHANGÉ (13/12/2026). « L'autre semaine, du 7 déc. au
    //  13 déc., a commencé mais n'est pas encore finie » obligeait le lecteur à
    //  comprendre un enchaînement (« l'autre ») avant de savoir de quoi on
    //  parlait. Désormais la phrase se suffit : « La semaine du 7 déc. au
    //  13 déc. n'est pas encore terminée. » L'assertion vérifie donc le SENS
    //  (nommée + non terminée + jamais « pas encore commencée ») et non les
    //  mots d'hier.
    expect(etat.raison).toMatch(/du 7 déc\. au 13 déc\./)
    expect(etat.raison).toMatch(/n’est pas encore terminée/)
    expect(etat.raison).not.toMatch(/du 7 déc\. au 13 déc\. n’a pas encore commencé/)
    //  Le défaut : « la semaine du 14 ... et du 7 ... » fondues ensemble.
    expect(etat.raison).not.toMatch(/du 14 déc\. au 20 déc\.,? et du 7 déc\./)
  })

  it('une seule semaine à venir reste au singulier', () => {
    const seule = pourquoiControleIndisponible(plafond(sem('2026-12-14', '2026-12-20')))
    expect(seule.raison).toMatch(/^La semaine du 14 déc\. au 20 déc\. n’a pas encore commencé/)
    expect(seule.raison).not.toMatch(/Les semaines/)
  })

  it('aucune formulation ne prétend à une conformité', () => {
    const texte = etat.raison.toLowerCase()
    expect(texte).not.toContain('conforme')
    expect(texte).not.toContain('légal')
  })
})
