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
    expect(controls).toContain('padding: 0 8px;')
    expect(controls).toContain('gap: 4px;')
    expect(controls).toContain('font-size: var(--charte-taille-bouton);')
  })

  it('garde les groupes compacts dans la colonne droite', () => {
    const actions = block('.empv3-entete-actions {')
    expect(actions).toContain('flex-wrap: wrap;')
    expect(actions).toContain('align-items: flex-end;')
    expect(block('.empv3-entete-chips {')).toContain('flex-wrap: wrap;')
    expect(css).toContain('.empv3-entete-principale .ch-btn-pleine { width: auto;')
    expect(css).not.toContain('.empv3-entete-principale .ch-btn-pleine { width: 100%;')
  })

  it('réserve trois zones alignées sans remettre la pancarte au-dessus à 1180 px', () => {
    const body = block('.empv3-entete-corps {')
    expect(body).toContain('display: grid;')
    expect(body).toContain('grid-template-columns: minmax(0, 1fr) 104px minmax(0, 1fr);')
    expect(body).toContain('align-items: center;')
    const sign = block('.empv3-entete-pancarte {')
    expect(sign).toContain('top: 50%;')
    expect(sign).toContain('left: 50%;')
    expect(css).not.toMatch(/\.empv3-entete-pancarte\s*\{[^}]*position: static/)
    expect(css).toContain('@container (max-width: 480px)')
  })

  it('annule la direction colonne des contacts sans étirer leurs liens', () => {
    const contacts = css.slice(css.lastIndexOf('.empv3-d-contacts {')).split('}')[0]
    expect(contacts).toContain('flex-direction: row;')
    expect(contacts).toContain('align-items: center;')
    const link = css.slice(css.lastIndexOf('.empv3-d-action {')).split('}')[0]
    expect(link).toContain('flex: 0 0 auto;')
    expect(link).toContain('width: auto;')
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
