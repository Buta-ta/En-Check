import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const planningCss = readFileSync(new URL('../PlanningPostIt.css', import.meta.url), 'utf8')
const employeeSchedulesCss = readFileSync(new URL('../employee/EmployeeHoraires.css', import.meta.url), 'utf8')

function declarations(css, selector) {
  const start = css.lastIndexOf(selector)
  if (start === -1) return ''
  const open = css.indexOf('{', start)
  const close = css.indexOf('}', open)
  return open === -1 || close === -1 ? '' : css.slice(open + 1, close)
}

describe('Étiquettes des calendriers mensuels', () => {
  it('place la protection du planning sur une ligne propre, sans chevaucher le nom', () => {
    const rang = declarations(planningCss, '.sk-plan-page--postit .sk-mois-rang {')
    const contenu = declarations(planningCss, '.sk-plan-page--postit .sk-mois-rang > .sk-protection-badge,')
    const badge = declarations(planningCss, '.sk-plan-page--postit .sk-mois-rang > .sk-protection-badge {')

    expect(rang).toMatch(/grid-template-columns:\s*8px\s+minmax\(0,\s*1fr\)/)
    expect(contenu).toContain('grid-column: 2 / -1;')
    expect(badge).toContain('box-sizing: border-box;')
    expect(badge).toContain('max-width: 100%;')
    expect(badge).toContain('white-space: normal;')
  })

  it('permet au badge Publié de passer à la ligne dans les petites cases horaires', () => {
    const entete = declarations(employeeSchedulesCss, '.hor-calendarCellTop {')
    const date = declarations(employeeSchedulesCss, '.hor-calendarCellDay {')
    const badge = declarations(employeeSchedulesCss, '.hor-calendarCellTop .hor-todayBadge {')

    expect(entete).toContain('flex-wrap: wrap;')
    expect(entete).toContain('min-width: 0;')
    expect(date).toContain('min-width: 0;')
    expect(badge).toContain('max-width: 100%;')
    expect(badge).toContain('margin: 0 0 0 auto;')
  })
})
