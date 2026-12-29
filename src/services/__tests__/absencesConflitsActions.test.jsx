import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { findConflictForAbsence } from '../attendanceConflicts'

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

  it('les deux raccourcis ouvrent la liste filtrée en réinitialisant les filtres concurrents', () => {
    const ouverture = blocEntre(
      'const showPendingConflicts = () => {',
      '\n\n  // L\'entreprise active décide',
    )

    expect(PAGE).toContain('onVoirConflits={showPendingConflicts}')
    expect(PAGE).toContain('<button onClick={showPendingConflicts} className="abs-btn">')
    expect(ouverture).toContain('resetFilters()')
    expect(ouverture).toContain("setFilterConflict('with_conflict')")
    expect(ouverture).toContain("setViewMode('list')")
    expect(ouverture).toContain('setShowFilters(false)')
    expect(ouverture).toContain('setCurrentPage(1)')
  })

  it('affiche un état de résultat et conserve l’arbitrage existant sur chaque carte', () => {
    const liste = blocEntre(
      "{viewMode === 'list' && (",
      "\n              {viewMode === 'calendar' && (",
    )

    expect(PAGE).toContain('data-testid="abs-conflits-resultats"')
    expect(PAGE).toContain('role="status" aria-live="polite"')
    expect(liste).toContain('paginatedAbsences.map')
    expect(liste).toContain('conflict={getConflictForAbsence(abs.id)}')
    expect(liste).toContain('onManageConflict={openConflictModal}')
    expect(PAGE).toContain('onClick={() => onManageConflict(absence, conflict)}')
    expect(PAGE).toContain('setSelectedConflictData({ absence, conflict })')
    expect(PAGE).toContain('setShowConflictModal(true)')
  })
})
