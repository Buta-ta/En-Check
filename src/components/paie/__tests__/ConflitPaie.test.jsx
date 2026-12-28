// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ConflitPaie from '../ConflitPaie'

let node, root
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; node = document.createElement('div'); document.body.append(node); root = createRoot(node) })
afterEach(async () => { await act(async () => root.unmount()); node.remove() })

it('trace une conservation explicite sans prétendre lever les autres protections', async () => {
  const bulletin = { id: 'b1', slip_number: 'FP-1', period_start: '2026-11-01', period_end: '2026-11-30', is_rectification: false, gross_salary: 100, net_salary: 80, currency: 'XOF', status: 'sent', sent_at: '2026-12-01', is_deleted: false, est_vivant: true }
  const inventaire = { enterprise_id: 'ent1', employee_id: 's1', debut: '2026-11-01', fin: '2026-11-30', protections: [{ protection_id: 1, source_type: 'bulletin', source_id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', bulletin }], decisions: [], rectifications: [] }
  const client = { rpc: vi.fn((name) => Promise.resolve(name === 'encheck_paie_conflits_lire_v1' ? { data: inventaire, error: null } : { data: { enregistre: true, decision: 'conserver' }, error: null })) }
  await act(async () => root.render(<ConflitPaie client={client} employee={{ id: 's1', first_name: 'Chacha' }} enterpriseId="ent1" periodStart="2026-11-01" periodEnd="2026-11-30" />))
  await act(async () => document.body.querySelector('button').click())
  expect(client.rpc).toHaveBeenCalledWith('encheck_paie_conflits_lire_v1', expect.objectContaining({ p_enterprise: 'ent1', p_employee: 's1' }))
  expect(document.body.textContent).toContain('FP-1')
  expect(document.body.querySelector('[role=dialog]').parentElement.parentElement).toBe(document.body)
  await act(async () => [...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Conserver ce bulletin')).click())
  const textarea = document.body.querySelector('textarea')
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, 'Bulletin remis vérifié'); textarea.dispatchEvent(new Event('input', { bubbles: true })) })
  await act(async () => document.body.querySelector('input[type=checkbox]').click())
  await act(async () => [...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Confirmer la conservation')).click())
  expect(client.rpc).toHaveBeenCalledWith('encheck_paie_conflit_conserver_v1', expect.objectContaining({ p_protection_id: 1, p_bulletin_observe: bulletin, p_confirme: true }))
  expect(document.body.textContent).toContain('aucun historique n’a été supprimé')
  await act(async () => document.body.querySelector('[aria-label="Fermer"]').click())
  expect(document.body.querySelector('[role=dialog]')).toBeNull()
})

it('exige une relecture après une réponse incertaine même si la fenêtre est fermée', async () => {
  const bulletin = { id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', status: 'sent', sent_at: '2026-12-01', is_deleted: false, est_vivant: true }
  const inventaire = { enterprise_id: 'ent1', employee_id: 's1', debut: '2026-11-01', fin: '2026-11-30', protections: [{ protection_id: 1, source_type: 'bulletin', source_id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', bulletin }], decisions: [], rectifications: [] }
  const client = { rpc: vi.fn(name => Promise.resolve(name === 'encheck_paie_conflits_lire_v1' ? { data: inventaire } : { error: new Error('réseau') })) }
  await act(async () => root.render(<ConflitPaie client={client} employee={{ id: 's1' }} enterpriseId="ent1" periodStart="2026-11-01" periodEnd="2026-11-30" />))
  const click = async text => act(async () => [...document.body.querySelectorAll('button')].find(b => b.textContent.includes(text)).click())
  await click('Examiner le conflit')
  await click('Conserver ce bulletin')
  const textarea = document.body.querySelector('textarea')
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, 'Contrôle effectué'); textarea.dispatchEvent(new Event('input', { bubbles: true })) })
  await act(async () => document.body.querySelector('input[type=checkbox]').click())
  await click('Confirmer la conservation')
  await act(async () => document.body.querySelector('[aria-label="Fermer"]').click())
  await click('Examiner le conflit')
  expect(document.body.textContent).toContain('Une demande précédente n’a pas été confirmée')
  await click('Conserver ce bulletin')
  expect([...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Confirmer la conservation')).disabled).toBe(true)
})

it('trace l’écartement vérifié d’une archive sans promettre le déblocage', async () => {
  const protection = { protection_id: 2, source_type: 'archive', source_id: 'a1', period_start: '2026-11-01', period_end: '2026-11-30', bulletin: null, archive: { id: 'a1', payslip_id: 'b1', motif: 'correction', archivee_le: '2026-12-01', gross_salary: 100, currency: 'XOF' } }
  const inventaire = { enterprise_id: 'ent1', employee_id: 's1', debut: '2026-11-01', fin: '2026-11-30', protections: [protection], decisions: [], rectifications: [] }
  const client = { rpc: vi.fn(name => Promise.resolve(name === 'encheck_paie_conflits_lire_v1' ? { data: inventaire } : { data: { enregistre: true, decision: 'ecarter' } })) }
  await act(async () => root.render(<ConflitPaie client={client} employee={{ id: 's1' }} enterpriseId="ent1" periodStart="2026-11-01" periodEnd="2026-11-30" />))
  const click = async text => act(async () => [...document.body.querySelectorAll('button')].find(b => b.textContent.includes(text)).click())
  await click('Examiner le conflit')
  expect(document.body.textContent).toContain('Archive du bulletin b1')
  await click('Écarter cet élément')
  expect(document.body.textContent).toContain('l’établissement nécessite une vérification serveur de tous les conflits')
  const textarea = document.body.querySelector('textarea')
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, 'Archive contrôlée'); textarea.dispatchEvent(new Event('input', { bubbles: true })) })
  await act(async () => document.body.querySelector('input[type=checkbox]').click())
  await click('Confirmer l’écartement')
  expect(client.rpc).toHaveBeenCalledWith('encheck_paie_conflit_ecarter_v1', expect.objectContaining({ p_protection_observee: protection, p_confirme: true }))
  expect(document.body.textContent).toContain('l’établissement nécessite une vérification serveur de tous les conflits')
})

it('impose la sélection explicite de la source quand plusieurs éléments sont présents', async () => {
  const b = { id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', status: 'sent', sent_at: '2026-12-01', is_deleted: false, est_vivant: true }
  const inventaire = { enterprise_id: 'ent1', employee_id: 's1', debut: '2026-11-01', fin: '2026-11-30', protections: [
    { protection_id: 1, source_type: 'bulletin', source_id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', bulletin: b },
    { protection_id: 2, source_type: 'archive', source_id: 'a1', period_start: '2026-11-01', period_end: '2026-11-30', archive: { id: 'a1', payslip_id: 'b1', motif: 'correction' } },
  ], decisions: [], rectifications: [] }
  const client = { rpc: vi.fn(() => Promise.resolve({ data: inventaire })) }
  await act(async () => root.render(<ConflitPaie client={client} employee={{ id: 's1' }} enterpriseId="ent1" periodStart="2026-11-01" periodEnd="2026-11-30" />))
  await act(async () => document.body.querySelector('button').click())
  const conserver = [...document.body.querySelectorAll('button')].find(button => button.textContent.includes('Conserver ce bulletin'))
  const ecarter = [...document.body.querySelectorAll('button')].find(button => button.textContent.includes('Écarter cet élément'))
  expect(conserver.disabled).toBe(true)
  expect(ecarter.disabled).toBe(true)
  await act(async () => document.body.querySelectorAll('input[type=radio]')[1].click())
  expect(conserver.disabled).toBe(true)
  expect(ecarter.disabled).toBe(false)
  await act(async () => document.body.querySelectorAll('input[type=radio]')[0].click())
  expect(conserver.disabled).toBe(false)
  expect(ecarter.disabled).toBe(true)
})

it('crée un brouillon de rectification lié à partir de l’aperçu vérifié', async () => {
  const bulletin = { id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', status: 'sent', sent_at: '2026-12-01', is_deleted: false, est_vivant: true, is_rectification: false }
  const inventaire = { enterprise_id: 'ent1', employee_id: 's1', debut: '2026-11-01', fin: '2026-11-30', protections: [{ protection_id: 1, source_type: 'bulletin', source_id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', bulletin }], decisions: [], rectifications: [] }
  const client = { rpc: vi.fn(name => Promise.resolve(name === 'encheck_paie_conflits_lire_v1' ? { data: inventaire } : { data: { enregistre: true, statut: 'brouillon', original_id: 'b1' } })) }
  const row = { employee: { id: 's1' }, grossSalary: 150, netSalary: 100 }
  const historique = { employee: row.employee, grossSalary: 125, netSalary: 90 }
  const calculer = vi.fn(async () => historique)
  const photo = { enterprise_id: 'ent1', employee_id: 's1', details: {}, gross_salary: 125, net_salary: 90 }
  const construire = vi.fn(() => photo)
  await act(async () => root.render(<ConflitPaie client={client} employee={row.employee} enterpriseId="ent1" periodStart="2026-11-01" periodEnd="2026-11-30" row={row} previewRows={[row]} requestId="calcul1" buildPayslipData={construire} calculerRectificationHistorique={calculer} />))
  const click = async text => act(async () => [...document.body.querySelectorAll('button')].find(b => b.textContent.includes(text)).click())
  await click('Examiner le conflit')
  await click('Corriger ce bulletin')
  expect(document.body.textContent).toContain('L’original reste inchangé')
  expect(document.body.textContent).toContain('rémunération du bulletin original')
  expect(calculer).toHaveBeenCalledWith(inventaire.protections[0], 's1')
  expect(construire).toHaveBeenCalledWith(historique)
  const textarea = document.body.querySelector('textarea')
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(textarea, 'Correction vérifiée'); textarea.dispatchEvent(new Event('input', { bubbles: true })) })
  await act(async () => document.body.querySelector('input[type=checkbox]').click())
  await click('Créer le brouillon lié')
  expect(client.rpc).toHaveBeenCalledWith('encheck_paie_conflit_rectifier_v1', expect.objectContaining({ p_bulletin_observe: bulletin, p_photographie: photo, p_confirme: true }))
  expect(document.body.textContent).toContain('aucun nouveau bulletin n’est remis ou payé')
})

it('refuse le brouillon si le recalcul historique exige un contrôle fiscal', async () => {
  const bulletin = { id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', status: 'sent', sent_at: '2026-12-01', is_deleted: false, est_vivant: true, is_rectification: false }
  const inventaire = { enterprise_id: 'ent1', employee_id: 's1', debut: '2026-11-01', fin: '2026-11-30', protections: [{ protection_id: 1, source_type: 'bulletin', source_id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', bulletin }], decisions: [], rectifications: [] }
  const client = { rpc: vi.fn(() => Promise.resolve({ data: inventaire })) }
  const row = { employee: { id: 's1' } }
  const calculer = vi.fn(async () => ({ employee: row.employee, impot_a_verifier: true }))
  await act(async () => root.render(<ConflitPaie client={client} employee={row.employee} enterpriseId="ent1" periodStart="2026-11-01" periodEnd="2026-11-30" row={row} previewRows={[row]} requestId="calcul1" buildPayslipData={() => ({})} calculerRectificationHistorique={calculer} />))
  await act(async () => document.body.querySelector('button').click())
  await act(async () => [...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Corriger ce bulletin')).click())
  expect(document.body.textContent).toContain('Contrôle fiscal')
  expect(client.rpc).not.toHaveBeenCalledWith('encheck_paie_conflit_rectifier_v1', expect.anything())
})

it('signale un historique absent sans créer de brouillon', async () => {
  const bulletin = { id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', status: 'sent', sent_at: '2026-12-01', is_deleted: false, est_vivant: true, is_rectification: false }
  const inventaire = { enterprise_id: 'ent1', employee_id: 's1', debut: '2026-11-01', fin: '2026-11-30', protections: [{ protection_id: 1, source_type: 'bulletin', source_id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', bulletin }], decisions: [], rectifications: [] }
  const client = { rpc: vi.fn(() => Promise.resolve({ data: inventaire })) }
  const row = { employee: { id: 's1' } }
  const calculer = vi.fn(async () => { throw new Error('Rémunération historique manquante') })
  await act(async () => root.render(<ConflitPaie client={client} employee={row.employee} enterpriseId="ent1" periodStart="2026-11-01" periodEnd="2026-11-30" row={row} previewRows={[row]} requestId="calcul1" buildPayslipData={() => ({})} calculerRectificationHistorique={calculer} />))
  await act(async () => document.body.querySelector('button').click())
  await act(async () => [...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Corriger ce bulletin')).click())
  expect(document.body.textContent).toContain('Rémunération historique manquante')
  expect(client.rpc).not.toHaveBeenCalledWith('encheck_paie_conflit_rectifier_v1', expect.anything())
})

it('affiche le brouillon lié et empêche de créer une seconde demande pour le même original', async () => {
  const bulletin = { id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', status: 'sent', sent_at: '2026-12-01', is_deleted: false, est_vivant: true, is_rectification: false }
  const inventaire = { enterprise_id: 'ent1', employee_id: 's1', debut: '2026-11-01', fin: '2026-11-30', protections: [{ protection_id: 1, source_type: 'bulletin', source_id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', bulletin }], decisions: [], rectifications: [{ id: 'r1', original_id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', gross_salary: 120, net_salary: 90, currency: 'XOF', motif: 'Erreur vérifiée', auteur_id: 'admin1' }] }
  const row = { employee: { id: 's1' }, grossSalary: 120, netSalary: 90 }
  await act(async () => root.render(<ConflitPaie client={{ rpc: vi.fn(() => Promise.resolve({ data: inventaire })) }} employee={row.employee} enterpriseId="ent1" periodStart="2026-11-01" periodEnd="2026-11-30" row={row} previewRows={[row]} requestId="calcul1" buildPayslipData={() => ({})} />))
  await act(async () => document.body.querySelector('button').click())
  expect(document.body.textContent).toContain('Brouillon de travail · non remis')
  expect(document.body.textContent).toContain('Original : b1')
  expect([...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Corriger ce bulletin')).disabled).toBe(true)
})

it('finalise explicitement un brouillon et présente le bulletin lié comme non remis', async () => {
  const bulletin = { id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', status: 'sent', sent_at: '2026-12-01', is_deleted: false, est_vivant: true, is_rectification: false }
  const inventaire = { enterprise_id: 'ent1', employee_id: 's1', debut: '2026-11-01', fin: '2026-11-30', protections: [{ protection_id: 1, source_type: 'bulletin', source_id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', bulletin }], decisions: [], rectifications: [{ id: 'r1', original_id: 'b1', statut: 'brouillon', period_start: '2026-11-01', period_end: '2026-11-30', gross_salary: 120, net_salary: 90, currency: 'XOF', motif: 'Erreur vérifiée', auteur_id: 'admin1' }] }
  const client = { rpc: vi.fn(name => {
    if (name === 'encheck_paie_conflits_lire_v1') return Promise.resolve({ data: structuredClone(inventaire) })
    inventaire.rectifications[0] = { ...inventaire.rectifications[0], statut: 'etabli', payslip_id: 'b2' }
    return Promise.resolve({ data: { etabli: true, id: 'b2', original_id: 'b1' } })
  }) }
  await act(async () => root.render(<ConflitPaie client={client} employee={{ id: 's1' }} enterpriseId="ent1" periodStart="2026-11-01" periodEnd="2026-11-30" />))
  const click = async text => act(async () => [...document.body.querySelectorAll('button')].find(b => b.textContent.includes(text)).click())
  await click('Examiner le conflit')
  await click('Finaliser ce brouillon')
  expect(document.body.textContent).toContain('ni remis ni payé')
  expect([...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Confirmer la finalisation')).disabled).toBe(true)
  await act(async () => document.body.querySelector('input[type=checkbox]').click())
  await click('Confirmer la finalisation')
  expect(client.rpc).toHaveBeenCalledWith('encheck_paie_rectification_finaliser_v1', { p_enterprise: 'ent1', p_rectification: 'r1', p_confirme: true })
  expect(document.body.textContent).toContain('Bulletin rectificatif établi · non remis')
  expect(document.body.textContent).toContain('Bulletin : b2')
})

it('demande une confirmation avant la remise et affiche la fiche remise', async () => {
  const bulletin = { id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', status: 'sent', sent_at: '2026-12-01', is_deleted: false, est_vivant: true, is_rectification: false }
  const inventaire = { enterprise_id: 'ent1', employee_id: 's1', debut: '2026-11-01', fin: '2026-11-30', protections: [{ protection_id: 1, source_type: 'bulletin', source_id: 'b1', period_start: '2026-11-01', period_end: '2026-11-30', bulletin }], decisions: [], rectifications: [{ id: 'r1', original_id: 'b1', statut: 'etabli', payslip_id: 'b2', period_start: '2026-11-01', period_end: '2026-11-30', gross_salary: 120, net_salary: 90, currency: 'XOF', motif: 'Erreur vérifiée', auteur_id: 'admin1' }] }
  const client = { rpc: vi.fn(name => {
    if (name === 'encheck_paie_conflits_lire_v1') return Promise.resolve({ data: structuredClone(inventaire) })
    inventaire.rectifications[0] = { ...inventaire.rectifications[0], statut: 'remis', remis_le: '2026-12-01' }
    return Promise.resolve({ data: { remis: true, payslip_id: 'b2', original_id: 'b1' } })
  }) }
  await act(async () => root.render(<ConflitPaie client={client} employee={{ id: 's1' }} enterpriseId="ent1" periodStart="2026-11-01" periodEnd="2026-11-30" />))
  const click = async text => act(async () => [...document.body.querySelectorAll('button')].find(b => b.textContent.includes(text)).click())
  await click('Examiner le conflit')
  await click('Remettre au salarié')
  expect(document.body.textContent).toContain('La remise ne déclenche pas de paiement')
  expect([...document.body.querySelectorAll('button')].find(b => b.textContent.includes('Confirmer la remise')).disabled).toBe(true)
  await act(async () => document.body.querySelector('input[type=checkbox]').click())
  await click('Confirmer la remise')
  expect(client.rpc).toHaveBeenCalledWith('encheck_paie_rectification_remettre_v1', { p_enterprise: 'ent1', p_rectification: 'r1', p_confirme: true })
  expect(document.body.textContent).toContain('Bulletin rectificatif remis')
  expect(document.body.textContent).toContain('Le paiement n’a pas été effectué')
  expect(document.body.textContent).not.toContain('Remettre au salarié')
})
