import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import ConflitAbsenceModal from '../ConflitAbsenceModal'

const rendre = (props = {}) => renderToStaticMarkup(
  <ConflitAbsenceModal
    absence={{
      reason: 'maladie',
      start_date: '2026-12-28',
      end_date: '2026-12-29',
      enterprises: { timezone: 'UTC' },
    }}
    employee={{ first_name: 'Chacha', last_name: 'BIYOKILA' }}
    attendance={{ check_type: 'in', check_time: '2026-12-28T21:38:29.000Z' }}
    note=""
    onNoteChange={() => {}}
    onResolve={() => {}}
    onClose={() => {}}
    {...props}
  />,
)

describe('ConflitAbsenceModal', () => {
  it('présente le résumé, le pointage réel et les trois décisions', () => {
    const html = rendre()

    expect(html).toContain('Examiner le conflit')
    expect(html).toContain('Chacha BIYOKILA')
    expect(html).toContain('Motif d’absence')
    expect(html).toContain('maladie')
    expect(html).toContain('28 déc. – 29 déc.')
    expect(html).toContain('Entrée')
    expect(html).toContain('21:38:29')
    expect(html).toContain('Rien n’est modifié avant votre choix')
    expect(html).toContain('Maintenir l’absence')
    expect(html).toContain('Annuler l’absence')
    expect(html).toContain('Ignorer le conflit')
    expect(html).toContain('Choisir une décision')
    expect(html).toContain('aria-label="Résolution du conflit"')
    expect(html).toContain('id="conflit-absence-note"')
  })

  it('n’invente aucune heure si le pointage lié ne peut pas être affiché', () => {
    const html = rendre({ attendance: null, attendanceError: true })

    expect(html).toContain('Le pointage lié ne peut pas être affiché pour le moment.')
    expect(html).not.toContain('21:38:29')
  })

  it('désactive les décisions pendant le chargement du pointage', () => {
    const html = rendre({ attendanceLoading: true })

    expect(html).toContain('Lecture du pointage réel…')
    expect(html.match(/disabled=""/g)).toHaveLength(3)
  })
})
