import { describe, expect, it } from 'vitest'
import { evaluerCorrectionReference as evaluer } from './politique.reference'
const base = { date: '2026-03-10', aujourdhui: '2026-03-10', role: 'manager', accesPlanning: true, perimetre: true, delai: 7, cloture: 'ouverte' }
const result = (p = {}) => evaluer({ ...base, ...p })
describe('Spécification isolée des corrections Planning — ne sécurise pas la production', () => {
  it('autorise aujourd’hui et le futur pour un manager dans son périmètre', () => {
    expect(result().autorise).toBe(true)
    expect(result({ date: '2026-03-11' }).autorise).toBe(true)
  })
  it('applique la limite 7 jours inclus et exige un motif pour le passé', () => {
    expect(result({ date: '2026-03-03', motif: 'Correction terrain' }).autorise).toBe(true)
    expect(result({ date: '2026-03-02', motif: 'Correction terrain' }).code).toBe('HORS_LIMITE')
    expect(result({ date: '2026-03-09', motif: '  ' }).code).toBe('MOTIF_REQUIS')
  })
  it('applique la limite de 30 jours calendaires, y compris février', () => {
    expect(result({ date: '2026-02-08', delai: 30, motif: 'Correction' }).autorise).toBe(true)
    expect(result({ date: '2026-02-07', delai: 30, motif: 'Correction' }).code).toBe('HORS_LIMITE')
  })
  it('utilise 7 jours uniquement après constat fiable de l’absence de configuration', () => {
    expect(result({ delai: null, configurationAbsenteConfirmee: true }).autorise).toBe(true)
    expect(result({ delai: null }).code).toBe('CONFIGURATION_INCONNUE')
    expect(result({ delai: 15 }).code).toBe('CONFIGURATION_INCONNUE')
  })
  it('interdit au manager la correction pour un bulletin protégé, même aujourd’hui', () => {
    expect(result({ cloture: 'protegee', motif: 'Correction' }).code).toBe('ADMIN_REQUIS')
  })
  it('exige administrateur, motif et confirmation explicite pour un bulletin protégé', () => {
    const p = { role: 'admin', cloture: 'protegee' }
    expect(result(p).code).toBe('MOTIF_REQUIS')
    expect(result({ ...p, motif: 'Correction' }).code).toBe('CONFIRMATION_REQUISE')
    expect(result({ ...p, motif: 'Correction', confirmation: true })).toEqual({ autorise: true, code: 'AUTORISE', auditObligatoire: true, avertirBulletin: true })
  })
  it('refuse toute clôture inconnue et tout rôle/périmètre non prouvé', () => {
    expect(result({ cloture: 'inconnue' }).code).toBe('CLOTURE_INCONNUE')
    expect(result({ cloture: null }).code).toBe('CLOTURE_INCONNUE')
    expect(result({ role: 'inconnu' }).code).toBe('ACCES_REFUSE')
    expect(result({ accesPlanning: undefined }).code).toBe('ACCES_REFUSE')
    expect(result({ perimetre: false }).code).toBe('ACCES_REFUSE')
  })
  it('refuse des dates illisibles, même si un jour est normalisé par JavaScript', () => {
    expect(result({ date: '2026-02-30' }).code).toBe('DATE_INCONNUE')
    expect(result({ aujourdhui: null }).code).toBe('DATE_INCONNUE')
  })
  it('ne permet pas à un administrateur de dépasser la limite choisie', () => {
    expect(result({ role: 'admin', date: '2026-03-02', motif: 'Correction', confirmation: true, cloture: 'protegee' }).code).toBe('HORS_LIMITE')
  })
})
