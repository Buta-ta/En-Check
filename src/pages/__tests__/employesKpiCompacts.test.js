import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('../EmployesV3.css', import.meta.url), 'utf8')
const page = readFileSync(new URL('../Employes.jsx', import.meta.url), 'utf8')
const rule = (selector) => css.slice(css.lastIndexOf(selector)).split('}')[0]

describe('KPI Employés — gabarit compact local', () => {
  it('isole les quatre KPI du planning et des fiches employés', () => {
    const start = page.indexOf('<div className="empv3-kpis">')
    const end = page.indexOf('{/* les deux blocs du milieu', start)
    const zone = page.slice(start, end)
    expect(start).toBeGreaterThan(0)
    expect(zone.match(/empv3-kpi--agissante/g)).toHaveLength(4)
    expect(zone).not.toContain('empv3-grille-planning')
    expect(rule('.empv3-kpis {')).toContain('max-width: 1120px;')
    expect(rule('.empv3-kpis {')).toContain('container-type: inline-size;')
  })

  it('limite aussi les largeurs à deux et une colonnes, sans se baser sur la fenêtre', () => {
    const local = css.slice(css.indexOf('.empv3-kpis {'))
    // La section est en fin de feuille, après les anciennes règles responsive.
    expect(css).toContain('@container (max-width: 900px)')
    expect(css).toContain('@container (max-width: 480px)')
    expect(css).toContain('grid-template-columns: repeat(2, minmax(0, 1fr)); max-width: 600px;')
    expect(css).toContain('grid-template-columns: minmax(0, 1fr); max-width: 360px;')
    expect(local).not.toContain('overflow: hidden')
  })

  it('réduit les espaces et chiffres sans hauteur fixe ni masquage des preuves', () => {
    const card = rule('.empv3-kpis .empv3-carte.empv3-kpi {')
    expect(card).toContain('padding: var(--charte-espace-3);')
    expect(card).toContain('gap: var(--charte-espace-1);')
    expect(card).toContain('min-height: 0;')
    expect(rule('.empv3-kpis .empv3-kpi-chiffre {')).toContain('font-size: 32px;')
    expect(rule('.empv3-kpis .empv3-kpi-pied {')).toContain('min-height: 0;')
    expect(rule('.empv3-kpis .empv3-carte.empv3-kpi .empv3-kpi-etincelle {')).toContain('height: 16px;')
    expect(page).toContain('<Etincelle valeurs={seriePresents} />')
    expect(page).toContain('de moyenne sur ${joursTravailles30j} jours travaillés')
  })
})
