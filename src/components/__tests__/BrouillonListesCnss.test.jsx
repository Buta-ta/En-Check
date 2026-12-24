// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, expect, it, vi } from 'vitest'
vi.mock('../../lib/relectureGenerationCnss', () => ({ relireAvantGenerationCnss: vi.fn().mockResolvedValue(undefined), champsValidationsCnss: 'v', champsRegroupementsCnss: 'r' }))
import BrouillonListesCnss from '../BrouillonListesCnss'
import { relireAvantGenerationCnss } from '../../lib/relectureGenerationCnss'

let root, node
const ligne = { id: 's', numeroCnss: '001', nom: 'TEST', prenoms: 'Awa', embauche: '2020-01-01', depart: null, quantite: 22, brut: 100, rappel: 0, periodeRappel: '', retraite: 0, licenciement: 0, autres: 0, bulletinId: 'b', source: 'Registre', sourceProfil: 'Contrat' }
const p = { entrepriseId: 'e', annee: 2026, mois: 11, numeroEmployeur: '001', salaries: [{ id: 's', hire_date: '2020-01-01' }],
  bulletins: [{ id: 'b', enterprise_id: 'e', employee_id: 's', period_start: '2026-11-01', period_end: '2026-11-30', is_deleted: false, status: 'sent', sent_at: '2026-12-01T00:00:00Z', version: 1 }],
  validations: [], diagnostic: { lignes: [{ employeeId: 's', bulletinId: 'b' }] }, controle: { anomalies: [], groupes: { mois: [ligne], heure: [] } } }
afterEach(async () => { if (root) await act(async () => root.unmount()); node?.remove(); vi.restoreAllMocks() })
it('génère la liste nominative après confirmation et relecture', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  URL.createObjectURL = vi.fn(() => 'blob:test'); URL.revokeObjectURL = vi.fn()
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () { expect(this.download).toBe('LISTE-NOMINATIVE-cnss-2026-11-mois.xlsx') })
  await act(async () => root.render(<BrouillonListesCnss {...p} />))
  expect(node.textContent).toContain('Liste nominative CNSS')
  expect(node.querySelector('button').disabled).toBe(true)
  await act(async () => node.querySelector('input').click())
  await act(async () => node.querySelector('button').click())
  expect(click).toHaveBeenCalledOnce()
  expect(URL.createObjectURL).toHaveBeenCalledOnce()
  expect(node.textContent).toContain('Aucun dépôt')
})

it('ne télécharge pas si une relecture serveur détecte un changement', async () => {
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  relireAvantGenerationCnss.mockRejectedValueOnce(new Error('Données modifiées depuis la lecture. Relisez la période.'))
  URL.createObjectURL = vi.fn(() => 'blob:test'); URL.revokeObjectURL = vi.fn()
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  await act(async () => root.render(<BrouillonListesCnss {...p} automatique />))
  await act(async () => node.querySelector('button').click())
  expect(node.textContent).toContain('Données modifiées')
  expect(click).not.toHaveBeenCalled()
  expect(URL.createObjectURL).not.toHaveBeenCalled()
})
