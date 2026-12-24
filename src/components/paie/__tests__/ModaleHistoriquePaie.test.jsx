// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import ModaleHistoriquePaie from '../ModaleHistoriquePaie'
it('présente les périodes dans une modale hors du cadre et sélectionne au clavier', async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  const host = document.createElement('div'); document.body.append(host)
  const root = createRoot(host), onSelect = vi.fn(), onClose = vi.fn()
  const periode = { period_start: '2026-03-01', period_end: '2026-03-31', currency: 'XOF', totalNet: 100, count: 1 }
  await act(async () => root.render(<ModaleHistoriquePaie S={{}} P={{}} loadingHistory={false} historyPeriods={[periode]} periodStart="" periodEnd="" fmt={n => String(n)} onClose={onClose} onSelect={onSelect} />))
  const dialog = document.body.querySelector('[role=dialog]')
  expect(dialog.parentElement).toBe(document.body)
  expect(document.activeElement).toBe(dialog)
  await act(async () => [...dialog.querySelectorAll('button')].find(button => button.textContent.includes('mars')).click())
  expect(onSelect).toHaveBeenCalledWith(periode)
  await act(async () => dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
  expect(onClose).toHaveBeenCalled()
  await act(async () => root.unmount()); host.remove()
})
