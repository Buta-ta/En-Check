import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 176 — LES ÉCRANS LISENT-ILS VRAIMENT LA FICHE PAYS ?
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ POURQUOI UN TEST DE SOURCE, ET PAS UN TEST DE COMPOSANT.
//     Le défaut corrigé ici n'est PAS un calcul faux : c'est une ABSENCE.
//     « Planning.jsx ne charge pas le pays » ne se voit pas en rendant le
//     composant — il faudrait simuler une entreprise béninoise et constater
//     qu'aucune règle n'arrive. Ce test vérifie le BRANCHEMENT lui-même :
//     la même méthode que `failleHebdoMorte.test.js` emploie déjà.

const lire = (chemin) => readFileSync(resolve(process.cwd(), chemin), 'utf8')

describe('les écrans qui parlent d’heures lisent la fiche pays', () => {
  it('⚠️ Planning.jsx charge le pays et ses règles HS', () => {
    const src = lire('src/pages/Planning.jsx')
    expect(src).toContain('country_code')
    expect(src).toContain('reglesPays')
    expect(src).toContain('DOMAINE_HS')
  })

  it('⚠️ OvertimeDashboard reçoit un barème, il ne l’invente pas', () => {
    const src = lire('src/components/OvertimeDashboard.jsx')
    //  Le pays vient de l'entreprise sélectionnée, pas d'une constante.
    expect(src).toContain('country_code')
    expect(src).toContain('baremeHebdomadaire')
    /*  ⚠️ LE BARÈME VA MAINTENANT À LA MODALE, PAS AU GUIDE (13/12/2026).
     *
     *     `OvertimeCalculationGuide` était une carte repliée dans la page ; le
     *     responsable a demandé qu'elle devienne une modale ouverte par un
     *     bouton. Le barème suit le contenu : il est passé à
     *     `ModaleCalculHeuresSup`, qui affiche les règles du pays. Le vérifier
     *     sur l'ancien composant ne testerait plus rien.
     *
     *     La règle, elle, n'a pas bougé : un calcul sans affichage ne sert à
     *     rien.
     */
    expect(src).toMatch(/<ModaleCalculHeuresSup[\s\S]{0,200}bareme=\{baremePays\}/)
    // La semaine ne prétend plus calculer la paie sur des salariés mélangés.
    expect(src).toMatch(/<ModaleCalculJour[\s\S]{0,300}pays=/)
  })

  it('⚠️ le guide DIT quand le barème est un défaut du produit', () => {
    const src = lire('src/components/OvertimeExperience.jsx')
    expect(src).toContain('defaut_produit')
    expect(src).toContain('pas un taux légal')
  })

  it('⚠️ Absences.jsx confronte le réglage de congés au plancher', () => {
    const src = lire('src/pages/Absences.jsx')
    expect(src).toContain('confronterCongesAuPlancher')
    expect(src).toContain('country_code')
  })

  it('aucun écran ne code un taux de pays en dur', () => {
    //  ⚠️ « 12 » et « 35 » écrits dans un composant deviendraient faux pour
    //     un autre pays le jour où on en branche un. Les taux viennent de la
    //     fiche, jamais du JSX.
    const dash = lire('src/components/OvertimeDashboard.jsx')
    expect(dash).not.toMatch(/tauxPalier1\s*[:=]\s*12/)
    expect(dash).not.toMatch(/tauxPalier2\s*[:=]\s*35/)
  })
})
