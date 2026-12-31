// La page Contrats doit passer l'entreprise à la barre latérale : sans elle,
// la bande d'entreprise du rail (logo) n'est pas affichée. Les autres pages
// (Employee360, Absences…) le font déjà.
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

const SOURCE = fs.readFileSync(path.resolve(import.meta.dirname, '../../pages/Contrats.jsx'), 'utf8')

describe('Contrats — la barre latérale reçoit l’entreprise', () => {
  it('chaque barre latérale de la page reçoit entreprises et entrepriseActive', () => {
    const barres = SOURCE.match(/<SidebarUnique[\s\S]*?\/>/g) || []
    expect(barres.length).toBeGreaterThanOrEqual(2)
    for (const barre of barres) {
      expect(barre).toContain('entreprises={entreprise ? [entreprise] : []}')
      expect(barre).toContain('entrepriseActive={entreprise}')
    }
  })
})
