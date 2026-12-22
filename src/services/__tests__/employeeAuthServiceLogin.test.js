import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
  select: vi.fn(),
  eq: vi.fn(),
  maybeSingle: vi.fn(),
}))

vi.mock('../../lib/supabase', () => ({
  supabaseEmployee: {
    auth: {
      signInWithPassword: (...args) => mocks.signInWithPassword(...args),
      signOut: (...args) => mocks.signOut(...args),
    },
  },
}))

vi.mock('../../lib/db', () => ({
  db: () => ({
    from: () => ({
      select: (projection) => {
        mocks.select(projection)
        const query = {
          eq: (...args) => {
            mocks.eq(...args)
            return query
          },
          maybeSingle: (...args) => mocks.maybeSingle(...args),
        }
        return query
      },
    }),
  }),
}))

import EmployeeAuthService from '../employeeAuthService'

const TECHNICAL_READ_ERROR = {
  message: "Could not embed because more than one relationship was found for 'employees' and 'enterprises'",
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.signInWithPassword.mockResolvedValue({
    data: { user: { id: 'auth-employee-1' } },
    error: null,
  })
  mocks.signOut.mockResolvedValue({ error: null })
  mocks.maybeSingle.mockResolvedValue({ data: null, error: TECHNICAL_READ_ERROR })
})

afterEach(() => vi.restoreAllMocks())

describe('connexion employé avec un compte Supabase', () => {
  it('qualifie le lien entreprise et ne présente pas une erreur SQL comme une fiche absente', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await EmployeeAuthService._loginWithSupabaseAccount(
      'employee@example.test',
      'secret',
      'ENN-0001',
    )

    expect(mocks.select).toHaveBeenCalledOnce()
    expect(mocks.select.mock.calls[0][0]).toContain(
      'enterprises!employees_enterprise_id_fkey(',
    )
    expect(mocks.eq).toHaveBeenCalledWith('user_id', 'auth-employee-1')
    expect(result).toEqual({
      success: false,
      error: 'Impossible de charger votre fiche employé. Réessayez plus tard ou contactez votre administrateur.',
    })
    expect(mocks.signOut).toHaveBeenCalledOnce()
  })

  it('réserve le message « fiche introuvable » au cas où la requête ne retourne aucune ligne', async () => {
    mocks.maybeSingle.mockResolvedValue({ data: null, error: null })
    vi.spyOn(console, 'error').mockImplementation(() => {})

    const result = await EmployeeAuthService._loginWithSupabaseAccount(
      'employee@example.test',
      'secret',
      'ENN-0001',
    )

    expect(result).toEqual({
      success: false,
      error: 'Votre fiche employé est introuvable. Contactez votre administrateur.',
    })
  })
})
