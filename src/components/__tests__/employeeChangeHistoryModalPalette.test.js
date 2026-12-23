import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const CSS = readFileSync('src/components/EmployeeChangeHistoryModal.css', 'utf8')
const regle = (selecteur) => CSS.match(new RegExp(`${selecteur}\\s*\\{([^}]*)\\}`, 's'))?.[1] || ''

describe('palette du modal d’historique de la fiche', () => {
  it('reprend les jetons des cartes dans le modal, son déclencheur et Actualiser', () => {
    const modal = regle('\\.ech-modal')
    const ouverture = regle('\\.ech-bouton-ouverture')
    const actualiser = regle('\\.ech-actualiser')

    expect(modal).toContain('background: var(--charte-surface)')
    expect(modal).toContain('border: var(--charte-trait) solid var(--charte-encre)')
    expect(modal).toContain('color: var(--charte-encre)')
    expect(ouverture).toContain('background: var(--charte-surface)')
    expect(actualiser).toContain('background: var(--charte-surface)')
    expect(actualiser).toContain('color: var(--charte-encre)')
    expect(actualiser).toContain('border: var(--charte-trait) solid var(--charte-encre)')
    expect(CSS).toContain('background: var(--charte-surface2)')
    expect(CSS).toContain('.ech-actualiser:hover:not(:disabled)')
  })

  it('ne conserve pas l’ancienne palette ocre indépendante', () => {
    expect(CSS).not.toMatch(/#(?:b48a5a|8d6e52|fffaf5|f3e8dc)/i)
  })
})
