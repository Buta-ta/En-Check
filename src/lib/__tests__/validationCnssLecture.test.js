import { describe, expect, it } from 'vitest'
import { choisirRectificationCnss, quantiteConfirmeeCnss, profilConfirmeCnss } from '../validationCnssLecture'
import { diagnostiquerCnssBenin } from '../diagnosticCnssBenin'
import { controlePreparationCnss, proposerPhotographieCnss } from '../controlePreparationCnss'

const ctx = { enterpriseId: 'e', employeeId: 's', debut: '2026-11-01', fin: '2026-11-30' }
const original = { id: 'o', enterprise_id: 'e', employee_id: 's', period_start: ctx.debut, period_end: ctx.fin, is_deleted: false, is_rectification: false, est_vivant: false }
const rect = { ...original, id: 'r', is_rectification: true, original_payslip_id: 'o', version: 2, status: 'sent', sent_at: '2026-12-01T00:00:00Z', gross_salary: 220000, worked_days: 22, worked_hours: 160, details: { profile: { salary_type: 'monthly' }, earnings: [{ amount: 220000, cnss_rubrique: 'brut' }] } }
const validation = { id: 'v', enterprise_id: 'e', employee_id: 's', bulletin_id: 'r', original_id: 'o', periode_debut: ctx.debut, periode_fin: ctx.fin, nature: 'rectification', numero_ordre: 1, source: 'Registre signé', auteur_id: 'a', bulletin_version: 2, bulletin_brut: 220000, bulletin_jours: 22, bulletin_heures: 160, bulletin_type: 'monthly', bulletin_gains: [{ cnss_rubrique: 'brut', amount: 220000 }], bulletin_remise: '2026-12-01T00:00:00+00:00' }
const choisir = (bs, vs) => choisirRectificationCnss({ ...ctx, bulletins: bs, validations: vs })

describe('lecture indicative des validations CNSS', () => {
  it('retient la rectification confirmée, sans effacer son original', () => {
    expect(choisir([original, rect], [validation]).bulletin.id).toBe('r')
    const d = diagnostiquerCnssBenin({ ...ctx, salaries: [{ id: 's', hire_date: '2020-01-01', cnps_number: '01' }], bulletins: [original, rect], validations: [validation] })
    expect(d.lignes[0].bulletinId).toBe('r')
    expect(d.lignes[0].ventilation.brut).toBe(220000)
    expect(d.complet).toBe(false)
    expect(original.est_vivant).toBe(false)
  })
  it('ne masque pas un autre bulletin courant derrière une rectification confirmée', () => {
    const autre = { ...original, id: 'autre', est_vivant: true }
    expect(choisir([original, rect, autre], [validation])).toMatchObject({ bulletin: null, raison: 'autre bulletin courant non rattaché à la rectification' })
    expect(choisir([{ ...original, est_vivant: true }, rect], [validation]).bulletin.id).toBe('r')
    expect(choisir([original, rect, { ...autre, is_deleted: true }], [validation]).bulletin.id).toBe('r')
  })
  it('refuse une validation périmée ou une origine incohérente', () => {
    expect(choisir([original, { ...rect, gross_salary: 230000 }], [validation]).bulletin).toBeNull()
    expect(choisir([original, { ...rect, details: { ...rect.details, earnings: [{ amount: 220000, cnss_rubrique: 'autres' }] } }], [validation]).bulletin).toBeNull()
    expect(choisir([original, { ...rect, sent_at: '2026-12-02T00:00:00Z' }], [validation]).bulletin).toBeNull()
    expect(choisir([{ ...original, is_deleted: true }, rect], [validation]).bulletin).toBeNull()
    expect(choisir([original, rect], null).bulletin).toBeNull()
  })
  it('retient la dernière rectification confirmée et ne revient pas à une validation périmée', () => {
    const autre = { ...rect, id: 'r2' }
    const validation2 = { ...validation, id: 'v2', bulletin_id: 'r2', numero_ordre: 2 }
    expect(choisir([original, rect, autre], [validation2, validation]).bulletin.id).toBe('r2')
    expect(choisir([original, rect, { ...autre, gross_salary: 230000 }], [validation, validation2]).bulletin).toBeNull()
    expect(choisir([original, rect, autre], [validation, { ...validation2, numero_ordre: 1 }]).bulletin).toBeNull()
  })
  it('fait passer une paie historique confirmée et sa quantité dans le contrôle de préparation', () => {
    const profil = { ...validation, id: 'p1', nature: 'profil', valeur_texte: 'monthly', source: 'Contrat signé' }
    const jours = { ...validation, id: 'j1', nature: 'jours', valeur: 22, source: 'Registre signé' }
    const salaries = [{ id: 's', first_name: 'Awa', last_name: 'TEST', hire_date: '2020-01-01', cnps_number: '01' }]
    const bulletins = [original, rect]
    const d = diagnostiquerCnssBenin({ ...ctx, salaries, bulletins, validations: [validation, profil, jours] })
    expect(d.lignes[0]).toMatchObject({ bulletinId: 'r', profilHistoriqueVerifie: true, type: 'monthly', sourceProfil: 'Contrat signé', quantiteConfirmee: { valeur: 22 } })
    const p = controlePreparationCnss({ diagnostic: d, salaries, bulletins, numeroEmployeur: '001', annee: 2026, mois: 11 })
    expect(p.groupes.mois[0]).toMatchObject({ bulletinId: 'r', quantite: 22, brut: 220000, sourceProfil: 'Contrat signé' })
    expect(p.deposable).toBe(false)
    const proposition = proposerPhotographieCnss({ controle: p, diagnostic: d, salaries, bulletins, validations: [validation, profil, jours], enterpriseId: 'e', numeroEmployeur: '001', annee: 2026, mois: 11 })
    expect(proposition.bulletins[0]).toMatchObject({ id: 'r', employeeId: 's' })
    expect(proposition.groupes.mois[0]).not.toHaveProperty('sourceProfil')
    expect(() => proposerPhotographieCnss({ controle: p, diagnostic: d, salaries: [...salaries, { id: 's2', hire_date: '2020-01-01' }], bulletins, validations: [validation, profil, jours], enterpriseId: 'e', numeroEmployeur: '001', annee: 2026, mois: 11 })).toThrow(/Salarié potentiellement concerné/)
    const sorti = { id: 's2', hire_date: '2020-01-01', date_depart_effectif: '2026-10-01' }
    const bulletinSorti = { ...rect, id: 'b2', employee_id: 's2', is_rectification: false, est_vivant: true }
    expect(() => proposerPhotographieCnss({ controle: p, diagnostic: d, salaries: [...salaries, sorti], bulletins: [...bulletins, bulletinSorti], validations: [validation, profil, jours], enterpriseId: 'e', numeroEmployeur: '001', annee: 2026, mois: 11 })).toThrow(/Bulletin potentiellement concerné/)

  })
  it('ne réactive pas un profil antérieur si la dernière confirmation est périmée', () => {
    const p = { ...validation, nature: 'profil', valeur_texte: 'monthly' }
    const actuel = profilConfirmeCnss({ ...ctx, bulletin: rect, validations: [p] })
    expect(actuel).toMatchObject({ etat: 'confirme', type: 'monthly' })
    const obsolete = { ...p, id: 'p2', numero_ordre: 2, bulletin_jours: 10 }
    expect(profilConfirmeCnss({ ...ctx, bulletin: rect, validations: [p, obsolete] }).etat).toBe('invalide')
  })
  it('ne confond pas zéro confirmé, valeur absente et corrections contradictoires', () => {
    const quantite = { ...validation, id: 'q1', nature: 'heures', valeur: 0 }
    const lire = vs => quantiteConfirmeeCnss({ ...ctx, bulletin: rect, validations: vs, nature: 'heures' })
    expect(lire([quantite])).toMatchObject({ valeur: 0 })
    expect(lire([{ ...quantite, valeur: null }])).toBeNull()
    expect(lire([quantite, { ...quantite, id: 'q2', numero_ordre: 2, valeur: 152 }])).toMatchObject({ valeur: 152 })
    expect(lire([quantite, { ...quantite, id: 'q2', numero_ordre: 2, bulletin_heures: 10 }])).toBeNull()
    expect(lire([quantite, { ...quantite, id: 'q2', valeur: 152 }])).toBeNull()
    expect(lire([{ ...quantite, bulletin_heures: 10 }])).toBeNull()
  })
  it('refuse une validation devenue différente au-delà de la précision flottante', () => {
    const avant = { ...validation, bulletin_brut: '1.00000000000000001' }
    const apres = { ...rect, gross_salary: '1.00000000000000002' }
    expect(choisir([original, apres], [avant]).bulletin).toBeNull()
    const q = { ...validation, nature: 'heures', valeur: '0.10000000000000001' }
    expect(quantiteConfirmeeCnss({ ...ctx, bulletin: rect, validations: [q], nature: 'heures' })).toBeNull()
  })

  it('utilise le profil historiquement vérifié dans le bulletin sans imposer une validation redondante', () => {
    const b = { ...rect, is_rectification: false, original_payslip_id: null, est_vivant: true,
      details: { ...rect.details, sources: { cnss_qualite: { origine_profil: 'profil_lu', profil_effectif_periode: 'verifie' } } } }
    const jours = { ...validation, id: 'j1', nature: 'jours', valeur: 22, source: 'Registre signé' }
    const salaries = [{ id: 's', first_name: 'Awa', last_name: 'TEST', hire_date: '2020-01-01', cnps_number: '01' }]
    const bulletins = [b], validations = [jours]
    const diagnostic = diagnostiquerCnssBenin({ ...ctx, salaries, bulletins, validations })
    expect(diagnostic.lignes[0]).toMatchObject({ profilHistoriqueVerifie: true, sourceProfil: 'Profil historique vérifié dans le bulletin' })
    const controle = controlePreparationCnss({ diagnostic, salaries, bulletins, numeroEmployeur: '001', annee: 2026, mois: 11 })
    expect(proposerPhotographieCnss({ controle, diagnostic, salaries, bulletins, validations, enterpriseId: 'e', numeroEmployeur: '001', annee: 2026, mois: 11 }).groupes.mois[0].quantite).toBe(22)
    const sansPreuve = { ...b, details: { ...b.details, sources: { cnss_qualite: { origine_profil: 'profil_lu', profil_effectif_periode: 'non_verifie' } } } }
    expect(diagnostiquerCnssBenin({ ...ctx, salaries, bulletins: [sansPreuve], validations }).lignes[0].profilHistoriqueVerifie).toBe(false)
  })

})
