// src/services/__tests__/plafondBranche.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 185 — LE PLAFOND EST-IL VRAIMENT BRANCHÉ SUR LE CALCUL ?
// ═══════════════════════════════════════════════════════════════════════════
//
// Le module `plafondJournalierPays` peut être parfait et n'être appelé nulle
// part — c'est exactement ce qui est arrivé au réglage `appariement_heures`
// pendant deux mois. Ces tests vérifient donc DEUX choses :
//
//   1. le calcul réel rend le constat de dépassement (comportement) ;
//   2. les écrans et le calcul TRANSMETTENT le pays (branchement).
//
// Sans le second, le premier passerait dans le vide.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import FeatureService from '../featureService'

const lire = (chemin) => readFileSync(resolve(process.cwd(), chemin), 'utf8')

/** Le réglage réel d'En-Nous, lu en base le 11/12/2026. */
const REGLAGES_EN_NOUS = {
  daily_threshold: 8,
  daily_threshold_major: 10,
  overtime_major_after_hours: 2,
  rate_normal: 12,
  rate_major: 35,
  rate_sunday: 60,
  rate_holiday: 60,
  include_weekends: true,
}

/** La journée réelle d'Hippo BIYOKILA, 10/12/2026. */
const JOURNEE_HIPPO = 16 * 3600 + 52 * 60 + 46

const calculer = (extra = {}) => FeatureService.calculateOvertimeForEmployeeDay({
  totalWorkedSeconds: JOURNEE_HIPPO,
  employeeSchedule: null,
  enterpriseId: 'ent-en-nous',
  dateStr: '2026-12-10',
  allSchedules: [],
  overtimeSettings: REGLAGES_EN_NOUS,
  holiday: null,
  ...extra,
})

describe('Le calcul rend le constat de dépassement', () => {
  it('signale les 4 h 53 au-delà du plafond béninois', () => {
    const r = calculer({ countryCode: 'BJ' })
    expect(r.depassementPlafond).not.toBeNull()
    expect(r.depassementPlafond.plafondHeures).toBe(12)
    expect(r.depassementPlafond.article).toBe('art. 146')
    expect(r.depassementPlafond.texte).toContain('hors cadre légal')
  })

  it('ne signale rien quand le pays n’est pas transmis', () => {
    //  ⚠️ C'est le comportement d'AVANT ce round, et il est conservé pour les
    //     pays dont la fiche est muette : on ne signale pas ce qu'on ne sait
    //     pas mesurer. Mais l'absence de pays ne doit plus être le cas d'une
    //     entreprise béninoise — c'est ce que vérifient les tests de
    //     branchement plus bas.
    expect(calculer({ countryCode: null }).depassementPlafond).toBeNull()
  })

  it('applique le plafond plus bas choisi par l’entreprise', () => {
    const r = calculer({ countryCode: 'BJ', plafondJourEntreprise: 10 })
    expect(r.plafondJournalier.valeur).toBe(10)
    expect(r.plafondJournalier.source).toBe('entreprise')
    //  16 h 52 − 10 h = 6 h 52 de dépassement
    expect(r.depassementPlafond.depassementHeures).toBeGreaterThan(6.8)
  })

  it('refuse de relever le plafond au-delà du légal', () => {
    //  ⚠️ Le cas qui protège : un champ de formulaire ne doit pas pouvoir
    //     autoriser une infraction.
    const r = calculer({ countryCode: 'BJ', plafondJourEntreprise: 14 })
    expect(r.plafondJournalier.valeur).toBe(12)
    expect(r.plafondJournalier.refus).toBeDefined()
  })

  it('ne réduit pas les heures calculées : le constat n’ampute rien', () => {
    //  ⚠️ On AJOUTE un constat, on ne retire pas d'heures. Le temps pointé
    //     reste un fait ; le plafond est une limite à traiter par l'employeur.
    const avec = calculer({ countryCode: 'BJ' })
    const sans = calculer({ countryCode: null })
    expect(avec.totalOvertimeSeconds).toBe(sans.totalOvertimeSeconds)
    expect(avec.contractualSeconds).toBe(sans.contractualSeconds)
  })

  it('signale aussi sur une journée ouverte un dimanche ou un férié', () => {
    //  ⚠️ Trois branches de `calculateOvertimeForEmployeeDay` sortent tôt
    //     (férié, jour non travaillé du planning). Le constat doit survivre
    //     à chacune, sinon il disparaîtrait précisément sur les journées
    //     les plus longues.
    const ferie = calculer({
      countryCode: 'BJ',
      holiday: { name: 'Fête', is_worked: false, overtime_rate: 60 },
    })
    expect(ferie.depassementPlafond).not.toBeNull()
    expect(ferie.thresholdSource).toBe('holiday')
  })

  it('renvoie toujours un objet avec appliedSchedule sur les branches usuelles', () => {
    const grilleEmploye = {
      is_active: true,
      use_custom_hours: true,
      custom_start_time: '09:00',
      custom_end_time: '17:00',
      custom_work_days: [1, 2, 3, 4, 5],
    }
    const grilleEntreprise = {
      id: 'grille-ent',
      enterprise_id: 'ent-en-nous',
      is_active: true,
      is_default: true,
      work_days: [1, 2, 3, 4, 5],
      start_time: '09:00',
      end_time: '17:00',
      has_break: false,
    }
    const resultats = [
      calculer(),
      calculer({ holiday: { name: 'Fête', is_worked: false, overtime_rate: 60 } }),
      calculer({ employeeSchedule: grilleEmploye }),
      calculer({ allSchedules: [grilleEntreprise] }),
      calculer({ countryCode: 'BJ', seuilVersionne: { secondes: 8 * 3600, jourTravaille: true } }),
    ]
    for (const resultat of resultats) {
      expect(resultat).toBeTypeOf('object')
      expect(resultat).toHaveProperty('appliedSchedule')
    }
    expect(resultats[0].appliedSchedule).toBeNull()
    expect(resultats[1].appliedSchedule).toBeNull()
    expect(resultats[2].appliedSchedule).toBe(grilleEmploye)
    expect(resultats[3].appliedSchedule).toBe(grilleEntreprise)
    expect(resultats[4].appliedSchedule).toBeNull()
  })

  it('garde le motif de résolution du round 184 intact', () => {
    //  Non-régression : le chantier précédent ne doit pas être emporté.
    const r = calculer({ countryCode: 'BJ' })
    expect(r.contractualSeconds).toBe(8 * 3600)
  })
})

describe('Les écrans transmettent le pays — sinon le constat n’existe pas', () => {
  it('la page Heures supplémentaires passe countryCode au calcul', () => {
    const src = lire('src/pages/HeuresSupplementaires.jsx')
    expect(src).toContain('resoudrePlafondJournalier')
    expect(src).toContain('countryCode: paysParEntreprise.get')
    expect(src).toContain('plafondJourEntreprise:')
  })

  it('le tableau de bord affiche le dépassement', () => {
    //  Le constat a quitté l'article par jour : il est désormais porté par la
    //  ligne compacte (LigneJour) et par la bande de semaine. On vérifie donc
    //  les trois maillons : le tableau de bord transmet le champ, la ligne
    //  l'affiche en clair, et la modale de calcul le nomme.
    const tableau = lire('src/components/OvertimeDashboard.jsx')
    //  Le tableau de bord ne lit plus lui-même le champ : il monte la ligne
    //  qui le porte, et lui transmet de quoi ouvrir la modale de droit.
    expect(tableau).toContain('LigneJourHeuresSup')
    expect(tableau).toContain('onDroit')
    expect(tableau).toContain('ModaleCalculJour')

    //  ⚠️ C7 : le mot reste lisible sans cliquer. Une pastille seule ne dirait
    //  pas qu'une journée est hors cadre légal.
    const ligne = lire('src/components/LigneJourHeuresSup.jsx')
    expect(ligne).toContain('depassementPlafond')
    expect(ligne).toContain('Plafond dépassé')

    const modale = lire('src/components/ModaleCalculJour.jsx')
    expect(modale).toContain('depassementPlafond')
  })

  it('le panneau de réglages permet de baisser le plafond, pas de le relever', () => {
    const src = lire('src/pages/HeuresSupplementaires.jsx')
    expect(src).toContain('plafond_journalier_heures')
    //  Le champ est borné par le plafond du pays côté interface…
    expect(src).toContain('max={plafondPays.valeur}')
    //  …et la règle est appliquée côté service, pas seulement côté écran.
    expect(lire('src/services/plafondJournalierPays.js')).toContain('refus')
  })

  it('le plafond d’entreprise est persisté sur décision explicite', () => {
    const src = lire('src/services/featureService.js')
    expect(src).toContain('plafond_journalier_heures')
  })

  it('la migration existe et documente la différence avec daily_threshold', () => {
    const sql = lire('supabase/migrations/20261213090000_plafond_journalier_entreprise.sql')
    expect(sql).toContain('plafond_journalier_heures')
    expect(sql).toContain('daily_threshold')
    //  ⚠️ Le commentaire est la seule chose qui empêchera le prochain round
    //     de reconfondre les deux colonnes.
    expect(sql).toContain('seuil de déclenchement')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  ⚖️ LE PLANCHER DES MAJORATIONS — LE MÊME MODULE QUE L'ÉCRAN
// ═══════════════════════════════════════════════════════════════════════════
//  Défaut signalé le 13/12/2026 en tant qu'EN-NOUS (Bénin) : « ça m'autorise de
//  descendre au-dessous des taux acceptés par la loi béninoise ». Le service
//  refusait bien — ce fichier le prouve — mais l'écran ne portait pas la borne.
//  Les deux lisent maintenant le MÊME module, et les chiffres ne sont écrits
//  ni dans l'écran ni ici : ils viennent de la fiche pays.
describe('le plancher des majorations, lu par l’écran et par le service', () => {
  it('refuse 10 % là où l’article 147 pose 12 %', async () => {
    const { verifierConformiteMajorations } = await import('../../lib/conformiteMajorations')
    const r = verifierConformiteMajorations({
      pays: 'BJ',
      reglages: { rate_normal: 10, rate_major: 35, rate_sunday: 50, rate_holiday: 50 },
    })
    expect(r.disponible).toBe(true)
    expect(r.conforme).toBe(false)
    expect(r.manquements.map((m) => [m.cle, m.saisi, m.plancher])).toEqual([
      ['rate_normal', 10, 12],
    ])
  })

  it('accepte exactement le plancher — 12 / 35 / 50 / 50', async () => {
    const { verifierConformiteMajorations } = await import('../../lib/conformiteMajorations')
    const r = verifierConformiteMajorations({
      pays: 'BJ',
      reglages: { rate_normal: 12, rate_major: 35, rate_sunday: 50, rate_holiday: 50 },
    })
    expect(r.conforme).toBe(true)
    expect(r.manquements).toEqual([])
  })

  it('l’écran ne réécrit aucun des quatre planchers en dur', () => {
    /*  ⚠️ Un chiffre recopié dans la page survivrait à la correction de la
        fiche. On vérifie donc que la borne vient du module, pas d'une
        constante : `min={plancherDuChamp(...)}`, jamais `min="12"`. */
    const src = lire('src/pages/HeuresSupplementaires.jsx')
    expect(src).toContain("min={plancherDuChamp('rate_normal')")
    expect(src).toContain('verifierConformiteMajorations')
    /*  ⚠️ ON LIT LE CODE, PAS LA PROSE. Le commentaire qui raconte le défaut
        cite `min="12"` — c'est le défaut lui-même, et il doit pouvoir être
        raconté. Le garde-fou porte donc sur le JSX : on retire les
        commentaires avant de chercher un chiffre écrit en dur. */
    const sansCommentaires = src
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '')
    expect(sansCommentaires).not.toMatch(/min="12"/)
  })
})
