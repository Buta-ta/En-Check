import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const app = readFileSync(new URL('../../App.jsx', import.meta.url), 'utf8')
const employes = readFileSync(new URL('../Employes.jsx', import.meta.url), 'utf8')

describe('coffre RH entreprise — ouverture en modale depuis Employés', () => {
  it('déclare le coffre comme une route enfant de la page Employés', () => {
    expect(app).toMatch(/<Route path="\/employes" element=\{[\s\S]*?<Employes \/>[\s\S]*?<Route path="coffre-rh" element=\{<EmployeeHrDocumentsHub \/>\} \/>/)
    expect(employes).toContain('<Outlet />')
    // L'entrée principale ouvre le modal retenu ; la gestion avancée
    // conserve sa route et ses actions groupées sans deuxième libellé identique.
    expect(employes).toContain('<FolderOpen size={13} aria-hidden="true" /> Gestion documentaire')
    expect(employes).toContain('<EnterpriseHrVaultModal')
    expect(employes).toContain('onClick={() => setHrVaultOpen(true)}')
  })
})
