// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════
// 👁️ LA COLONNE SE LIT-ELLE ?
//
// « pourquoi dans supervision des bornes, tu parles de "coupé*appareil
//   null" personne ne comprends ça »
//
// Il avait lu « non coupéaucun appareil rattaché ». Deux causes :
//   · deux fragments sans séparateur, et aucune règle CSS ne les séparait ;
//   · le mot « coupé » seul, qui ne dit pas coupé QUOI.
//
// ⚠️ ET UN SECOND DÉFAUT, TROUVÉ EN FAISANT CE TEST : `etatDuLien` ne
// renvoyait jamais `deviceAlias`, donc l'écran affichait « borne reliée :
// — » sur une borne pourtant reliée. Un test de RENDU l'a vu ; mes tests
// de fichier ne l'auraient jamais vu.
// ═══════════════════════════════════════════════════════════

import { it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import BornesSupervision from '../../components/bornes/BornesSupervision'

const mock = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: mock.rpc } }))

const BORNE_RELIEE = {
  device_id: 'Borne 1',
  device_alias: 'f9486271-4fcf-445f-a695-a4edb5dfb38f',
  expire_le: '2027-01-06T18:14:17Z',
  dernier_heartbeat: '2026-12-07T23:46:50Z',
  en_ligne: false,
  batterie_pct: 49,
}
const BORNE_LIBRE = {
  device_id: 'Borne 2',
  device_alias: null,
  expire_le: '2027-01-06T18:14:17Z',
  dernier_heartbeat: '2026-12-07T23:46:50Z',
  en_ligne: false,
  batterie_pct: 49,
}

let host, root

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mock.rpc.mockReset()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
})

async function rendre(bornes) {
  mock.rpc.mockResolvedValue({ data: { ok: true, bornes } })
  await act(async () => {
    root.render(<BornesSupervision enterpriseId="ent" />)
  })
  await act(async () => {
    await Promise.resolve()
  })
}

const cellule = (i) => host.querySelectorAll('.cp-borne-pointage')[i].textContent

it('la colonne ne colle jamais deux fragments sans séparation', async () => {
  await rendre([BORNE_RELIEE, BORNE_LIBRE])
  for (const texte of [cellule(0), cellule(1)]) {
    //  ⚠️ LE DÉFAUT EXACT : « non coupéaucun appareil rattaché ».
    //  Un point suivi d'une majuscule = deux phrases distinctes.
    expect(texte).not.toMatch(/coupeaucun|coupéaucun|arrêtentà|continuentmême/i)
    expect(texte).toMatch(/\./)
  }
})

it('chaque cellule dit « pointages » et « borne » — jamais « coupé » seul', async () => {
  await rendre([BORNE_RELIEE, BORNE_LIBRE])
  for (const texte of [cellule(0), cellule(1)]) {
    expect(texte).toContain('pointages')
    expect(texte.toLowerCase()).toContain('borne')
    //  « coupé » tout court ne dit pas coupé quoi : il ne doit plus exister.
    expect(texte).not.toMatch(/\bcoupé\b|\bnon coupé\b/i)
  }
})

it('une borne reliée affiche son identifiant, même abrégé', async () => {
  //  ⚠️ LE DÉFAUT TROUVÉ PAR CE TEST : `etatDuLien` ne renvoyait pas
  //  `deviceAlias`, et l'écran affichait « borne reliée : — ».
  await rendre([BORNE_RELIEE])
  const texte = cellule(0)
  expect(texte).toContain('Borne reliée')
  expect(texte).toContain('f9486271…')
  expect(texte).not.toContain('—')
})

it('une borne non reliée le dit sans laisser un tiret', async () => {
  await rendre([BORNE_LIBRE])
  const texte = cellule(0)
  expect(texte).toContain('pointages continuent')
  expect(texte).toContain('Aucune borne n’est reliée')
})

it('l’en-tête annonce le sujet, pas un mot isolé', async () => {
  await rendre([BORNE_RELIEE])
  const entetes = [...host.querySelectorAll('th')].map((t) => t.textContent)
  expect(entetes).toContain('Pointages après révocation')
  //  « Pointage » tout court ne disait pas ce qu'on regarde.
  expect(entetes).not.toContain('Pointage')
})

it('le mot « appareil » a disparu de cette colonne', async () => {
  //  Le fondateur a tranché : on dit « borne ».
  await rendre([BORNE_RELIEE, BORNE_LIBRE])
  expect(cellule(0).toLowerCase()).not.toContain('appareil')
  expect(cellule(1).toLowerCase()).not.toContain('appareil')
})
