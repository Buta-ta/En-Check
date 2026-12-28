// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { it, expect, beforeAll, afterEach } from 'vitest'
import OvertimeDashboard from '../../components/OvertimeDashboard'
import { overtimePeriod } from '../../utils/overtimePresentation'

// jsdom ne sait pas ouvrir une <dialog> modale : on simule l'ouverture.
beforeAll(() => {
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
    HTMLDialogElement.prototype.close = function close() { this.open = false }
  }
})

const props = {
  rows: [],
  dates: overtimePeriod('2026-10-23', 'monthly'),
  mode: 'monthly',
  selectedDate: '2026-10-23',
  enterprises: [],
  enterpriseId: 'all',
  isSuperAdmin: true,
  canEdit: true,
  constatComplementaires: null,
}

let host
let root

afterEach(async () => {
  await act(async () => root?.unmount())
  host?.remove()
})

it('rende l’état vide des heures complémentaires avec une icône explicative', async () => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root.render(<OvertimeDashboard {...props} />))
  // La fenêtre n'existe qu'une fois ouverte : on passe par son bouton.
  const bouton = host.querySelector('.ot-complementaires-trigger')
  expect(bouton).not.toBeNull()
  await act(async () => bouton.click())
  const vide = host.querySelector('.ot-complementaires-vide')
  expect(vide).not.toBeNull()
  expect(vide.textContent).toContain('Aucune heure complémentaire')
  expect(vide.querySelector('svg')).not.toBeNull()
})
