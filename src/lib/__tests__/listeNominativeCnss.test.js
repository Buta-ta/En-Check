import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { anomaliesListeNominativeCnss, classeurListeNominativeCnss } from '../listeNominativeCnss'
const ligne = { id: 's', numeroCnss: '001234', nom: 'TEST', prenoms: 'Awa', embauche: '2020-01-01', depart: null, quantite: 20, brut: 100000, rappel: 0, periodeRappel: '', retraite: 0, licenciement: 0, autres: 5000 }
const photo = () => ({ schemaVersion: 1, nature: 'liste_cnss_benin', enterpriseId: 'e', numeroEmployeur: '0001', periode: { annee: 2026, mois: 11, debut: '2026-11-01', fin: '2026-11-30' }, groupes: { mois: [{ ...ligne }], heure: [] }, bulletins: [{ id: 'p', employeeId: 's', version: 1, periodStart: '2026-11-01', periodEnd: '2026-11-30', sentAt: '2026-12-01T00:00:00Z' }] })
describe('liste nominative selon le descriptif CNSS', () => {
  it('génère un classeur avec en-tête, 13 colonnes, total, dates et numéro numérique', () => {
    const wb = classeurListeNominativeCnss(photo(), 'mois')
    expect(wb.SheetNames).toEqual(['Feuil2'])
    const data = XLSX.utils.sheet_to_json(wb.Sheets.Feuil2, { header: 1, raw: true })
    expect(data[0]).toEqual(['0001', 11, 2026, 1, 105000])
    expect(data[1]).toHaveLength(13)
    expect(data[1][1]).toBe(1234)
    expect(wb.Sheets.Feuil2.B2.z).toBe('000000')
    expect(data[1][6]).toBe(20)
    const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx', cellDates: true })
    const relu = XLSX.read(bytes, { type: 'array', cellDates: true, cellNF: true })
    expect(relu.Sheets.Feuil2.E2.v).toBeInstanceOf(Date)
    expect(relu.Sheets.Feuil2.B2.v).toBe(1234)
    expect(relu.Sheets.Feuil2.B2.z).toBe('000000')
  })
  it('refuse les jours hors format et les numéros non numériques ou non représentables en Excel', () => {
    for (const q of [0, 31, null]) { const p = photo(); p.groupes.mois[0].quantite = q; expect(anomaliesListeNominativeCnss(p, 'mois').join()).toMatch(/jours/); expect(() => classeurListeNominativeCnss(p, 'mois')).toThrow() }
    for (const id of ['', '001-A', '1234567890123456']) { const p = photo(); p.groupes.mois[0].numeroCnss = id; expect(anomaliesListeNominativeCnss(p, 'mois').join()).toMatch(/numéro/); expect(() => classeurListeNominativeCnss(p, 'mois')).toThrow() }
  })
  it('n’invente pas de totaux ni de périodes si les références sont incohérentes', () => {
    const p = photo(); p.bulletins[0].periodStart = '2026-10-01'
    expect(() => classeurListeNominativeCnss(p, 'mois')).toThrow()
  })
  it('produit la variante horaire sans imposer la règle des jours', () => {
    const p = photo(); p.groupes.heure = [{ ...p.groupes.mois[0], quantite: 160 }]; p.groupes.mois = []
    const result = classeurListeNominativeCnss(p, 'heure')
    expect(result.Sheets.Feuil2.G2.v).toBe(160)
  })
})
