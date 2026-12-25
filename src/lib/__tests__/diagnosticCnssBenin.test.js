import { describe, it, expect } from 'vitest'
import { diagnostiquerCnssBenin, bulletinsApercuBenin } from '../diagnosticCnssBenin'
const salarie = { id: 's', first_name: 'A', last_name: 'B', hire_date: '2020-01-01', cnps_number: '001' }
const bulletin = { id: 'b', employee_id: 's', enterprise_id: 'e', period_start: '2026-11-01', period_end: '2026-11-30', est_vivant: true, is_deleted: false, status: 'sent', sent_at: '2026-12-01', gross_salary: 100, details: { profile: { salary_type: 'monthly' }, sources: { cnss_qualite: { origine_profil: 'profil_lu', profil_effectif_periode: 'verifie' } }, earnings: [{ amount: 100, cnss_rubrique: 'brut' }] } }
const diagnostic = (salaries, bulletins) => diagnostiquerCnssBenin({ enterpriseId: 'e', debut: '2026-11-01', fin: '2026-11-30', salaries, bulletins })
describe('diagnostic CNSS sans présumer de la complétude', () => {
  it('raccorde la ventilation mais bloque les jours non prouvés et le périmètre', () => {
    const d = diagnostic([salarie], [bulletin]); expect(d.lignes[0].ventilation.brut).toBe(100)
    expect(d.anomalies.join()).toMatch(/jours déclarables/); expect(d.complet).toBe(false)
  })
  it('signale salarié sans bulletin, fiche masquée, doublon et rectification', () => {
    const d = diagnostic([salarie, { id: 's2', hire_date: '2020-01-01' }], [bulletin, { ...bulletin, id: 'b2' }, { ...bulletin, id: 'r', est_vivant: false, is_rectification: true }, { ...bulletin, id: 'orphan', employee_id: 'inconnu' }])
    expect(d.anomalies.join()).toMatch(/aucun bulletin/); expect(d.anomalies.join()).toMatch(/fiche salarié inaccessible/)
    expect(d.anomalies.join()).toMatch(/unique/); expect(d.anomalies.join()).toMatch(/rectification/)
  })
  it('garde un salarié sorti et inactif dans la période et signale un bulletin absent', () => {
    const sorti = { ...salarie, is_active: false, date_depart_effectif: '2026-11-12' }
    expect(diagnostic([sorti], [bulletin]).lignes[0].bulletinId).toBe('b')
    expect(diagnostic([sorti], []).anomalies.join()).toMatch(/aucun bulletin/)
  })
  it('signale une fiche sortie avant le mois malgré un bulletin visible sur la période', () => {
    const d = diagnostic([{ ...salarie, is_active: false, date_depart_effectif: '2026-10-15' }], [bulletin])
    expect(d.anomalies.join()).toMatch(/bulletin sur la période mais dates d’emploi hors période/i)
    expect(d.lignes[0].bulletinId).toBe('b')
  })
  it('ne retient ni l’original ni la rectification tant que sa validation est inconnue', () => {
    const rectification = { ...bulletin, id: 'r', is_rectification: true, original_payslip_id: 'b', est_vivant: false, gross_salary: 220 }
    const d = diagnostic([salarie], [bulletin, rectification])
    expect(d.lignes).toHaveLength(0)
    expect(d.anomalies.join()).toMatch(/rectification présente/)
    expect(bulletinsApercuBenin([bulletin, rectification])).toEqual([])
    expect(bulletinsApercuBenin([bulletin, { ...rectification, is_deleted: true }])).toEqual([bulletin])
  })
  it('explique les rectifications multiples, non remises ou sans original visible', () => {
    const r = { ...bulletin, id: 'r', is_rectification: true, original_payslip_id: 'inconnu', est_vivant: false, status: 'draft', sent_at: null }
    const texte = diagnostic([salarie], [bulletin, r, { ...r, id: 'r2' }]).anomalies.join()
    expect(texte).toMatch(/plusieurs rectifications/)
    expect(texte).toMatch(/origine de la rectification absent/)
    expect(texte).toMatch(/rectification non remise/)
  })
  it('distingue quantité absente, zéro et valeur présente sans les certifier', () => {
    const b = structuredClone(bulletin)
    b.details.profile.salary_type = 'hourly'
    for (const valeur of [null, undefined, '', -1, 'invalide']) {
      b.worked_hours = valeur
      expect(diagnostic([salarie], [b]).anomalies.join()).toMatch(/heures du bulletin absents ou invalides/)
    }
    b.worked_hours = 0
    expect(diagnostic([salarie], [b]).anomalies.join()).toMatch(/heures du bulletin à zéro/)
    b.worked_hours = '160'
    const texte = diagnostic([salarie], [b]).anomalies.join()
    expect(texte).not.toMatch(/heures du bulletin absents ou invalides|heures du bulletin à zéro/)
    expect(texte).toMatch(/heures réelles non certifiées/)
    b.details.profile.salary_type = 'monthly'; b.worked_days = null
    expect(diagnostic([salarie], [b]).anomalies.join()).toMatch(/jours du bulletin absents ou invalides/)
  })
  it('explique les anomalies des pointages conservées dans le bulletin', () => {
    const b = structuredClone(bulletin)
    b.details.sources.cnss_qualite.diagnostic_pointages = { disponible: true, anomalies: ['entree_sans_sortie', 'sortie_estimee'] }
    const texte = diagnostic([salarie], [b]).anomalies.join()
    expect(texte).toMatch(/entrée sans sortie/)
    expect(texte).toMatch(/sortie estimée/)
    b.details.sources.cnss_qualite.diagnostic_pointages.anomalies = {}
    expect(() => diagnostic([salarie], [b])).not.toThrow()
  })
  it('ne prend pas la lecture du profil courant pour une preuve historique', () => {
    const b = structuredClone(bulletin); delete b.details.sources.cnss_qualite.profil_effectif_periode
    expect(diagnostic([salarie], [b]).anomalies.join()).toMatch(/historique non établi/)
  })
  it('ne transforme pas un profil ou des heures inconnus en données valides', () => {
    const b = { ...bulletin, details: { profile: { salary_type: 'daily' }, earnings: [] } }
    const d = diagnostic([salarie], [b]); expect(d.anomalies.join()).toMatch(/historique non établi/); expect(d.anomalies.join()).toMatch(/heures réelles non certifiées/)
  })
  it('ne déclare pas une lecture vide complète', () => expect(diagnostic([], []).complet).toBe(false))
  it('ne masque pas un second bulletin courant couvrant une partie du mois', () => {
    const partiel = { ...bulletin, id: 'partiel', period_start: '2026-11-15' }
    const d = diagnostic([salarie], [bulletin, partiel])
    expect(d.lignes).toHaveLength(0)
    expect(d.anomalies.join()).toMatch(/période différente chevauchant le mois/)
    expect(diagnostic([salarie], [bulletin, { ...partiel, is_deleted: true }]).lignes).toHaveLength(1)
    expect(diagnostic([salarie], [bulletin, { ...partiel, est_vivant: false }]).lignes).toHaveLength(1)
  })

  it('signale les écarts des pointages conservés sans changer le bulletin', () => {
    const b = structuredClone(bulletin)
    b.worked_days = 20; b.worked_hours = 160
    b.details.sources.cnss_qualite.lecture_pointages = 'reussie'
    b.details.sources.encheck = { workedDays: 19, totalWorkedMinutes: 9000 }
    const avant = structuredClone(b)
    const resultat = diagnostic([salarie], [b])
    expect(resultat.anomalies.join()).toMatch(/jours du bulletin \(20\).*conservée \(19\)/)
    expect(resultat.anomalies.join()).toMatch(/heures du bulletin \(160 h 00\).*\(150 h 00\)/)
    expect(b).toEqual(avant)
    b.worked_hours = 0; b.details.sources.encheck.totalWorkedMinutes = 4103
    expect(diagnostic([salarie], [b]).anomalies.join()).toContain('heures du bulletin (00 h 00) différentes de la donnée de paie conservée (68 h 23)')
    b.details.sources.cnss_qualite.lecture_pointages = 'echec'
    expect(diagnostic([salarie], [b]).anomalies.join()).toMatch(/jours du bulletin \(20\).*conservée \(19\)/)
    delete b.details.sources.cnss_qualite
    expect(diagnostic([salarie], [b]).anomalies.join()).toMatch(/jours du bulletin \(20\).*conservée \(19\)/)
    b.details.sources.encheck = { workedDays: null, totalWorkedMinutes: null }
    expect(diagnostic([salarie], [b]).anomalies.join()).not.toMatch(/jours du bulletin \(20\)/)
  })

})
