import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  findConflictForAbsence,
  findNextPendingConflict,
  getPendingConflictsWithAbsences,
} from '../attendanceConflicts'

const PAGE = readFileSync('src/pages/Absences.jsx', 'utf8')

function blocEntre(debut, fin) {
  const i = PAGE.indexOf(debut)
  expect(i, `début introuvable : ${debut}`).toBeGreaterThanOrEqual(0)
  const j = PAGE.indexOf(fin, i + debut.length)
  expect(j, `fin introuvable : ${fin}`).toBeGreaterThan(i)
  return PAGE.slice(i, j)
}

describe('Absences — accès et examen des conflits en attente', () => {
  it('privilégie un conflit encore en attente pour une absence', () => {
    const traite = { id: 'c2', absence_id: 'a1', status: 'resolved' }
    const enAttente = { id: 'c1', absence_id: 'a1', status: 'pending' }

    expect(findConflictForAbsence([traite, enAttente], 'a1')).toBe(enAttente)
    expect(findConflictForAbsence([traite], 'a1')).toBe(traite)
    expect(findConflictForAbsence([traite], 'a2')).toBeNull()
  })

  it('ouvre le premier conflit pending rattaché à une absence disponible', () => {
    const absence = { id: 'a1' }
    const orphelin = { id: 'c0', absence_id: 'absente', status: 'pending' }
    const traite = { id: 'c1', absence_id: 'a1', status: 'resolved' }
    const enAttente = { id: 'c2', absence_id: 'a1', status: 'pending' }
    const conflicts = [orphelin, traite, enAttente]

    expect(getPendingConflictsWithAbsences(conflicts, [absence])).toEqual([{ absence, conflict: enAttente }])
    expect(findNextPendingConflict(conflicts, [absence])).toEqual({ absence, conflict: enAttente })
    expect(findNextPendingConflict([orphelin], [absence])).toBeNull()
  })

  it('les raccourcis ouvrent directement la modale du prochain conflit', () => {
    const ouverture = blocEntre(
      'const showPendingConflicts = () => {',
      '\n\n  // L\'entreprise active décide',
    )

    expect(PAGE).toContain('onVoirConflits={showPendingConflicts}')
    expect(PAGE).toContain('onClick={showPendingConflicts} className="abs-conflit-banniere-action"')
    expect(ouverture).toContain('findNextPendingConflict(conflicts, absences)')
    expect(ouverture).toContain('openConflictModal(next.absence, next.conflict)')
    expect(ouverture).not.toContain('setViewMode')
    expect(PAGE).toContain('data-testid="abs-conflits-banniere"')
    expect(PAGE).toContain('Arbitrer le prochain conflit')
    expect(PAGE).toContain('1 sur {pendingConflictTargets.length}')
    expect(PAGE).toContain('onManageConflict={openConflictModal}')
    expect(PAGE).toContain('onClick={() => onManageConflict(absence, conflict)}')
  })

  it('charge le pointage réel lié par attendance_id et donne le contexte avant les trois décisions', () => {
    const ouverture = blocEntre(
      'const openConflictModal = async (absence, conflict) => {',
      'const resolveConflict = async (action) => {',
    )
    const modal = blocEntre(
      '{/* ═══ MODALE D\'ARBITRAGE DU CONFLIT ═══ */}',
      '{/* ═══ VISUALISEUR DOCUMENT ═══ */}',
    )

    expect(ouverture).toContain(".from('attendances')")
    expect(ouverture).toContain(".eq('id', conflict.attendance_id)")
    expect(ouverture).toContain('attendanceLoading')
    expect(modal).toContain('Absence déclarée')
    expect(modal).toContain('Présence pointée')
    expect(modal).toContain('formatDateTimeFr(selectedConflictData.attendance.check_time, selectedConflictData.absence.enterprises?.timezone)')
    expect(modal).toContain('Le pointage reste conservé quelle que soit la décision.')
    expect(modal).toContain('disabled={resolvingConflict || selectedConflictData.attendanceLoading}')
    expect(modal).toContain('data-testid={`abs-conflit-action-${item.action}`}')
    expect(modal).toContain("action: 'kept_absence'")
    expect(modal).toContain("action: 'cancelled_absence'")
    expect(modal).toContain("action: 'ignored_conflict'")
    expect(modal).not.toContain('08:47')
    expect(modal).not.toContain('12:31')
  })
})
