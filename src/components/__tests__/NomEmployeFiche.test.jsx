// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import NomEmployeFiche from '../NomEmployeFiche'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let host
let root

beforeEach(() => {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const employe = { id: 'e1', first_name: 'Emma', last_name: 'BAYLE' }

describe('NomEmployeFiche', () => {
  it('affiche un bouton qui ouvre la fiche de l’employé', () => {
    const surOuvrir = vi.fn()
    act(() => root.render(<NomEmployeFiche employee={employe} surOuvrir={surOuvrir} />))
    const bouton = host.querySelector('button.nom-employe-fiche')
    expect(bouton.textContent).toBe('Emma BAYLE')
    act(() => bouton.click())
    expect(surOuvrir).toHaveBeenCalledWith(employe)
  })

  it('ne plie pas le détail (summary) qui le contient', () => {
    const surOuvrir = vi.fn()
    act(() => root.render(
      <details open>
        <summary><NomEmployeFiche employee={employe} surOuvrir={surOuvrir} /></summary>
        <p>détail</p>
      </details>
    ))
    const details = host.querySelector('details')
    act(() => host.querySelector('button').click())
    expect(details.open).toBe(true)
    expect(surOuvrir).toHaveBeenCalledTimes(1)
  })

  it('reste un simple texte sans gestionnaire', () => {
    act(() => root.render(<NomEmployeFiche employee={employe} />))
    expect(host.querySelector('button')).toBeNull()
    expect(host.textContent).toBe('Emma BAYLE')
  })
})
