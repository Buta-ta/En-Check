// @vitest-environment jsdom
/**
 * 🔔 ROUND 199 — « DÉPOSÉE » N'EST PAS « REÇUE »
 * ⚠️ Le seul champ qui change une décision est `lu_par_tous`. Ces tests
 *    vérifient qu'on ne le confond jamais avec l'existence de la notification.
 */
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import TraceNotifications, {
  FILTRE,
  filtrerNotifications,
  libelleDeLecture,
} from '../TraceNotifications'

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
  await act(async () => { root.render(<TraceNotifications {...props} />) })
}
async function cliquer(libelle) {
  const b = [...host.querySelectorAll('button')].find((x) => N(x.textContent).includes(libelle))
  expect(b, `bouton « ${libelle} »`).toBeTruthy()
  await act(async () => { b.click() })
}

const NOTIF = {
  id: 'n1', entreprise_nom: 'Pharmacie du Port', gravite: 'critique',
  titre: 'Une règle de paie a changé sans votre confirmation',
  creee_le: '2026-12-10T08:00:00Z', lue_par: 0, administrateurs: 3, lu_par_tous: false,
}
const NOTIF_LUE = {
  id: 'n2', entreprise_nom: 'Pharmacie du Port', gravite: 'information',
  titre: 'Le changement de fondement est appliqué',
  creee_le: '2026-12-12T08:00:00Z', lue_par: 3, administrateurs: 3, lu_par_tous: true,
}

describe('1. ⚠️ La lecture se dit en trois états, jamais en un', () => {
  it('personne n’a lu → « Personne ne l’a encore lue »', () => {
    expect(libelleDeLecture(NOTIF).texte).toBe('Personne ne l’a encore lue')
    expect(libelleDeLecture(NOTIF).ton).toBe('attention')
  })

  it('lue par un sur trois → le décompte est dit, pas « lue »', () => {
    const l = libelleDeLecture({ ...NOTIF, lue_par: 1 })
    expect(l.texte).toBe('Lue par 1 administrateur sur 3')
    expect(l.ton).toBe('attention')
  })

  it('⚠️ lue par tous → ton normal, et le mot « tous » implicite', () => {
    const l = libelleDeLecture(NOTIF_LUE)
    expect(l.texte).toBe('Lue par les 3 administrateurs')
    expect(l.ton).toBe('normal')
  })

  it('⚠️ une lueur partielle n’est JAMAIS présentée comme reçue', () => {
    const l = libelleDeLecture({ ...NOTIF, lue_par: 2 })
    expect(l.texte).not.toMatch(/^Lue par les/)
    expect(l.texte).toContain('sur 3')
  })

  it('aucun administrateur actif → ce n’est pas un succès, c’est un problème', () => {
    const l = libelleDeLecture({ ...NOTIF, administrateurs: 0, lue_par: 0 })
    expect(l.ton).toBe('attention')
    expect(l.texte).toMatch(/Aucun administrateur actif/i)
  })
})

describe('2. ⚠️ L’écran est réservé au superadministrateur, et le dit', () => {
  it('un administrateur d’entreprise voit une explication, pas une panne', async () => {
    await rendre({ notifications: [], estSuperAdmin: false })
    expect(texte()).toMatch(/réservé au superadministrateur/i)
    expect(texte()).not.toMatch(/Aucune notification déposée/)
  })

  it('une erreur de lecture n’est pas présentée comme « rien à signaler »', async () => {
    await rendre({ estSuperAdmin: true, erreur: 'réseau' })
    expect(texte()).toMatch(/n’a pas pu être lue/i)
    expect(texte()).toMatch(/n’est pas vide pour autant/i)
  })
})

describe('3. Le résumé désigne un travail, pas un total', () => {
  it('⚠️ il compte celles qui n’ont pas atteint tous leurs destinataires', async () => {
    await rendre({ notifications: [NOTIF, NOTIF_LUE], estSuperAdmin: true })
    expect(texte()).toMatch(/1 n’a pas atteint tous ses destinataires/)
  })

  it('quand tout est lu, il le dit sans triompher', async () => {
    await rendre({ notifications: [NOTIF_LUE], estSuperAdmin: true })
    expect(texte()).toMatch(/toutes lues par l’ensemble/i)
  })

  it('aucune notification → le dit simplement', async () => {
    await rendre({ notifications: [], estSuperAdmin: true })
    expect(texte()).toMatch(/Aucune notification déposée/i)
  })
})

describe('4. Les filtres répondent à des questions différentes', () => {
  it('« Pas lues par tous » ne garde que les non lues', () => {
    const r = filtrerNotifications([NOTIF, NOTIF_LUE], FILTRE.NON_LUES)
    expect(r).toHaveLength(1)
    expect(r[0].id).toBe('n1')
  })

  it('« Critiques » ne garde que la gravité critique', () => {
    const r = filtrerNotifications([NOTIF, NOTIF_LUE], FILTRE.CRITIQUES)
    expect(r).toHaveLength(1)
    expect(r[0].gravite).toBe('critique')
  })

  it('« Toutes » ne filtre rien', () => {
    expect(filtrerNotifications([NOTIF, NOTIF_LUE], FILTRE.TOUTES)).toHaveLength(2)
  })

  it('une entrée absente ne plante pas', () => {
    expect(filtrerNotifications(null, FILTRE.TOUTES)).toEqual([])
  })
})

describe('5. À l’écran', () => {
  it('le nom de l’entreprise et la date sont lisibles', async () => {
    await rendre({ notifications: [NOTIF], estSuperAdmin: true })
    expect(texte()).toContain('Pharmacie du Port')
    expect(texte()).toContain('2026-12-10')
  })

  it('filtrer puis revenir à « Toutes » rend les deux', async () => {
    await rendre({ notifications: [NOTIF, NOTIF_LUE], estSuperAdmin: true })
    await cliquer('Pas lues par tous')
    expect(texte()).not.toContain('12-12')
    await cliquer('Toutes')
    expect(texte()).toContain('12-12')
  })

  it('⚠️ le décompte ne compte que les administrateurs ACTIFS, et le dit', async () => {
    await rendre({ notifications: [NOTIF], estSuperAdmin: true })
    expect(texte()).toMatch(/administrateurs actifs/i)
    expect(texte()).toMatch(/désactivé/i)
  })
})
