import { describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import { simulerHeuresSupHebdoVersionnees } from '../../../supabase/preparations/horaires/heuresSupHebdoVersionnees'

const lundi = '2027-01-04'
const date = i => new Date(Date.parse(`${lundi}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10)
const revision = () => ({ systeme: 'versionne', horaire: { type: 'semaine', id: '10000000000000000001' }, parametres: { type: 'modele', id: '2' } })
function donnees(heures = [12, 7, 7, 7, 7, 0, 0]) {
  const plansParJour = Object.fromEntries(heures.map((_, i) => [date(i), i < 5
    ? { start_time: '08:00', end_time: '16:00', work_days: [i + 1], has_break: false, break_start: null, break_end: null }
    : { start_time: null, end_time: null, work_days: [], has_break: false, break_start: null, break_end: null }]))
  const revisionsParJour = Object.fromEntries(heures.map((_, i) => [date(i), revision()]))
  return {
    contexte: { etat: 'complet', plansParJour, revisionsParJour },
    revisionsApres: structuredClone(revisionsParJour),
    jours: heures.map((h, i) => ({ dateStr: date(i), totalWorkedSeconds: h * 3600 })),
    feries: new Set(),
    bareme: { source: 'pays', seuilHebdo: 40, palier1Jusqua: 48, tauxPalier1: 12, tauxPalier2: 35 },
  }
}

describe('simulation hebdomadaire versionnée, non payable', () => {
  it('calcule la semaine entière sans rajouter le journalier', () => {
    const r = simulerHeuresSupHebdoVersionnees(donnees())
    expect(r).toMatchObject({ etat: 'calcule_experimental', usage: 'simulation_hors_paie', revisions: 'concordantes_non_atomiques', heuresSupp: 0, tranches: [] })
    expect(r).not.toHaveProperty('payable')
  })
  it('découpe 50 heures en deux paliers explicites, sans montant', () => {
    const r = simulerHeuresSupHebdoVersionnees(donnees([10, 10, 10, 10, 10, 0, 0]))
    expect(r.heuresSupp).toBe(10)
    expect(r.tranches).toEqual([
      { code: 'overtime_legal_palier1', heures: 8, taux: 12 },
      { code: 'overtime_legal_palier2', heures: 2, taux: 35 },
    ])
  })
  it('conserve une semaine entière qui traverse deux mois', () => {
    const a = donnees([10, 10, 10, 10, 10, 0, 0])
    const dates = a.jours.map((_, i) => new Date(Date.parse('2027-04-05T00:00:00Z') - (7 - i) * 86400000).toISOString().slice(0, 10))
    const plans = {}, avant = {}, apres = {}
    a.jours.forEach((jour, i) => {
      const ancienne = jour.dateStr, nouvelle = dates[i]
      plans[nouvelle] = a.contexte.plansParJour[ancienne]
      avant[nouvelle] = a.contexte.revisionsParJour[ancienne]
      apres[nouvelle] = a.revisionsApres[ancienne]
      jour.dateStr = nouvelle
    })
    a.contexte.plansParJour = plans; a.contexte.revisionsParJour = avant; a.revisionsApres = apres
    // La semaine débute le 29 mars et se termine en avril ; ne pas la tronquer.
    expect(simulerHeuresSupHebdoVersionnees(a)).toMatchObject({ heuresSupp: 10, parSemaine: [{ lundi: '2027-03-29', palier1: 8, palier2: 2 }] })
  })
  it('refuse une révision absente, modifiée ou ancienne', () => {
    for (const changer of [
      a => { delete a.revisionsApres[date(2)] },
      a => { a.revisionsApres[date(2)].horaire.id = '10000000000000000002' },
      a => { a.revisionsApres[date(2)].parametres.id = 2 },
      a => { a.contexte.revisionsParJour[date(2)].systeme = 'ancien' },
    ]) { const a = donnees(); changer(a); expect(() => simulerHeuresSupHebdoVersionnees(a)).toThrow(/Révisions/) }
  })
  it('refuse les barèmes incomplets et les semaines tronquées', () => {
    for (const changer of [
      a => { a.bareme.tauxPalier1 = null },
      a => { a.bareme.source = 'defaut_produit' },
      a => { a.bareme.palier1Jusqua = 40 },
      a => { a.jours.pop() },
    ]) { const a = donnees(); changer(a); expect(() => simulerHeuresSupHebdoVersionnees(a)).toThrow() }
  })
  it('isole les fériés et dimanches sans les présenter comme déjà payés', () => {
    const a = donnees([10, 10, 10, 10, 10, 0, 3]); a.feries.add(date(2)); a.feries.add(date(6))
    const r = simulerHeuresSupHebdoVersionnees(a)
    // 40 h ordinaires, puis 10 h de férié et 3 h de dimanche férié.
    expect(r).toMatchObject({ heuresSupp: 0, secondesHorsDecompteOrdinaire: 13 * 3600, usage: 'simulation_hors_paie' })
    expect(r.joursSpeciaux).toEqual([
      { dateStr: date(2), totalSeconds: 10 * 3600, estDimanche: false, estFerie: true },
      { dateStr: date(6), totalSeconds: 3 * 3600, estDimanche: true, estFerie: true },
    ])
    expect(r).not.toHaveProperty('heuresDejaPayees')
  })
  it('ne soustrait pas le dimanche du dépassement des jours ordinaires', () => {
    const a = donnees([9, 9, 9, 9, 9, 0, 4])
    const r = simulerHeuresSupHebdoVersionnees(a)
    expect(r).toMatchObject({ heuresSupp: 5, secondesHorsDecompteOrdinaire: 4 * 3600 })
    expect(r.tranches).toEqual([{ code: 'overtime_legal_palier1', heures: 5, taux: 12 }])
  })
  it('accepte un horaire de nuit avec pause, sans prétendre calculer la majoration de nuit', () => {
    const a = donnees([10, 10, 10, 10, 10, 0, 0])
    Object.assign(a.contexte.plansParJour[date(0)], { start_time: '22:00', end_time: '06:00', has_break: true, break_start: '23:30', break_end: '00:30' })
    const r = simulerHeuresSupHebdoVersionnees(a)
    expect(r).toMatchObject({ heuresSupp: 10, usage: 'simulation_hors_paie', secondesHorsDecompteOrdinaire: 0 })
    expect(r.avertissement).toContain('de nuit ne sont pas calculées')
    expect(r.classification).toBe('jour_metier_non_decoupe_aux_frontieres_civiles')
  })
})
