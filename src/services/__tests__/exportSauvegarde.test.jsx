// @vitest-environment jsdom

// src/services/__tests__/exportSauvegarde.test.jsx
//
// ═══════════════════════════════════════════════════════════════════════════
// CE QUE CES TESTS PROUVENT — ET CE QU'ILS NE PROUVENT PAS
// ═══════════════════════════════════════════════════════════════════════════
//
//   ✅ que le bouton appelle bien la fonction serveur
//   ✅ que le fichier produit contient TOUTES les tables renvoyées
//   ✅ que le nom du fichier porte la date du jour
//   ✅ que l'échec serveur est AFFICHÉ (pas avalé en silence)
//   ✅ qu'aucune requête réseau n'est faite : tout reste dans le navigateur
//
//   ❌ ils ne prouvent PAS que le navigateur télécharge réellement : cela
//      demande un vrai navigateur. Vérifié à la main, écran par écran.
//
//   ⚠️ LE PIÈGE ÉVITÉ : un test qui vérifie seulement « pas d'erreur » passe
//      aussi quand RIEN n'a été exporté. Chaque test vérifie donc le CONTENU
//      du fichier, pas seulement l'absence de plantage.
//
//   NOTE D'OUTILLAGE : le projet n'a PAS `@testing-library/react`. On utilise
//   `react-dom/client` + `act`, comme les autres tests jsdom du dépôt, pour ne
//   pas ajouter une dépendance uniquement pour ce fichier.
// ═══════════════════════════════════════════════════════════════════════════

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

//  ─── Le faux Supabase ────────────────────────────────────────────────────
//  `etat` est modifiable par chaque test : c'est ce que la fonction serveur
//  est censée renvoyer.
const etat = { reponse: null, erreur: null, appels: [] }

vi.mock('../../lib/supabase', () => ({
  supabase: {
    rpc: vi.fn(async (nom) => {
      etat.appels.push(nom)
      return { data: etat.reponse, error: etat.erreur }
    }),
  },
  supabaseEmployee: {},
}))

import ExportSauvegarde from '../../pages/ExportSauvegarde'

//  ─── Capture du téléchargement ───────────────────────────────────────────
let blobCapture = null
let nomCapture = null

beforeEach(() => {
  etat.reponse = null
  etat.erreur = null
  etat.appels = []
  blobCapture = null
  nomCapture = null

  globalThis.URL.createObjectURL = vi.fn((blob) => {
    blobCapture = blob
    return 'blob:test'
  })
  globalThis.URL.revokeObjectURL = vi.fn()

  //  Le clic sur le lien invisible : on retient le nom du fichier sans
  //  déclencher une vraie navigation.
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
    nomCapture = this.download
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

//  Trois tables de test, de tailles différentes : si l'export en perd une,
//  le test doit le voir.
const REPONSE_SERVEUR = [
  { table_nom: 'enterprises', nb_lignes: 2, donnees: [{ id: 'e1' }, { id: 'e2' }] },
  { table_nom: 'employees', nb_lignes: 3, donnees: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] },
  { table_nom: 'attendances', nb_lignes: 0, donnees: [] },
]

//  Rend le composant, clique sur le bouton, attend la fin de l'export et
//  rend le conteneur pour les vérifications d'affichage.
async function declencherExport() {
  const conteneur = document.createElement('div')
  document.body.appendChild(conteneur)
  const racine = createRoot(conteneur)

  await act(async () => {
    racine.render(React.createElement(ExportSauvegarde))
  })

  const bouton = [...conteneur.querySelectorAll('button')].find((b) =>
    /télécharger la sauvegarde/i.test(b.textContent || '')
  )
  expect(bouton).toBeTruthy()

  await act(async () => {
    bouton.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })

  //  ⚠️ L'export enchaîne PLUSIEURS étapes asynchrones : appel serveur,
  //  assemblage du JSON, compression, création du blob. Une seule micro-tâche
  //  d'attente ne suffit pas — c'est ce qui faisait échouer 4 tests alors que
  //  le code était juste. On attend donc la CONDITION (fichier produit ou
  //  erreur affichée), avec une limite de temps.
  for (let i = 0; i < 100 && blobCapture === null; i += 1) {
    const aErreur = /échoué|refuse|rien renvoyé/i.test(conteneur.textContent || '')
    if (aErreur) break
    await act(async () => {
      await new Promise((r) => setTimeout(r, 5))
    })
  }

  return conteneur
}

async function lireFichier(blob) {
  //  jsdom n'implémente NI CompressionStream NI Blob.text() : le blob est du
  //  JSON brut, qu'on relit avec FileReader (disponible, lui).
  const texte = await new Promise((resoudre, rejeter) => {
    const lecteur = new FileReader()
    lecteur.onload = () => resoudre(String(lecteur.result))
    lecteur.onerror = () => rejeter(new Error('lecture impossible'))
    lecteur.readAsText(blob)
  })
  return JSON.parse(texte)
}

describe('export de la sauvegarde', () => {
  it('appelle la fonction serveur une seule fois', async () => {
    etat.reponse = REPONSE_SERVEUR
    await declencherExport()
    expect(etat.appels).toEqual(['encheck_export_complet'])
  })

  it('produit un fichier qui contient LES TROIS tables, aucune perdue', async () => {
    etat.reponse = REPONSE_SERVEUR
    await declencherExport()
    expect(blobCapture).not.toBeNull()

    const contenu = await lireFichier(blobCapture)

    expect(Object.keys(contenu.tables).sort()).toEqual([
      'attendances',
      'employees',
      'enterprises',
    ])
    //  Et les LIGNES sont là, pas seulement les noms des tables.
    expect(contenu.tables.employees.lignes).toHaveLength(3)
    expect(contenu.tables.enterprises.lignes).toHaveLength(2)
  })

  it('compte les lignes correctement dans l’en-tête du fichier', async () => {
    etat.reponse = REPONSE_SERVEUR
    await declencherExport()
    const contenu = await lireFichier(blobCapture)
    //  2 + 3 + 0 = 5
    expect(contenu.nombre_lignes).toBe(5)
    expect(contenu.nombre_tables).toBe(3)
  })

  it('nomme le fichier avec la date du jour', async () => {
    etat.reponse = REPONSE_SERVEUR
    await declencherExport()
    const aujourdhui = new Date().toISOString().slice(0, 10)
    expect(nomCapture).toContain(aujourdhui)
    expect(nomCapture).toMatch(/^encheck_export_\d{4}-\d{2}-\d{2}\.json(\.gz)?$/)
  })

  it('affiche le compte-rendu après un export réussi', async () => {
    etat.reponse = REPONSE_SERVEUR
    const conteneur = await declencherExport()
    expect(conteneur.textContent).toMatch(/3 tables/)
    expect(conteneur.textContent).toMatch(/5 lignes/)
  })

  it('n’envoie AUCUNE requête réseau : tout reste dans le navigateur', async () => {
    etat.reponse = REPONSE_SERVEUR
    const fetchEspion = vi.fn()
    globalThis.fetch = fetchEspion
    await declencherExport()
    expect(fetchEspion).not.toHaveBeenCalled()
  })
})

describe('quand la base refuse', () => {
  it('affiche l’erreur au lieu de faire semblant d’avoir réussi', async () => {
    etat.reponse = null
    etat.erreur = { message: 'acces refuse' }
    const conteneur = await declencherExport()

    expect(conteneur.textContent).toMatch(/acces refuse/)
    //  Et surtout : AUCUN fichier n'a été produit.
    expect(blobCapture).toBeNull()
  })

  it('refuse aussi quand la base renvoie une liste vide', async () => {
    etat.reponse = []
    const conteneur = await declencherExport()

    expect(conteneur.textContent).toMatch(/rien renvoyé/i)
    expect(blobCapture).toBeNull()
  })
})
