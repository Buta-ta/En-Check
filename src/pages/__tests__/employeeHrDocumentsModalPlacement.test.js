import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const employee360 = readFileSync(new URL('../Employee360.jsx', import.meta.url), 'utf8')

describe('coffre RH — placement dans la fiche employée', () => {
  it('remplace la carte du corps par le bouton du bandeau qui ouvre la modale', () => {
    expect(employee360).toContain('<FolderOpen size={14} /> Documents RH')
    expect(employee360).toContain('aria-haspopup="dialog"')
    expect(employee360).toMatch(/documentsRhOuvert && employee && \([\s\S]*?<EmployeeHrDocumentsHub/)
    expect(employee360).toContain('initialTab="documents"')
    expect(employee360).not.toContain('<EmployeeDocumentsSection')
    expect(employee360).not.toContain('<EmployeeProfileCorrectionAdminSection')
  })
})
