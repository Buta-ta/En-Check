import { afterEach, describe, expect, it, vi } from 'vitest'
import { enregistrerCouleurCaseDatee } from '../couleurCasePlanning'

const employeeId = 'employee-1'
const date = '2026-11-24'
afterEach(() => vi.restoreAllMocks())

function fauxClient({ ligne, erreurLecture = null, erreurEcriture = null, resultatEcriture = { employee_id: employeeId } } = {}) {
  const payloads = []
  const selections = []
  const from = vi.fn(() => {
    let ecriture = false
    const query = {
      select: vi.fn((colonnes) => { selections.push(colonnes); return query }),
      update: vi.fn((payload) => { ecriture = true; payloads.push(payload); return query }),
      eq: vi.fn(() => query),
      maybeSingle: vi.fn(async () => ecriture
        ? { data: resultatEcriture, error: erreurEcriture }
        : { data: ligne, error: erreurLecture }),
    }
    return query
  })
  return { from, payloads, selections }
}

describe('couleur d’une case de planning', () => {
  it('fusionne uniquement la date ciblée dans la carte partagée', async () => {
    const client = fauxClient({ ligne: {
      employee_id: employeeId,
      custom_day_colors: { '2026-11-23': '#123456', '2026-11-25': '#654321' },
    } })
    const resultat = await enregistrerCouleurCaseDatee(client, {
      employeeId, date, color: '#D97706', ligne: { employee_id: employeeId, is_active: true },
    })

    expect(resultat).toEqual({
      ok: true,
      partagee: true,
      carte: { '2026-11-23': '#123456', [date]: '#D97706', '2026-11-25': '#654321' },
    })
    expect(client.payloads).toHaveLength(1)
    expect(client.payloads[0]).toMatchObject({ custom_day_colors: resultat.carte })
    expect(Object.keys(client.payloads[0]).sort()).toEqual(['custom_day_colors', 'updated_at'])
    expect(client.selections).toEqual(['employee_id, custom_day_colors', 'employee_id'])
  })

  it('retire seulement la couleur de cette date pour reprendre l’héritage', async () => {
    const client = fauxClient({ ligne: {
      employee_id: employeeId,
      custom_day_colors: { [date]: '#D97706', '2026-11-25': '#654321' },
    } })
    const resultat = await enregistrerCouleurCaseDatee(client, {
      employeeId, date, color: null, ligne: { employee_id: employeeId, is_active: true },
    })

    expect(resultat.carte).toEqual({ '2026-11-25': '#654321' })
    expect(client.payloads[0].custom_day_colors).toEqual({ '2026-11-25': '#654321' })
  })

  it('ne crée pas d’affectation récurrente quand aucune ligne active existe', async () => {
    const client = { from: vi.fn() }
    const resultat = await enregistrerCouleurCaseDatee(client, {
      employeeId, date, color: '#D97706', ligne: null,
    })

    expect(resultat).toEqual({ ok: true, partagee: false, carte: null })
    expect(client.from).not.toHaveBeenCalled()
  })

  it('refuse une carte illisible au lieu de supprimer les couleurs des autres jours', async () => {
    const client = fauxClient({ ligne: {
      employee_id: employeeId,
      custom_day_colors: { [date]: '#D97706', '2026-11-25': 'not-a-color' },
    } })
    const resultat = await enregistrerCouleurCaseDatee(client, {
      employeeId, date, color: '#10B981', ligne: { employee_id: employeeId, is_active: true },
    })

    expect(resultat.ok).toBe(false)
    expect(resultat.message).toContain('Une autre case porte une couleur illisible')
    expect(client.payloads).toHaveLength(0)
  })

  it('ne modifie rien si la lecture partagée échoue', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const client = fauxClient({ erreurLecture: { code: '42501' } })
    const resultat = await enregistrerCouleurCaseDatee(client, {
      employeeId, date, color: '#D97706', ligne: { employee_id: employeeId, is_active: true },
    })

    expect(resultat.ok).toBe(false)
    expect(resultat.message).toContain('code 42501')
    expect(client.payloads).toHaveLength(0)
  })

  it('conserve l’état local inchangé quand la base refuse la couleur', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const client = fauxClient({
      ligne: { employee_id: employeeId, custom_day_colors: {} },
      erreurEcriture: { code: '42501' },
    })
    const resultat = await enregistrerCouleurCaseDatee(client, {
      employeeId, date, color: '#D97706', ligne: { employee_id: employeeId, is_active: true },
    })

    expect(resultat.ok).toBe(false)
    expect(resultat.message).toContain('code 42501')
    expect(client.payloads).toHaveLength(1)
  })

  it('ne confirme pas un update sans ligne correspondante', async () => {
    const client = fauxClient({ ligne: { employee_id: employeeId, custom_day_colors: {} }, resultatEcriture: null })
    const resultat = await enregistrerCouleurCaseDatee(client, {
      employeeId, date, color: '#D97706', ligne: { employee_id: employeeId, is_active: true },
    })

    expect(resultat.ok).toBe(false)
    expect(client.payloads).toHaveLength(1)
  })
})
