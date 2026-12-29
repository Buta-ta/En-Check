// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ReglageGeneralRetraiteEntreprise from '../../components/ReglageGeneralRetraiteEntreprise'

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), maybeSingle: vi.fn(), upsert: vi.fn() }))
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ theme: 'clair' }) }))
vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: mocks.rpc,
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: mocks.maybeSingle }) }),
      upsert: mocks.upsert,
    }),
  },
}))

let host, root
const button = (text) => [...host.querySelectorAll('button')].find((node) => node.textContent.includes(text) || node.getAttribute('aria-label') === text)
const click = (node) => act(async () => node.click())

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mocks.rpc.mockReset().mockImplementation((name) => name === 'radar_notification_preferences_lire'
    ? Promise.resolve({ data: [], error: null })
    : Promise.resolve({ data: [
      { signal_code: 'absence_non_declaree', label: 'Absence non déclarée', description: 'Journée sans pointage.', family: 'presence', configuration_mode: 'general_toggle', can_toggle: true, enabled: true, country_code: 'BJ' },
      { signal_code: 'echeance_retraite', label: 'Rappel retraite', description: 'Réglages retraite.', family: 'rh', configuration_mode: 'existing_page', configuration_route: '/mon-entreprise', can_toggle: false, enabled: true, country_code: 'BJ' },
      { signal_code: 'echeance_contrat', label: 'Date de fin de contrat à vérifier', description: 'Date de fin enregistrée dans la fiche salarié à moins de 30 jours.', family: 'rh', configuration_mode: 'general_toggle', can_toggle: true, enabled: true, country_code: 'BJ' },
    ], error: null }))
  mocks.maybeSingle.mockResolvedValue({ data: { enabled: true, lead_months: [3,6,12], notify_employee: false }, error: null })
  mocks.upsert.mockResolvedValue({ error: null })
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})

afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks() })

describe('modal Réglage général — alertes', () => {
  it('ouvre directement les réglages retraite quand la navigation le demande', async () => {
    await act(async () => root.render(<ReglageGeneralRetraiteEntreprise enterpriseId="ent-1" adminId="admin-1" countryCode="BJ" ouvrirInitialement />))
    expect(host.querySelector('[role="dialog"]')?.textContent).toContain('Réglage général · retraite & alertes')
  })

  it('montre les alertes dans le même modal, conserve les réglages existants sans doublon et sauvegarde une bascule', async () => {
    await act(async () => root.render(<ReglageGeneralRetraiteEntreprise enterpriseId="ent-1" adminId="admin-1" countryCode="BJ"/>))
    await click(button('Réglage général'))
    await act(async () => {})
    expect(host.textContent).toContain('Réglage général · retraite & alertes')
    expect(host.textContent).toContain('Autres règles générales')
    expect(host.textContent).toContain('Rappel retraite')
    const goToRetirement = host.querySelector('.rag-action')
    expect(goToRetirement?.textContent).toContain('Ouvrir le réglage')
    expect(goToRetirement?.getAttribute('href')).toBe('/mon-entreprise?ouvrir=reglage-retraite')
    const toggle = host.querySelector('.rag-row input[type="checkbox"]')
    await act(async () => toggle.click())
    expect(mocks.rpc).toHaveBeenCalledWith('radar_alerte_activation_definir', { p_entreprise: 'ent-1', p_code: 'absence_non_declaree', p_enabled: false })
    expect(toggle.checked).toBe(false)
  })

  it('permet à l’administrateur connecté de choisir un canal pour une alerte précise', async () => {
    await act(async () => root.render(<ReglageGeneralRetraiteEntreprise enterpriseId="ent-1" adminId="admin-1" countryCode="BJ"/>))
    await click(button('Réglage général'))
    await act(async () => {})
    expect(host.textContent).toContain('Notifications email & push')
    expect(host.textContent).toContain('votre compte pour l’entreprise sélectionnée')

    const emailToggle = host.querySelector('[aria-label="Recevoir par email : Date de fin de contrat à vérifier"]')
    expect(emailToggle).not.toBeNull()
    await act(async () => emailToggle.click())
    expect(mocks.rpc).toHaveBeenCalledWith('radar_notification_preference_set', {
      p_enterprise: 'ent-1',
      p_signal_code: 'echeance_contrat',
      p_email_enabled: true,
      p_push_enabled: false,
      p_sound_enabled: false,
      p_daily_digest_enabled: false,
      p_digest_hour: 8,
    })
    expect(host.textContent).toContain('Préférence enregistrée pour « Date de fin de contrat à vérifier » sur votre compte.')
  })
})
