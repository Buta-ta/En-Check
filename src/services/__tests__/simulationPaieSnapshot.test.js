import { describe, expect, it, vi } from 'vitest'
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {}, default: {} }))
import { simulerPaieDepuisSnapshot } from '../../../supabase/preparations/horaires/simulationPaieSnapshot.js'

const ent = 'entreprise', emp = 'personne', rev = { type: 'semaine', id: '8' }
const lecture = date => ({ systeme: 'versionne', horaire: { etat: 'connu', source: 'general', revision: rev, horaire: { jour: new Date(`${date}T00:00:00Z`).getUTCDay() || 7, actif: true, debut: '22:00', fin: '06:00', pause: false, pauseDebut: null, pauseFin: null } }, parametres: { etat: 'connu', source: 'general', bascule: '04:00:00', tolerance_minutes: 0, revision: rev } })
const jours = Array.from({ length: 24 }, (_, i) => { const date = new Date(Date.parse('2026-12-25T00:00:00Z') + i * 86400000).toISOString().slice(0, 10); return { jour: date, lecture: lecture(date) } })
const b = (id, type, time) => ({ id, enterprise_id: ent, employee_id: emp, check_type: type, check_time: time })
const snapshot = { ok: true, usage: 'simulation_hors_paie', du: '2027-01-05', au: '2027-01-06', fuseau: 'UTC', sources_financieres: 'partielles_non_validees',
  seuils_pointage: { etat: 'configuration_actuelle_non_historisee', lignes: Object.entries({ appariement_heures: 16, garde_max_heures: 22, oubli_sortie_heures: 12, seuil_rebond_secondes: 60 }).map(([cle, valeur]) => ({ cle, valeur, enterprise_id: null, maj_le: '2027-01-01T00:00:00Z' })) },
  configuration_pays: { pays: 'BJ', etat: 'couverture_passee_non_certifiee', versions: [{ id: 'v1', version: '1.0', effective_date: '1970-01-01', tax_brackets: [], contributions: [], calculation_rules: {}, currency: 'XOF', source: 'test' }] },
  personnes: [{ employee_id: emp, lecture: { etat: 'disponible', jours } }],
  photographie: { ok: true, usage: 'prototype_interne_non_payable', enterprise_id: ent, debut: '2026-12-27T00:00:00Z', fin_exclusive: '2027-01-16T00:00:00Z',
    badges: [b('a', 'in', '2027-01-05T22:00:00Z'), b('b', 'out', '2027-01-06T05:00:00Z')],
    pauses: [{ id: 'p', enterprise_id: ent, employee_id: emp, jour: '2027-01-06', debut: '2027-01-06T01:00:00Z', fin: '2027-01-06T01:30:00Z', statut: 'reelle', source: 'pointee' }] } }
const args = { snapshot, enterpriseId: ent, employeeIds: [emp], debut: snapshot.du, fin: snapshot.au, referenceNow: '2027-01-06T10:00:00Z' }

describe('adaptateur expérimental du snapshot de paie', () => {
  it('décode les journées complètes et utilise la photographie correspondante, sans aucun bulletin', async () => {
    const r = await simulerPaieDepuisSnapshot(args)
    expect(r.usage).toBe('simulation_hors_paie')
    expect(r.seuils.etat).toBe('configuration_actuelle_non_historisee')
    expect(r.configuration_pays).toEqual({ etat: 'couverture_passee_non_certifiee', pays: 'BJ', versions_lues: 1 })
    expect(r.personnes[0].jours).toEqual([
      { dateStr: '2027-01-05', totalWorkedSeconds: 23400, totalBrutSecondes: 25200, pausesDeduitesSecondes: 1800 },
      { dateStr: '2027-01-06', totalWorkedSeconds: 0, totalBrutSecondes: 0, pausesDeduitesSecondes: 0 },
    ])
    expect(r).not.toHaveProperty('montant')
  })
  it('utilise effectivement le seuil de l’entreprise pour refuser une session trop longue', async () => {
    const s = structuredClone(snapshot)
    s.seuils_pointage.lignes.push({ cle: 'appariement_heures', valeur: 6, enterprise_id: ent, maj_le: '2027-01-01T00:00:00Z' },
      { cle: 'oubli_sortie_heures', valeur: 4, enterprise_id: ent, maj_le: '2027-01-01T00:00:00Z' })
    await expect(simulerPaieDepuisSnapshot({ ...args, snapshot: s })).rejects.toThrow('Session incomplète ou ambiguë')
  })
  it('refuse une personne étrangère, une période tronquée ou une réponse non réservée à la simulation', async () => {
    const faux = structuredClone(snapshot); faux.photographie.pauses[0].employee_id = 'autre'
    await expect(simulerPaieDepuisSnapshot({ ...args, snapshot: faux })).rejects.toThrow('Snapshot de simulation incohérent')
    const tronque = structuredClone(snapshot); tronque.personnes[0].lecture.jours.pop()
    await expect(simulerPaieDepuisSnapshot({ ...args, snapshot: tronque })).rejects.toThrow('Planning incomplet')
    await expect(simulerPaieDepuisSnapshot({ ...args, snapshot: { ...snapshot, usage: 'paie' } })).rejects.toThrow('Snapshot de simulation indisponible')
    await expect(simulerPaieDepuisSnapshot({ ...args, employeeIds: [emp, emp] })).rejects.toThrow('Snapshot de simulation indisponible')
    await expect(simulerPaieDepuisSnapshot({ ...args, seuils: {} })).rejects.toThrow('Seuils externes interdits')
    const seuilManquant = structuredClone(snapshot); seuilManquant.seuils_pointage.lignes.pop()
    await expect(simulerPaieDepuisSnapshot({ ...args, snapshot: seuilManquant })).rejects.toThrow('Seuils incomplets')
    const paysInvalide = structuredClone(snapshot); paysInvalide.configuration_pays.versions[0].effective_date = '2027-02-01'
    await expect(simulerPaieDepuisSnapshot({ ...args, snapshot: paysInvalide })).rejects.toThrow('Configuration pays indisponible')
  })
})
