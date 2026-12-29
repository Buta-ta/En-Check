// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { rpc, from, loadRetardContext, getHolidaysForRange } = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  loadRetardContext: vi.fn(),
  getHolidaysForRange: vi.fn(),
}))

vi.mock('../../lib/supabase', () => ({
  supabase: { rpc, from, auth: { getSession: async () => ({ data: { session: null } }) } },
}))
vi.mock('../../services/notificationRetardContext', () => ({
  loadNotificationRetardContext: loadRetardContext,
}))
vi.mock('../../services/holidayService', () => ({
  default: {
    getHolidaysForRange,
    buildHolidaySet: (holidays) => new Set(holidays.map((holiday) => holiday.date)),
  },
}))

import useNotifications from '../useNotifications'

let host
let root
let lignesRetards
const enterpriseId = 'entreprise-test'
const employee = { id: 'employe-test', enterprise_id: enterpriseId }

function Ecran({ admin = { id: 'admin-test', role: 'admin', enterprise_id: enterpriseId } }) {
  const etat = useNotifications(admin)
  return <div>{etat.notifications.map((notification) => <p key={notification.key}>{notification.title}</p>)}<span>{etat.loading ? 'chargement' : 'terminé'}</span></div>
}

const query = (data = []) => {
  const result = { data, error: null }
  const builder = {
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  }
  for (const method of ['select', 'eq', 'in', 'is', 'gte', 'lte', 'lt', 'order', 'limit']) {
    builder[method] = () => builder
  }
  return builder
}

const ligneRetard = (overrides = {}) => ({
  enterprise_id: enterpriseId,
  employe_id: employee.id,
  prenom: 'Test',
  nom: 'Employé',
  matricule: 'T-01',
  entreprise_nom: 'Entreprise test',
  jour: '2026-12-29',
  pointage_id: 'pointage-test',
  heure_arrivee: '09:00',
  heure_prevue: '08:00',
  tolerance_minutes: 15,
  retard_minutes: 60,
  est_retard: true,
  grille_source: 'custom',
  motif_exclusion: null,
  ...overrides,
})

const rendre = async (admin) => act(async () => root.render(<Ecran admin={admin} />))

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  localStorage.clear()
  sessionStorage.clear()
  lignesRetards = []
  rpc.mockReset().mockImplementation((nom) => {
    if (nom === 'encheck_retards_plage') {
      const builder = {
        order: () => builder,
        range: async () => ({ data: lignesRetards, error: null }),
      }
      return builder
    }
    return Promise.resolve({ data: nom === 'encheck_alertes_lister' ? [] : null, error: null })
  })
  from.mockReset().mockImplementation((table) => query(table === 'employees' ? [employee] : []))
  loadRetardContext.mockReset().mockResolvedValue({
    employees: [employee],
    employeeSchedulesMap: {},
    defaultScheduleByEnterprise: {},
    timezones: { [enterpriseId]: 'Africa/Porto-Novo' },
  })
  getHolidaysForRange.mockReset().mockResolvedValue([])
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.useRealTimers()
})

describe('résumé des retards dans la cloche', () => {
  it('prend la date locale de l’entreprise après minuit, pas le jour UTC précédent', async () => {
    // 23:44 UTC le 28 décembre = 00:44 le 29 à Porto-Novo.
    vi.setSystemTime(new Date('2026-12-28T23:44:00.000Z'))
    await rendre()

    expect(rpc).toHaveBeenCalledWith('encheck_retards_plage', {
      p_enterprise: enterpriseId,
      p_du: '2026-12-29',
      p_au: '2026-12-29',
    })
    expect(getHolidaysForRange).toHaveBeenCalledWith(
      enterpriseId,
      '2026-12-29',
      '2026-12-29',
      { strict: true },
    )
    expect(host.textContent).not.toContain('retard aujourd’hui')
  })

  it('suit les exclusions du calcul Retards pour un jour non travaillé', async () => {
    vi.setSystemTime(new Date('2026-12-28T12:00:00.000Z'))
    lignesRetards = [ligneRetard({
      jour: '2026-12-28',
      est_retard: false,
      retard_minutes: 323,
      motif_exclusion: 'jour_non_ouvre',
    })]

    await rendre()

    expect(rpc).toHaveBeenCalledWith('encheck_retards_plage', {
      p_enterprise: enterpriseId,
      p_du: '2026-12-28',
      p_au: '2026-12-28',
    })
    expect(host.textContent).not.toContain('retard aujourd’hui')
  })

  it('conserve le résumé quand la RPC confirme un retard pour la journée locale', async () => {
    vi.setSystemTime(new Date('2026-12-29T12:00:00.000Z'))
    lignesRetards = [ligneRetard()]

    await rendre()

    expect(host.textContent).toContain("1 retard aujourd'hui")
  })

  it('utilise l’entreprise sélectionnée par le super-admin, pas son ancienne entreprise_id', async () => {
    vi.setSystemTime(new Date('2026-12-28T23:44:00.000Z'))
    await rendre({
      id: 'admin-test',
      role: 'super_admin',
      enterprise_id: 'ancienne-entreprise',
      selectedEnterprise: { id: enterpriseId },
    })

    expect(rpc).toHaveBeenCalledWith('encheck_retards_plage', {
      p_enterprise: enterpriseId,
      p_du: '2026-12-29',
      p_au: '2026-12-29',
    })
    expect(getHolidaysForRange).toHaveBeenCalledWith(
      enterpriseId,
      '2026-12-29',
      '2026-12-29',
      { strict: true },
    )
  })

  it('garde la portée globale du super-admin sans sélection', async () => {
    vi.setSystemTime(new Date('2026-12-28T23:44:00.000Z'))
    const autreEmployee = { id: 'employe-autre', enterprise_id: 'autre-entreprise' }
    from.mockReset().mockImplementation((table) => query(
      table === 'employees' ? [employee, autreEmployee] : [],
    ))
    loadRetardContext.mockResolvedValue({
      employees: [employee, autreEmployee],
      employeeSchedulesMap: {},
      defaultScheduleByEnterprise: {},
      timezones: {
        [enterpriseId]: 'Africa/Porto-Novo',
        'autre-entreprise': 'America/New_York',
      },
    })
    lignesRetards = [ligneRetard({ jour: '2026-12-28' })]

    await rendre({
      id: 'admin-test',
      role: 'super_admin',
      enterprise_id: 'ancienne-entreprise',
      selectedEnterprise: null,
    })

    expect(rpc).toHaveBeenCalledWith('encheck_retards_plage', {
      p_enterprise: null,
      p_du: '2026-12-28',
      p_au: '2026-12-28',
    })
    expect(getHolidaysForRange).toHaveBeenCalledWith(
      enterpriseId,
      '2026-12-28',
      '2026-12-28',
      { strict: true },
    )
    expect(getHolidaysForRange).toHaveBeenCalledWith(
      'autre-entreprise',
      '2026-12-28',
      '2026-12-28',
      { strict: true },
    )
    expect(host.textContent).toContain("1 retard aujourd'hui")
  })
})
