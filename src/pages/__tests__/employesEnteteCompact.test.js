import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('../EmployesV3.css', import.meta.url), 'utf8')
const block = (selector) => css.slice(css.indexOf(selector)).split('}')[0]

describe('en-tête Employés — actions compactes', () => {
  it('applique le même gabarit compact aux trois actions et à la date', () => {
    const controls = block('.empv3-entete .ch-btn-pleine,')
    expect(controls).toContain('.empv3-entete .ch-btn-contour,')
    expect(controls).toContain('.empv3-entete .empv3-chip {')
    expect(controls).toContain('height: 36px;')
    expect(controls).toContain('min-height: 36px;')
    expect(controls).toContain('padding: 0 12px;')
    expect(controls).toContain('gap: 4px;')
    expect(controls).toContain('font-size: var(--charte-taille-bouton);')
  })

  it('autorise les actions à partager une ligne, sans empilement forcé', () => {
    const actions = block('.empv3-entete-actions {')
    expect(actions).toContain('flex-wrap: wrap;')
    expect(actions).not.toContain('flex-direction: column;')
    expect(css).toContain('.empv3-entete-principale .ch-btn-pleine { width: auto;')
    expect(css).not.toContain('.empv3-entete-principale .ch-btn-pleine { width: 100%;')
  })

  it('conserve les libellés et les actions métier de l’en-tête', () => {
    const page = readFileSync(new URL('../Employes.jsx', import.meta.url), 'utf8')
    expect(page).toContain('onClick={() => setHrVaultOpen(true)}')
    expect(page).toContain('onClick={exporterCsv}')
    expect(page).toContain('onClick={handleAdd}')
    expect(page).toContain('{jourEnClair}')
    expect(page).toContain('libellesEmploye(vocabulaire.mot).ajouter')
  })
})
