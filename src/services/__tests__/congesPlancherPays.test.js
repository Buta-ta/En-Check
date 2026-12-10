import { describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {} }))
vi.mock('../../lib/db', () => ({ db: () => ({ from: () => ({}) }) }))
import { confronterCongesAuPlancher } from '../leaveBalanceService'

// ═══════════════════════════════════════════════════════════════════════════
//  ROUND 176 — LE DÉFAUT 1,75 j/mois EST-IL LÉGAL AU BÉNIN ?
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ LA RÉPONSE EST NON, et ce n'est pas une opinion : l'article 158 du Code
//     du travail donne 2 jours ouvrables par mois de service effectif, soit
//     24 jours pour 12 mois. Le produit applique 1,75, soit 21.
//
//     L'écart est de 3 jours par salarié et par an sur le seul taux de base.
//     Aucun test ne le mesurait avant ce round.

describe('le taux d’acquisition des congés, confronté au plancher', () => {
  it('⚠️ 1,75 j/mois est EN DESSOUS du plancher béninois de 2 j', () => {
    const r = confronterCongesAuPlancher('BJ', { leave_days_per_month: 1.75 })
    expect(r.connu).toBe(true)
    expect(r.plancherMensuel).toBe(2)
    expect(r.plancherAnnuel).toBe(24)
    expect(r.appliqueAnnuel).toBe(21)
    expect(r.ecartAnnuel).toBe(-3)
    expect(r.sens).toBe('INFRACTION')
    expect(r.texte).toContain('EN DESSOUS')
  })

  it('sans réglage, l’écran dit que c’est le DÉFAUT DU PRODUIT', () => {
    //  ⚠️ Accuser une entreprise qui n'a rien saisi serait faux. Le texte doit
    //     nommer le défaut, pas la faute.
    const r = confronterCongesAuPlancher('BJ', {})
    expect(r.estLeDefautProduit).toBe(true)
    expect(r.texte).toContain("défaut")
    expect(r.texte).not.toContain('EN DESSOUS')
  })

  it('2 j/mois est exactement le plancher — ni faveur ni infraction', () => {
    const r = confronterCongesAuPlancher('BJ', { leave_days_per_month: 2 })
    expect(r.sens).toBe('PLANCHER')
    expect(r.ecartAnnuel).toBe(0)
  })

  it('2,5 j/mois est FAVORABLE, donc légal — et le texte le dit ainsi', () => {
    //  ⚠️ « Favorable » n'est pas « conforme par tolérance » : c'est le jeu
    //     normal de la hiérarchie, la convention peut dépasser la loi.
    const r = confronterCongesAuPlancher('BJ', { leave_days_per_month: 2.5 })
    expect(r.sens).toBe('FAVORABLE')
    expect(r.ecartAnnuel).toBe(6)
    expect(r.texte).toContain('plus favorable')
  })

  it('l’article cité est celui de la fiche, pas un littéral du code', () => {
    const r = confronterCongesAuPlancher('BJ', { leave_days_per_month: 2 })
    expect(r.article).toContain('158')
  })

  it('un pays non renseigné ne produit AUCUNE comparaison', () => {
    const r = confronterCongesAuPlancher(null, { leave_days_per_month: 2 })
    expect(r.connu).toBe(false)
  })

  it('un pays sans règle de congés ne produit aucune comparaison', () => {
    const r = confronterCongesAuPlancher('ZZ', { leave_days_per_month: 2 })
    expect(r.connu).toBe(false)
  })
})
