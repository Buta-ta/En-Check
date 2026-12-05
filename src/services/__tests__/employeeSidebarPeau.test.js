import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/components/employee/EmployeeDashboardLayout.css', 'utf8')

describe('Identité de la barre employé', () => {
  it('dessine deux traits inclinés sous le nom, avec un jeton de couleur', () => {
    expect(css).toMatch(/\.ed-entreprise strong::before,\s*\.ed-entreprise strong::after\s*\{[^}]*background:\s*var\(--charte-aplat\);[^}]*transform:\s*rotate\(-2deg\)/)
    expect(css).toMatch(/\.ed-entreprise strong::before\s*\{[^}]*width:\s*100%/)
    expect(css).toMatch(/\.ed-entreprise strong::after\s*\{[^}]*width:\s*85%/)
    expect(css).not.toMatch(/\.ed-marque\s*\{/)
  })
})
