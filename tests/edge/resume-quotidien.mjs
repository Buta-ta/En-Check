import { test } from 'node:test'
import assert from 'node:assert/strict'
import { echeanceResumeQuotidien, compterActiviteResume } from '../../supabase/functions/_shared/resume-quotidien.js'

test('18 heures est évalué dans le fuseau de chaque entreprise, été comme hiver', () => {
  assert.equal(echeanceResumeQuotidien('2026-01-01T17:00:00Z', 'Africa/Porto-Novo'), '2026-01-01')
  assert.equal(echeanceResumeQuotidien('2026-01-01T17:00:00Z', 'Europe/Paris'), '2026-01-01')
  assert.equal(echeanceResumeQuotidien('2026-07-01T16:00:00Z', 'Europe/Paris'), '2026-07-01')
  assert.equal(echeanceResumeQuotidien('2026-07-01T17:00:00Z', 'Europe/Paris'), null)
  assert.equal(echeanceResumeQuotidien('2026-01-01T18:00:00Z', ''), null)
  assert.equal(echeanceResumeQuotidien('2026-01-01T18:00:00Z', 'fuseau-invalide'), null)
})

test('un salarié ne voit ni une autre entreprise ni un autre salarié', () => {
  const pointages = [
    { enterprise_id: 'a', employee_id: 'alice' },
    { enterprise_id: 'a', employee_id: 'bob' },
    { enterprise_id: 'b', employee_id: 'alice' },
  ]
  const demandes = [
    { enterprise_id: 'a', employee_id: 'alice', status: 'pending' },
    { enterprise_id: 'a', employee_id: 'bob', status: 'pending' },
    { enterprise_id: 'b', employee_id: 'alice', status: 'pending' },
  ]
  assert.deepEqual(compterActiviteResume({ entrepriseId: 'a', employeId: 'alice', pointages, demandes }),
    { pointages: 1, demandes: 1, demandesEnAttente: 1 })
  assert.deepEqual(compterActiviteResume({ entrepriseId: 'a', pointages: [], demandes: [] }),
    { pointages: 0, demandes: 0, demandesEnAttente: 0 })
  assert.throws(() => compterActiviteResume({ entrepriseId: '', pointages, demandes }))
})

test('seules les adresses Auth confirmées et les identités autorisées sont retenues', async () => {
  const { selectionnerDestinatairesResume } = await import('../../supabase/functions/_shared/resume-quotidien.js')
  const destinataires = selectionnerDestinatairesResume({
    entrepriseId: 'a',
    admins: [
      { id: 'admin', user_id: 'u1', email: 'admin@exemple.test', role: 'admin', is_active: true, alertes_email: true },
      { id: 'restreint', user_id: 'u1', email: 'admin@exemple.test', role: 'admin', is_active: true, alertes_email: true },
      { id: 'autre', user_id: 'u1', email: 'admin@exemple.test', role: 'admin', is_active: true, alertes_email: true },
    ],
    liens: [
      { admin_id: 'admin', enterprise_id: 'a', is_active: true },
      { admin_id: 'restreint', enterprise_id: 'a', is_active: true },
      { admin_id: 'autre', enterprise_id: 'b', is_active: true },
    ],
    rolesPersonnalises: [{ admin_id: 'restreint' }],
    employes: [
      { id: 'e1', user_id: 'u2', enterprise_id: 'a', is_active: true },
      { id: 'e2', user_id: 'u3', enterprise_id: 'a', is_active: true },
      { id: 'e3', user_id: 'u2', enterprise_id: 'b', is_active: true },
      { id: 'e4', user_id: null, email: 'fiche@exemple.test', enterprise_id: 'a', is_active: true },
      { id: 'e5', user_id: 'u4', enterprise_id: 'a', is_active: true },
    ],
    comptes: [
      { id: 'u1', email: 'admin@exemple.test', email_confirmed_at: '2026-01-01' },
      { id: 'u2', email: 'employe@exemple.test', email_confirmed_at: '2026-01-01' },
      { id: 'u3', email: 'nonverifie@exemple.test', email_confirmed_at: null },
      { id: 'u4', email: 'employe@espace.encheck.local', email_confirmed_at: '2026-01-01' },
    ],
  })
  assert.deepEqual(destinataires, [
    { type: 'admin', id: 'admin', email: 'admin@exemple.test' },
    { type: 'employe', id: 'e1', email: 'employe@exemple.test' },
  ])
})

test('aucun résumé ne part sans activation explicite de la bonne entreprise', async () => {
  const { resumeQuotidienAutorise } = await import('../../supabase/functions/_shared/resume-quotidien.js')
  const entreprise = { id: 'a', is_active: true }
  assert.equal(resumeQuotidienAutorise(entreprise, null), false)
  assert.equal(resumeQuotidienAutorise(entreprise, { enterprise_id: 'a', resume_quotidien_actif: false }), false)
  assert.equal(resumeQuotidienAutorise(entreprise, { enterprise_id: 'b', resume_quotidien_actif: true }), false)
  assert.equal(resumeQuotidienAutorise({ ...entreprise, is_active: false }, { enterprise_id: 'a', resume_quotidien_actif: true }), false)
  assert.equal(resumeQuotidienAutorise(entreprise, { enterprise_id: 'a', resume_quotidien_actif: true }), true)
})

test('adresse personnelle confirmée liée au compte, à la fiche et à la bonne entreprise', async () => {
  const { selectionnerDestinatairesResume } = await import('../../supabase/functions/_shared/resume-quotidien.js')
  const base = { entrepriseId: 'a', employes: [{ id: 'e', user_id: 'u', enterprise_id: 'a', is_active: true }], comptes: [{ id: 'u', email: 'tech@espace.encheck.local', email_confirmed_at: 'date' }] }
  const v = { employee_id: 'e', user_id: 'u', enterprise_id: 'a', email: 'perso@exemple.test', confirmed_at: 'date' }
  const selection = (verification) => selectionnerDestinatairesResume({ ...base, adressesVerifiees: [verification] })
  assert.deepEqual(selection(v), [{ type: 'employe', id: 'e', email: 'perso@exemple.test' }])
  for (const variante of [{ confirmed_at: null }, { employee_id: 'autre' }, { user_id: 'autre' }, { enterprise_id: 'b' }, { email: 'tech@exemple.local' }]) {
    assert.deepEqual(selection({ ...v, ...variante }), [])
  }
  assert.deepEqual(selectionnerDestinatairesResume({ ...base, employes: [{ ...base.employes[0], user_id: null }], adressesVerifiees: [v] }), [])
})


test('une nouvelle adresse en attente suspend l’ancienne adresse Auth', async () => {
  const { selectionnerDestinatairesResume } = await import('../../supabase/functions/_shared/resume-quotidien.js')
  const args = { entrepriseId: 'a', employes: [{ id: 'e', user_id: 'u', enterprise_id: 'a', is_active: true }], comptes: [{ id: 'u', email: 'ancienne@exemple.test', email_confirmed_at: 'date' }], adressesVerifiees: [{ employee_id: 'e', user_id: 'u', enterprise_id: 'a', email: 'nouvelle@exemple.test', confirmed_at: null }] }
  assert.deepEqual(selectionnerDestinatairesResume(args), [])
})


test('quota fournisseur gratuit : réserve de 100 crédits et refus si inconnu', async () => {
  const { capaciteResumeDepuisCompte } = await import('../../supabase/functions/_shared/resume-quotidien.js')
  const compte = (credits) => ({ plan: [{ type: 'free', creditsType: 'sendLimit', credits }] })
  assert.equal(capaciteResumeDepuisCompte(compte(297)), 10)
  assert.equal(capaciteResumeDepuisCompte(compte(105)), 5)
  assert.equal(capaciteResumeDepuisCompte(compte(100)), 0)
  assert.equal(capaciteResumeDepuisCompte({ plan: [{ type: 'paid', creditsType: 'sendLimit', credits: 1000 }] }), 0)
  assert.equal(capaciteResumeDepuisCompte(compte('297')), 0)
  assert.equal(capaciteResumeDepuisCompte({}), 0)
  assert.equal(capaciteResumeDepuisCompte({ plan: [...compte(297).plan, ...compte(297).plan] }), 0)
})


test('administrateurs : rôle reconnu et adresse de fiche concordante obligatoires', async () => {
  const { selectionnerDestinatairesResume } = await import('../../supabase/functions/_shared/resume-quotidien.js')
  const base = { entrepriseId: 'a', liens: [{ admin_id: 'a', enterprise_id: 'a', is_active: true }], comptes: [{ id: 'u', email: 'Admin@exemple.test', email_confirmed_at: 'date' }] }
  const admin = { id: 'a', user_id: 'u', email: 'admin@exemple.test', role: 'manager', is_active: true, alertes_email: true }
  const selection = (a) => selectionnerDestinatairesResume({ ...base, admins: [a] })
  assert.equal(selection(admin).length, 1)
  for (const variante of [{ role: 'autre' }, { role: null }, { email: null }, { email: 'autre@exemple.test' }, { is_active: false }]) {
    assert.deepEqual(selection({ ...admin, ...variante }), [])
  }
})
