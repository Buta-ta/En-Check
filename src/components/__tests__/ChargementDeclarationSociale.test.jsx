// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ChargementDeclarationSociale from '../ChargementDeclarationSociale'

describe('durée du chargement de la déclaration sociale', () => {
  let host, root
  const rendu = actif => act(() => root.render(<ChargementDeclarationSociale actif={actif} />))
  const avance = ms => act(() => vi.advanceTimersByTime(ms))
  const visible = () => Boolean(host.querySelector('dialog'))
  beforeEach(() => {
    vi.useFakeTimers()
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    host = document.createElement('div')
    document.body.appendChild(host)
    root = createRoot(host)
  })
  afterEach(() => {
    act(() => root.unmount())
    host.remove()
    vi.useRealTimers()
    delete globalThis.IS_REACT_ACT_ENVIRONMENT
  })
  it('reste une seconde pour une opération rapide puis disparaît', () => {
    rendu(true)
    avance(100)
    rendu(false)
    avance(899)
    expect(visible()).toBe(true)
    avance(1)
    expect(visible()).toBe(false)
  })
  it('attend une opération longue et annule la fermeture si une autre commence', () => {
    rendu(true)
    avance(300)
    rendu(false)
    avance(300)
    rendu(true)
    avance(1000)
    expect(visible()).toBe(true)
    rendu(false)
    avance(0)
    expect(visible()).toBe(false)
    rendu(true)
    avance(1500)
    expect(visible()).toBe(true)
    rendu(false)
    avance(0)
    expect(visible()).toBe(false)
  })
})
