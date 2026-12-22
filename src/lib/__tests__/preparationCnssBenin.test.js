import { describe, it, expect } from 'vitest'
import * as XLSX from 'xlsx'
import { preparerListesCnss, classeurCnss, figerPhotographieCnss, classeurDepuisPhotographieCnss } from '../preparationCnssBenin'

const personne = (id, type) => ({ id, type, numeroCnss: `001234-${id}`, nom: 'TEST', prenoms: id, embauche: '2026-01-01', jours: 10, heures: 70, heuresFiables: true, totalPaie: 50000, ventilation: { brut: 45000, rappel: 5000, periodeRappel: 'du 01/01/2026 au 31/01/2026', retraite: 0, licenciement: 0, autres: 0 } })
const preparer = salaries => preparerListesCnss({ numeroEmployeur: '000123', annee: 2026, mois: 11, salaries })

describe('préparation isolée des listes CNSS Bénin', () => {
  it('sépare le mensuel, horaire et journalier sans perdre le journalier', () => {
    const p = preparer([personne('a', 'monthly'), personne('b', 'hourly'), personne('c', 'daily')])
    expect(p.complet).toBe(true)
    expect(p.groupes.mois).toHaveLength(1)
    expect(p.groupes.heure.map(x => x.quantite)).toEqual([70, 70])
  })
  it('retient zéro ou 31 jours uniquement après confirmation explicite', () => {
    const s = personne('a', 'monthly')
    for (const jours of [0, 31]) {
      expect(preparer([{ ...s, jours }]).complet).toBe(false)
      const confirme = preparer([{ ...s, jours, joursFiables: true }])
      expect(confirme.complet).toBe(true)
      expect(confirme.groupes.mois[0].quantite).toBe(jours)
    }
  })
  it('refuse les heures absentes même si une valeur zéro a été conservée', () => {
    const p = preparer([{ ...personne('moussa', 'daily'), heures: 0, heuresFiables: false }])
    expect(p.complet).toBe(false)
    expect(p.anomalies.join()).toContain('heures réellement')
    expect(() => classeurCnss(p, 'heure')).toThrow()
  })
  it('refuse une ventilation inconnue, incohérente ou un rappel sans période', () => {
    expect(preparer([{ ...personne('a', 'monthly'), ventilation: null }]).complet).toBe(false)
    expect(preparer([{ ...personne('a', 'monthly'), totalPaie: 100000 }]).complet).toBe(false)
    const s = personne('a', 'monthly'); s.ventilation.periodeRappel = ''
    expect(preparer([s]).complet).toBe(false)
  })
  it('refuse les doublons et le type inconnu sans produire de fichier partiel', () => {
    const p = preparer([personne('a', 'monthly'), personne('a', 'monthly'), personne('b', null)])
    expect(p.anomalies.join()).toMatch(/double/)
    expect(p.anomalies.join()).toMatch(/inconnu/)
    expect(() => classeurCnss(p, 'mois')).toThrow()
  })
  it('signale les identités CNSS dupliquées et les dates hors période', () => {
    const a = personne('a', 'monthly'), b = personne('b', 'monthly')
    b.numeroCnss = a.numeroCnss
    expect(preparer([a, b]).anomalies.join()).toMatch(/plusieurs salariés/)
    expect(preparer([{ ...a, embauche: '2026-12-01' }]).anomalies.join()).toMatch(/hors de la période/)
    expect(preparer([{ ...a, depart: '2026-10-31' }]).anomalies.join()).toMatch(/hors de la période/)
  })
  it('génère la première ligne et 13 colonnes sans ligne de titres', () => {
    const p = preparer([personne('a', 'monthly')])
    const wb = classeurCnss(p, 'mois')
    const data = XLSX.utils.sheet_to_json(wb.Sheets.Feuil2, { header: 1, raw: true })
    expect(data[0]).toEqual(['000123', 11, 2026, 1, 50000])
    expect(data[1]).toHaveLength(13)
    expect(data[1][1]).toBe('001234-a')
    expect(data[1][6]).toBe(10)
    const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx', cellDates: true })
    const relu = XLSX.read(bytes, { type: 'array', cellDates: true })
    expect(relu.Sheets.Feuil2.E2.v).toBeInstanceOf(Date)
  })
})


describe('photographie CNSS : données de paie fictives', () => {
  const source = () => ({ ...personne('a', 'daily'), bulletin: { id: 'p1', employeeId: 'a', enterpriseId: 'e1', version: 1, periodStart: '2026-11-01', periodEnd: '2026-11-30', estVivant: true, isDeleted: false, sentAt: '2026-12-01T12:00:00Z', compte_bancaire: 'secret' } })
  const figer = salaries => figerPhotographieCnss({ enterpriseId: 'e1', numeroEmployeur: '001', annee: 2026, mois: 11, salaries })
  it('conserve les lignes et les références sans recopier les données bancaires', () => {
    const salarie = source()
    salarie.ventilation.donneePrivee = 'secret'
    const photo = figer([salarie])
    salarie.ventilation.brut = 0
    salarie.bulletin.id = 'autre'
    expect(photo.groupes.heure[0].brut).toBe(45000)
    expect(photo.bulletins[0].id).toBe('p1')
    expect(JSON.stringify(photo)).not.toContain('secret')
  })
  it('refuse les bulletins remplacés, supprimés, d’une autre entreprise ou période', () => {
    for (const patch of [{ estVivant: false }, { isDeleted: true }, { enterpriseId: 'e2' }, { periodEnd: '2026-10-31' }, { sentAt: '' }, { sentAt: '2026-02-30T00:00:00Z' }, { sentAt: '2026-12-01' }, { version: 0 }]) {
      const s = source(); Object.assign(s.bulletin, patch)
      expect(() => figer([s])).toThrow(/Bulletin/)
    }
  })
  it('refuse les heures non vérifiées et le périmètre vide', () => {
    const s = source(); s.heuresFiables = false
    expect(() => figer([s])).toThrow(/incomplète/)
    expect(() => figer([])).toThrow(/périmètre/)
  })
})


describe('export depuis photographie CNSS', () => {
  const construire = () => figerPhotographieCnss({ enterpriseId: 'e1', numeroEmployeur: '001', annee: 2026, mois: 11, salaries: [
    { ...personne('a', 'monthly'), bulletin: { id: 'b1', employeeId: 'a', enterpriseId: 'e1', version: 1, periodStart: '2026-11-01', periodEnd: '2026-11-30', estVivant: true, isDeleted: false, sentAt: '2026-12-01T00:00:00Z' } },
    { ...personne('b', 'daily'), bulletin: { id: 'b2', employeeId: 'b', enterpriseId: 'e1', version: 2, periodStart: '2026-11-01', periodEnd: '2026-11-30', estVivant: true, isDeleted: false, sentAt: '2026-12-01T00:00:00Z' } },
  ] })
  it('produit les deux classeurs depuis les données figées et pas les fiches actuelles', () => {
    const p = construire()
    for (const variante of ['mois', 'heure']) {
      const wb = classeurDepuisPhotographieCnss(p, variante)
      const relu = XLSX.read(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }), { type: 'array' })
      const lignes = XLSX.utils.sheet_to_json(relu.Sheets.Feuil2, { header: 1 })
      expect(lignes[0]).toEqual(['001', 11, 2026, 1, 50000])
      expect(lignes[1][6]).toBe(variante === 'mois' ? 10 : 70)
    }
  })
  it('refuse les photographies corrompues ou incohérentes', () => {
    for (const changer of [p => p.bulletins.pop(), p => { p.bulletins[0].employeeId = 'autre' }, p => { p.groupes.mois[0].brut = -1 }, p => { p.periode.fin = '2026-11-29' }]) {
      const p = construire(); changer(p); expect(() => classeurDepuisPhotographieCnss(p, 'mois')).toThrow()
    }
  })
})
