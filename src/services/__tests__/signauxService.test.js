import { beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc, from } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc, from } }))

import { lireSignaux, marquerSignalLu, reporterSignal, reactiverSignal, resoudreSignal } from '../signauxService'

describe('service de la file Signaux Radar', () => {
  beforeEach(() => { rpc.mockReset(); from.mockReset() })

  it('lit la file de travail via la RPC, avec filtres et limite bornée', async () => {
    rpc.mockResolvedValue({ data: [{ id: 'signal-1', read_at: null, delivery_status: [] }], error: null })
    const result = await lireSignaux({ entrepriseId: 'enterprise-1', famille: 'presence', severite: 'warning', limite: 999 })
    expect(rpc).toHaveBeenCalledWith('radar_signal_worklist_for_admin', {
      p_enterprise: 'enterprise-1', p_family: 'presence', p_severity: 'warning', p_limit: 200,
    })
    expect(result).toMatchObject({ ok: true, signaux: [{ id: 'signal-1' }] })
  })

  it('hydrate les signaux ciblant un salarié avec une fiche limitée à l’entreprise active', async () => {
    rpc.mockResolvedValue({ data: [{ id: 'signal-employee', target_type: 'employee', target_id: 'employee-1' }], error: null })
    const query = { eq: vi.fn(), in: vi.fn() }
    query.eq.mockReturnValue(query)
    query.in.mockResolvedValue({ data: [{ id: 'employee-1', first_name: 'Emma', last_name: 'Bayle', photo_url: '/photo.jpg' }], error: null })
    from.mockReturnValue({ select: vi.fn(() => query) })

    const result = await lireSignaux({ entrepriseId: 'enterprise-1' })

    expect(from).toHaveBeenCalledWith('employees')
    expect(query.eq).toHaveBeenCalledWith('enterprise_id', 'enterprise-1')
    expect(query.in).toHaveBeenCalledWith('id', ['employee-1'])
    expect(result.signaux[0]).toMatchObject({
      personne_concernee: { id: 'employee-1', first_name: 'Emma', photo_url: '/photo.jpg' },
      personne_status: 'available',
    })
  })

  it('ne transforme pas une erreur backend en liste vide rassurante', async () => {
    rpc.mockResolvedValue({ data: null, error: new Error('denied') })
    const result = await lireSignaux({ entrepriseId: 'enterprise-1' })
    expect(result.ok).toBe(false)
    expect(result.signaux).toEqual([])
    expect(result.motif).toMatch(/pas pu être lus/)
  })

  it('route les actions de lecture, report, réactivation et résolution vers leurs RPC contrôlées', async () => {
    rpc.mockResolvedValue({ data: null, error: null })
    const until = '2026-11-10T12:00:00.000Z'
    await marquerSignalLu('signal-1')
    expect(rpc).toHaveBeenLastCalledWith('radar_signal_set_personal_state', { p_signal: 'signal-1', p_action: 'read', p_snoozed_until: null })
    await reporterSignal('signal-1', until)
    expect(rpc).toHaveBeenLastCalledWith('radar_signal_set_personal_state', { p_signal: 'signal-1', p_action: 'snooze', p_snoozed_until: until })
    await reactiverSignal('signal-1')
    expect(rpc).toHaveBeenLastCalledWith('radar_signal_set_personal_state', { p_signal: 'signal-1', p_action: 'unsnooze', p_snoozed_until: null })
    await resoudreSignal('signal-1')
    expect(rpc).toHaveBeenLastCalledWith('radar_signal_resolve', { p_signal: 'signal-1' })
  })
})
