// src/services/__tests__/badgeMotRenomme.test.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🏷️ LE BADGE SUIT LE MOT RENOMMÉ
//
//   Constat du 10/12/2026 : l'en-tête de la modale disait « Badge employé »
//   alors que l'onglet s'appelle « Collaborateurs » depuis le renommage.
//   Le mot du produit restait donc affiché au-dessus de la carte.
//
//   Deux règles, figées ici :
//     · sans renommage, RIEN ne change — « Badge employé », à la lettre ;
//     · avec renommage, c'est le mot du client, mis au pluriel par le type
//       de carte (« un badge collaborateur »), et rien d'autre.
// ═══════════════════════════════════════════════════════════════════════════

// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import BadgeEmploye from '../../components/BadgeEmploye'

let hote
let racine

afterEach(async () => {
  if (racine) await act(async () => racine.unmount())
  if (hote) hote.remove()
  racine = null
  hote = null
})

const personne = () => ({
  id: 'p1', first_name: 'Adjoua', last_name: 'Kouassi',
  position: 'Responsable', department: 'Logistique',
  matricule: 'EMP-0042', qr_token: 'jeton-1',
})

async function rendre(props = {}) {
  hote = document.createElement('div')
  document.body.appendChild(hote)
  racine = createRoot(hote)
  await act(async () => {
    racine.render(
      <BadgeEmploye
        employee={personne()}
        entrepriseName="AfroTech Bénin"
        onClose={() => {}}
        {...props}
      />
    )
  })
  return hote
}

const entete = () => hote.querySelector('.bge-eyebrow')?.textContent || ''

describe('🏷️ l’en-tête de la modale du badge', () => {
  it('sans renommage : « Badge employé », inchangé', async () => {
    await rendre()
    expect(entete()).toBe('Badge employé')
  })

  it('renommé en « Collaborateurs » : le mot suit', async () => {
    await rendre({ vocabulaire: { mot: 'Collaborateurs' } })
    expect(entete()).toBe('Badge collaborateurs')
    expect(entete().toLowerCase()).not.toContain('employé')
  })

  it('renommé en « Équipe » : le mot du client, sans invention', async () => {
    await rendre({ vocabulaire: { mot: 'Équipe' } })
    expect(entete()).toBe('Badge équipe')
  })
})
