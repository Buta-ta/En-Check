import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const app = readFileSync(new URL('../../App.jsx', import.meta.url), 'utf8')
const employes = readFileSync(new URL('../Employes.jsx', import.meta.url), 'utf8')

describe('coffre RH entreprise — ouverture en modale depuis Employés', () => {
  it('déclare le coffre comme une route enfant de la page Employés', () => {
    expect(app).toMatch(/<Route path="\/employes" element=\{[\s\S]*?<Employes \/>[\s\S]*?<Route path="coffre-rh" element=\{<EmployeeHrDocumentsHub \/>\} \/>/)
    expect(employes).toContain('<Outlet />')
    // Un seul accès documentaire : ne pas réintroduire le doublon rejeté.
    expect(employes).not.toContain('Gestion documentaire')
    expect(employes).not.toContain('navigate(`/employes/coffre-rh')
    expect(employes).toContain('<EnterpriseHrVaultModal')
    expect(employes).toContain('onClick={() => setHrVaultOpen(true)}')
  })
})
