import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const PLANNING = readFileSync('src/pages/Planning.jsx', 'utf8')
const DEBUT_HOOK_EXCEPTIONS = 'const exceptionsHoraires = useExceptionsHorairesPlanning('
const CALCUL_ALERTES = "const alertesDureePlanifiees = planningView === 'semaine'"

describe('Planning — ordre du calcul des alertes de durée', () => {
  it('initialise les exceptions horaires avant de résoudre les horaires de la semaine', () => {
    const calculAlertes = PLANNING.indexOf(CALCUL_ALERTES)

    // Certaines variantes de la page ne montent pas ces alertes.
    if (calculAlertes === -1) {
      expect(PLANNING).not.toContain('const alerteDureePlanifiee =')
      return
    }

    const hookExceptions = PLANNING.indexOf(DEBUT_HOOK_EXCEPTIONS)
    expect(hookExceptions).toBeGreaterThan(-1)
    expect(hookExceptions).toBeLessThan(calculAlertes)
  })
})
