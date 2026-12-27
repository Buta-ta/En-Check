import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import ModaleCalculJour from '../ModaleCalculJour'

const afficher = (o, scheduleInfo = null) => renderToStaticMarkup(
  <ModaleCalculJour
    jour={{ dateStr: '2026-12-25', totalSecondes: 6 * 3600, overtime: o, scheduleInfo }}
    pays="BJ"
    surFermer={() => {}}
  />,
)

describe('explication du seuil journalier', () => {
  it('explique le zéro propre au jour férié non travaillé, sans le confondre avec un planning manquant', () => {
    const html = afficher({
      thresholdSource: 'holiday', contractualSeconds: 0,
      overtimeSeconds: 6 * 3600, overtimeMajorSeconds: 0,
      rateApplied: 60, totalOvertimeSeconds: 6 * 3600,
    })
    expect(html).toContain('Journée reconnue comme fériée et déclarée non travaillée')
    expect(html).toContain('pas d’un planning absent')
  })

  it('explique le seuil de secours lorsqu’aucun horaire ne fournit de seuil', () => {
    const html = afficher({
      thresholdSource: 'settings_default', contractualSeconds: 8 * 3600,
      overtimeSeconds: 0, overtimeMajorSeconds: 0, totalOvertimeSeconds: 0,
    })
    expect(html).toContain('seuil de secours des réglages (8 h 00')
    expect(html).toContain('et non un seuil nul')
  })

  it('conserve le refus explicite en cas de seuil indisponible', () => {
    const html = afficher({
      refus: true, refusReason: 'planning_or_daily_threshold_unavailable',
      thresholdSource: 'none', contractualSeconds: null,
    }, { label: 'Planning non disponible dans En-Check' })
    expect(html).toContain('Aucun horaire n’est disponible pour cette journée')
    expect(html).toContain('Cela ne veut pas dire que le seuil est zéro')
    expect(html).toContain('Le contrôle de la semaine est séparé')
    expect(html).toContain('Planning non disponible dans En-Check')
  })
})
