import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const DASHBOARD = readFileSync('src/components/DashboardExperience.jsx', 'utf8')
const MODAL = readFileSync('src/components/ConflitAbsenceModal.jsx', 'utf8')
const CSS = readFileSync('src/pages/Dashboard.css', 'utf8')

describe('Dashboard — bannière d’arbitrage des conflits', () => {
  it('ouvre directement le prochain conflit en attente au lieu du journal des pointages', () => {
    expect(DASHBOARD).toContain('const nextConflict = findNextPendingConflict(')
    expect(DASHBOARD).toContain('openConflictModal(nextConflict.conflict)')
    expect(DASHBOARD).toContain('onClick={openNextPendingConflict}')
    expect(DASHBOARD).toContain('disabled={!canManageConflict || !nextConflict || !openConflictModal}')
    expect(DASHBOARD).toContain('Arbitrer le prochain conflit')
    expect(DASHBOARD).not.toContain("onClick={() => navigate('/pointages')}>Voir les pointages")
  })

  it('utilise la même nouvelle modale que la page Absences avec le pointage chargé', () => {
    expect(DASHBOARD).toContain("import ConflitAbsenceModal from './ConflitAbsenceModal'")
    expect(DASHBOARD).toContain('<ConflitAbsenceModal')
    expect(DASHBOARD).toContain('absence={selectedConflictAbsence}')
    expect(DASHBOARD).toContain('attendance={selectedConflictAttendance}')
    expect(DASHBOARD).toContain('onResolve={resolveConflict}')
    expect(DASHBOARD).not.toContain('dashboard-conflict-title')
    expect(MODAL).toContain('Pointage réel')
    expect(MODAL).toContain('Maintenir l’absence')
    expect(CSS).toContain('.dashboard-alert-banner.is-conflict .dashboard-conflict-banner-action:focus-visible')
    expect(CSS).toContain('@media (max-width: 480px)')
    expect(CSS).toContain('.dashboard-alert-banner.is-conflict .dashboard-conflict-banner-action { grid-column: 1 / -1; }')
  })
})
