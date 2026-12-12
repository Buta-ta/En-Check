// @vitest-environment jsdom
/**
 * 🔔 ROUND 198 — CE QUE L'ENTREPRISE VOIT EN ARRIVANT
 * ⚠️ Une notification qu'on n'affiche pas a seulement déplacé le silence :
 *    d'une messagerie non lue vers une base jamais interrogée.
 */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import BandeauNotifications from '../BandeauNotifications'

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div'); document.body.append(host)
  root = createRoot(host)
})
afterEach(() => { root.unmount(); host.remove() })

const N = (t) => String(t ?? '').replace(/[\u00a0]/g, ' ')
const texte = () => N(host.textContent || '')

async function rendre(props) {
  await act(async () => { root.render(<BandeauNotifications {...props} />) })
}
async function cliquer(libelle) {
  const b = [...host.querySelectorAll('button')].find((x) => N(x.textContent).includes(libelle))
  expect(b, `bouton « ${libelle} »`).toBeTruthy()
  await act(async () => { b.click() })
}

const CRITIQUE = {
  id: 'n1', type: 'changement_fondement_sans_confirmation',
  titre: 'Une règle de paie a changé sans votre confirmation',
  corps: 'Le fondement de votre taux a changé sans que vous ayez confirmé. Motif : arrêté publié.',
  gravite: 'critique', creee_le: '2026-12-10T08:00:00Z',
}
const INFO = {
  id: 'n2', type: 'changement_fondement_applique',
  titre: 'Le changement de fondement est appliqué',
  corps: 'Le fondement que vous avez confirmé est désormais en vigueur.',
  gravite: 'information', creee_le: '2026-12-12T08:00:00Z',
}

describe('1. Rien à signaler → rien à l’écran', () => {
  it('aucune notification n’affiche aucun bloc', async () => {
    await rendre({ notifications: [] })
    expect(host.querySelector('[role="region"]')).toBeNull()
  })

  it('une liste absente ne plante pas — et ne rend rien, ce qui est correct', async () => {
    //  ⚠️ Ne rien rendre EST le bon comportement : un bloc vide dirait « il y a
    //     une section notifications » sur une entreprise qui n'en a aucune.
    await expect(rendre({})).resolves.not.toThrow()
    expect(host.textContent).toBe('')
  })
})

describe('2. ⚠️ La plus grave passe devant, même si elle est plus ancienne', () => {
  it('la critique est listée avant l’information', async () => {
    await rendre({ notifications: [INFO, CRITIQUE] })
    const t = texte()
    expect(t.indexOf('sans votre confirmation')).toBeLessThan(t.indexOf('est appliqué'))
  })

  it('le nombre d’informations à lire est annoncé', async () => {
    await rendre({ notifications: [INFO, CRITIQUE] })
    expect(texte()).toMatch(/2 informations à lire/)
  })
})

describe('3. Le corps n’est pas déversé : il s’ouvre', () => {
  it('le corps est masqué tant qu’on n’a pas ouvert', async () => {
    await rendre({ notifications: [CRITIQUE] })
    expect(texte()).not.toContain('arrêté publié')
  })

  it('« Lire » révèle le corps', async () => {
    await rendre({ notifications: [CRITIQUE] })
    await cliquer('Lire')
    expect(texte()).toContain('arrêté publié')
  })

  it('le titre reste visible sans ouvrir — c’est lui qui alerte', async () => {
    await rendre({ notifications: [CRITIQUE] })
    expect(texte()).toContain('sans votre confirmation')
  })
})

describe('4. ⚠️ « J’ai lu » vaut pour MOI, et le dit', () => {
  it('marquer lu appelle le service une fois', async () => {
    const onMarquerLue = vi.fn().mockResolvedValue(undefined)
    await rendre({ notifications: [CRITIQUE], onMarquerLue })
    await cliquer('J’ai lu')
    expect(onMarquerLue).toHaveBeenCalledTimes(1)
    expect(onMarquerLue.mock.calls[0][0].id).toBe('n1')
  })

  it('l’écran explique que la lecture est personnelle', async () => {
    await rendre({ notifications: [CRITIQUE], onMarquerLue: vi.fn() })
    expect(texte()).toMatch(/pour votre compte uniquement/i)
    expect(texte()).toMatch(/autres administrateurs/i)
  })

  it('sans gestionnaire de lecture, le bouton n’existe pas', async () => {
    await rendre({ notifications: [CRITIQUE] })
    const b = [...host.querySelectorAll('button')].find((x) => N(x.textContent).includes('J’ai lu'))
    expect(b).toBeUndefined()
  })

  it('⚠️ l’échec de marquage est DIT, pas avalé', async () => {
    //  Round 199 : ce test manquait. Le `finally` sans `catch` laissait la
    //  promesse rejetée en rejet non géré et l'écran ne disait rien.
    const onMarquerLue = vi.fn().mockRejectedValue(new Error('réseau'))
    await rendre({ notifications: [CRITIQUE], onMarquerLue })
    try { await cliquer('J’ai lu') } catch { /* l'écran gère */ }
    expect(texte()).toMatch(/n’a pas été enregistrée/i)
    expect(texte()).toMatch(/reste à lire/i)
    //  Et la notification est toujours là.
    expect(texte()).toContain(CRITIQUE.titre)
  })

  it('⚠️ un échec de marquage ne retire PAS la notification', async () => {
    //  Le retrait optimiste ferait disparaître une information non enregistrée.
    const onMarquerLue = vi.fn().mockRejectedValue(new Error('réseau'))
    await rendre({ notifications: [CRITIQUE], onMarquerLue })
    try { await cliquer('J’ai lu') } catch { /* l'écran gère */ }
    expect(texte()).toContain('sans votre confirmation')
  })
})

describe('5. ⚠️ Une notification ne disparaît pas toute seule', () => {
  it('aucune fermeture automatique : elle est là après plusieurs rendus', async () => {
    await rendre({ notifications: [CRITIQUE] })
    await rendre({ notifications: [CRITIQUE] })
    await rendre({ notifications: [CRITIQUE] })
    expect(texte()).toContain('sans votre confirmation')
  })
})
