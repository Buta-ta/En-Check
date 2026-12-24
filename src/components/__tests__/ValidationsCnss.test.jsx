// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mock = vi.hoisted(() => ({ rpc: vi.fn(), history: [], readError: false }))
vi.mock('../../lib/supabase', () => ({ supabase: {
  rpc: (...args) => mock.rpc(...args),
  from: () => {
    let apres = null
    const q = { select: () => q, eq: () => q, gte: () => q, lte: () => q, order: () => q, limit: () => q, gt: (_, v) => { apres = v; return q },
      then: resolve => resolve(mock.readError ? { data: null, error: new Error('non disponible') } : { data: mock.history.filter(v => !apres || v.id > apres), error: null }) }
    return q
  },
} }))
import ValidationsCnss from '../ValidationsCnss'

const salary = { id: 's', first_name: 'Awa', last_name: 'TEST' }
const slip = { id: 'r', employee_id: 's', enterprise_id: 'e', slip_number: 'FP-2', period_start: '2026-11-01', period_end: '2026-11-30', is_deleted: false, is_rectification: true, status: 'sent', sent_at: '2026-12-01', version: 2, gross_salary: 220000, worked_days: 22, worked_hours: 160 }
let node, root
function change(el, value) {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value)
  el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
}
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mock.history = []; mock.readError = false; mock.rpc.mockReset()
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  await act(async () => root.render(<ValidationsCnss entrepriseId="e" debut="2026-11-01" fin="2026-11-30" salaries={[salary]} bulletins={[slip]} />))
})
afterEach(async () => { await act(async () => root.unmount()); node.remove() })

describe('validation CNSS humaine', () => {
  it('cible le salarié et le champ demandé sans choisir arbitrairement entre deux bulletins', async () => {
    const selection = { employeeId: 's', nature: 'heures' }
    await act(async () => root.render(<ValidationsCnss key="cible" entrepriseId="e" debut="2026-11-01" fin="2026-11-30" salaries={[salary]} bulletins={[slip]} selection={selection} />))
    expect(node.querySelectorAll('select')[0].value).toBe('heures')
    expect(node.querySelectorAll('select')[1].value).toBe('r')
    await act(async () => root.render(<ValidationsCnss key="ambigu" entrepriseId="e" debut="2026-11-01" fin="2026-11-30" salaries={[salary]} bulletins={[slip, { ...slip, id: 'r2' }]} selection={selection} />))
    expect(node.querySelectorAll('select')[1].value).toBe('')
    expect(node.textContent).toContain('Plusieurs bulletins sont possibles')
  })
  it('présélectionne le bulletin retenu sans choisir une autre version et suggère uniquement les gains reconnus', async () => {
    const gains = [{ code: 'base_salary', source: 'profile', amount: 90 }, { code: 'inconnu', source: 'import', amount: 10 }]
    const actuel = { ...slip, id: 'rect', is_rectification: true, details: { earnings: gains } }
    const precedent = { ...slip, id: 'ancien', is_rectification: false }
    await act(async () => root.render(<ValidationsCnss key="selection-confirmee" entrepriseId="e" debut="2026-11-01" fin="2026-11-30" salaries={[salary]} bulletins={[precedent, actuel]} selection={{ employeeId: 's', nature: 'gains', bulletinId: 'rect', mode: 'assiste' }} />))
    expect(node.querySelectorAll('select')[1].value).toBe('rect')
    expect(node.querySelectorAll('select')[2].value).toBe('brut')
    expect(node.querySelectorAll('select')[3].value).toBe('')
    expect(node.querySelector('button[type=submit]').disabled).toBe(true)
    expect(gains[0]).not.toHaveProperty('cnss_rubrique')
  })
  it('reprend le classement validé du bulletin avant les suggestions automatiques', async () => {
    const gains = [{ code: 'base_salary', source: 'profile', amount: 220000 }]
    const b = { ...slip, details: { earnings: gains, profile: { salary_type: 'monthly' } } }
    mock.history = [{ id: 'v1', enterprise_id: 'e', employee_id: 's', bulletin_id: 'r', periode_debut: b.period_start, periode_fin: b.period_end, nature: 'gains', numero_ordre: 1, source: 'Registre signé', auteur_id: 'a', bulletin_version: b.version, bulletin_brut: b.gross_salary, bulletin_jours: b.worked_days, bulletin_heures: b.worked_hours, bulletin_gains: gains, bulletin_type: 'monthly', bulletin_remise: b.sent_at, confirmation_employeur: true, valeur_gains: [{ rubrique: 'autres', periodes: [] }] }]
    await act(async () => root.render(<ValidationsCnss key="gains-confirme" entrepriseId="e" debut="2026-11-01" fin="2026-11-30" salaries={[salary]} bulletins={[b]} selection={{ employeeId: 's', nature: 'gains', bulletinId: 'r', mode: 'assiste' }} />))
    expect(node.querySelectorAll('select')[2].value).toBe('autres')
    expect(gains[0]).not.toHaveProperty('cnss_rubrique')
  })
  it('affiche la donnée conservée comme piste sans la valider automatiquement', async () => {
    const b = { ...slip, worked_days: 0, details: { sources: { encheck: { workedDays: 8 } } } }
    await act(async () => root.render(<ValidationsCnss key="jours-source" entrepriseId="e" debut="2026-11-01" fin="2026-11-30" salaries={[salary]} bulletins={[b]} selection={{ employeeId: 's', nature: 'jours', bulletinId: 'r', mode: 'assiste' }} />))
    expect(node.textContent).toContain('8 jours')
    expect(node.textContent).toContain('ne prouve pas à elle seule')
    await act(async () => [...node.querySelectorAll('button')].find(x => x.textContent.includes('Reprendre pour vérification')).click())
    expect(node.querySelector('input[type=number]').value).toBe('8')
    expect(node.querySelector('button[type=submit]').disabled).toBe(true)
    expect(mock.rpc).not.toHaveBeenCalled()
  })
  it('enregistre explicitement la rectification et ses valeurs observées sans débloquer l’export', async () => {
    mock.rpc.mockResolvedValue({ data: 'validation-id', error: null })
    await act(async () => change(node.querySelectorAll('select')[1], 'r'))
    await act(async () => change(node.querySelector('input[type=text]'), 'Registre vérifié'))
    await act(async () => node.querySelector('input[type=checkbox]').click())
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mock.rpc).toHaveBeenCalledWith('encheck_cnss_enregistrer_validation', expect.objectContaining({
      p_bulletin: 'r', p_nature: 'rectification', p_valeur: null, p_source: 'Registre vérifié',
      p_version_attendue: 2, p_brut_attendu: 220000, p_jours_attendus: 22, p_heures_attendues: 160,
    }))
    expect(node.textContent).toContain('La déclaration certifiée reste bloquée')
  })
  it('refuse une quantité vide et conserve la distinction avec zéro', async () => {
    mock.rpc.mockResolvedValue({ data: 'validation-id', error: null })
    await act(async () => change(node.querySelectorAll('select')[0], 'heures'))
    await act(async () => change(node.querySelectorAll('select')[1], 'r'))
    await act(async () => change(node.querySelector('input[type=text]'), 'Registre signé'))
    await act(async () => node.querySelector('input[type=checkbox]').click())
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mock.rpc).not.toHaveBeenCalled()
    await act(async () => change(node.querySelector('input[type=number]'), '0'))
    expect(node.textContent).toContain('Valeur du bulletin : 160 heures')
    expect(node.querySelector('button[type=submit]').disabled).toBe(true)
    await act(async () => node.querySelector('[role=alert] input[type=checkbox]').click())
    await act(async () => [...node.querySelectorAll('form input[type=checkbox]')].at(-1).click())
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mock.rpc).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ p_nature: 'heures', p_valeur: 0, p_confirmation_employeur: true }))
  })
  it('enregistre un type de paie historique confirmé avec sa source', async () => {
    mock.rpc.mockResolvedValue({ data: 'validation-id', error: null })
    await act(async () => change(node.querySelectorAll('select')[0], 'profil'))
    await act(async () => change(node.querySelectorAll('select')[1], 'r'))
    await act(async () => change(node.querySelectorAll('select')[2], 'daily'))
    await act(async () => change(node.querySelector('input[type=text]'), 'Contrat signé'))
    await act(async () => node.querySelector('input[type=checkbox]').click())
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mock.rpc).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ p_nature: 'profil', p_valeur: null, p_valeur_texte: 'daily', p_source: 'Contrat signé' }))
  })
  it('présente l’auteur, le bulletin et la source dans l’historique', async () => {
    mock.history = [{ id: 'v1', bulletin_id: 'r', nature: 'heures', valeur: 152, source: 'Registre signé', auteur_id: 'admin1', cree_le: '2026-12-01' }]
    await act(async () => root.render(<ValidationsCnss key="relecture" entrepriseId="e" debut="2026-11-01" fin="2026-11-30" salaries={[salary]} bulletins={[slip]} />))
    expect(node.textContent).toContain('Awa TEST — FP-2')
    expect(node.textContent).toContain('Valeur : 152')
    expect(node.textContent).toContain('Source : Registre signé · Auteur enregistré')
    expect(node.textContent).toContain('Identifiant auteur : admin1')
  })
  it('ne prétend pas avoir enregistré après une erreur et demande de relire l’historique', async () => {
    mock.rpc.mockResolvedValue({ data: null, error: new Error('perte réseau') })
    await act(async () => change(node.querySelectorAll('select')[1], 'r'))
    await act(async () => change(node.querySelector('input[type=text]'), 'Registre signé'))
    await act(async () => node.querySelector('input[type=checkbox]').click())
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(node.textContent).toContain('Relisez l’historique')
    expect(node.textContent).not.toContain('Validation enregistrée')
  })
  it('bloque les doubles soumissions synchrones tant que la première est en cours', async () => {
    let terminer
    mock.rpc.mockReturnValue(new Promise(resolve => { terminer = resolve }))
    await act(async () => change(node.querySelectorAll('select')[1], 'r'))
    await act(async () => change(node.querySelector('input[type=text]'), 'Registre signé'))
    await act(async () => node.querySelector('input[type=checkbox]').click())
    await act(async () => {
      const form = node.querySelector('form')
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(mock.rpc).toHaveBeenCalledTimes(1)
    await act(async () => terminer({ data: 'validation-id', error: null }))
  })
  it('exige une relecture après réponse ambiguë et bloque si la lecture échoue', async () => {
    mock.rpc.mockImplementation(async () => { mock.readError = true; return { data: null, error: new Error('réseau') } })
    await act(async () => change(node.querySelectorAll('select')[1], 'r'))
    await act(async () => change(node.querySelector('input[type=text]'), 'Registre signé'))
    await act(async () => node.querySelector('input[type=checkbox]').click())
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(node.textContent).toContain('Historique indisponible')
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mock.rpc).toHaveBeenCalledTimes(1)
    mock.readError = false
    await act(async () => [...node.querySelectorAll('button')].find(b => b.textContent === 'Relire l’historique').click())
    expect(node.textContent).toContain('J’ai relu l’historique')
    expect(node.querySelector('button[type=submit]').disabled).toBe(true)
    await act(async () => [...node.querySelectorAll('input[type=checkbox]')].at(-1).click())
    expect(node.querySelector('button[type=submit]').disabled).toBe(true) // nouvelle confirmation métier aussi
    await act(async () => node.querySelector('form input[type=checkbox]').click())
    expect(node.querySelector('button[type=submit]').disabled).toBe(false)
  })

  it('fait reconfirmer une régularisation si la source change même puis revient en arrière', async () => {
    await act(async () => change(node.querySelectorAll('select')[0], 'heures'))
    await act(async () => change(node.querySelectorAll('select')[1], 'r'))
    await act(async () => change(node.querySelector('input[type=text]'), 'Registre signé'))
    await act(async () => change(node.querySelector('input[type=number]'), '152'))
    await act(async () => node.querySelector('[role=alert] input').click())
    expect(node.querySelector('[role=alert] input').checked).toBe(true)
    await act(async () => change(node.querySelector('input[type=text]'), 'Autre source'))
    await act(async () => change(node.querySelector('input[type=text]'), 'Registre signé'))
    expect(node.querySelector('[role=alert] input').checked).toBe(false)
  })

  it('enregistre le classement historique confirmé sans modifier les gains du bulletin', async () => {
    const gains = [{ label: 'Salaire', amount: 90 }, { label: 'Prime', amount: 10 }]
    mock.rpc.mockResolvedValue({ data: 'validation-id', error: null })
    await act(async () => root.render(<ValidationsCnss key="gains" entrepriseId="e" debut="2026-11-01" fin="2026-11-30" salaries={[salary]} bulletins={[{ ...slip, details: { earnings: gains, profile: { salary_type: 'monthly' } } }]} />))
    await act(async () => change(node.querySelectorAll('select')[0], 'gains'))
    await act(async () => change(node.querySelectorAll('select')[1], 'r'))
    await act(async () => change(node.querySelectorAll('select')[2], 'brut'))
    await act(async () => change(node.querySelectorAll('select')[3], 'autres'))
    await act(async () => change(node.querySelector('input[type=text]'), 'Registre signé'))
    await act(async () => node.querySelector('form input[type=checkbox]').click())
    await act(async () => node.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(mock.rpc).toHaveBeenCalledWith('encheck_cnss_enregistrer_validation', expect.objectContaining({
      p_nature: 'gains', p_confirmation_employeur: true,
      p_gains_classes: [{ rubrique: 'brut', periodes: [] }, { rubrique: 'autres', periodes: [] }],
      p_gains_attendus: gains,
    }))
    expect(gains[1]).not.toHaveProperty('cnss_rubrique')
  })

})
