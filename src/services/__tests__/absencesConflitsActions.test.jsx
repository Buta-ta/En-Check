import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  findConflictForAbsence,
  findNextPendingConflict,
  getPendingConflictsWithAbsences,
} from '../attendanceConflicts'

const PAGE = readFileSync('src/pages/Absences.jsx', 'utf8')
const MODAL = readFileSync('src/components/ConflitAbsenceModal.jsx', 'utf8')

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

  it('charge le pointage réel lié et monte la même modale de décision que le tableau de bord', () => {
    const ouverture = blocEntre(
      'const openConflictModal = async (absence, conflict) => {',
      'const resolveConflict = async (action) => {',
    )

    expect(ouverture).toContain(".from('attendances')")
    expect(ouverture).toContain(".eq('id', conflict.attendance_id)")
    expect(ouverture).toContain('attendanceLoading')
    expect(PAGE).toContain('<ConflitAbsenceModal')
    expect(PAGE).toContain('attendance={selectedConflictData.attendance}')
    expect(PAGE).toContain('attendanceLoading={selectedConflictData.attendanceLoading}')
    expect(PAGE).toContain('onResolve={resolveConflict}')
    expect(MODAL).toContain('Examiner le conflit')
    expect(MODAL).toContain('Motif d’absence')
    expect(MODAL).toContain('Pointage réel')
    expect(MODAL).toContain('Rien n’est modifié avant votre choix ; le pointage reste conservé.')
    expect(MODAL).toContain('formatPointage(attendance, absence?.enterprises?.timezone)')
    expect(MODAL).toContain('disabled={resolving || attendanceLoading || !onResolve}')
    expect(MODAL).toContain('data-testid={`abs-conflit-action-${action}`}')
    expect(MODAL).toContain("action: 'kept_absence'")
    expect(MODAL).toContain("action: 'cancelled_absence'")
    expect(MODAL).toContain("action: 'ignored_conflict'")
    expect(MODAL).not.toContain('08:47')
    expect(MODAL).not.toContain('12:31')
  })
})
