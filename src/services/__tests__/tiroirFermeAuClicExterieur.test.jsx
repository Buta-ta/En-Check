// @vitest-environment jsdom
// ═══════════════════════════════════════════════════════════════════════════
//  LE TIROIR SE REFERME QUAND ON CLIQUE DANS LE VIDE
// ═══════════════════════════════════════════════════════════════════════════
//  Demande du 13/12/2026 : « je veux que le modal se ferme si je clique dans
//  le vide ». Avant, il fallait viser la croix ou « Annuler ».
//
//  ⚠️ CE QUI REND CE TEST POSSIBLE EN jsdom : le `::backdrop` d'une modale
//     n'est pas un élément du DOM — on ne peut pas le viser. Un clic sur le
//     voile atterrit sur le `<dialog>` LUI-MÊME (le contenu est un enfant).
//     On envoie donc trois clics : sur le dialogue, sur son corps, sur son
//     pied. Seul le premier doit fermer.
// ═══════════════════════════════════════════════════════════════════════════

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { OvertimeRulesDrawer } from '../../components/OvertimeDashboard'

let host
let root
let ferme

beforeEach(() => {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  ferme = vi.fn()
  /*  jsdom n'implémente pas `showModal` : on lui donne le strict nécessaire,
      sans quoi le tiroir refuse de s'ouvrir et le test ne prouve rien. */
  HTMLDialogElement.prototype.showModal = function showModal() { this.open = true }
  HTMLDialogElement.prototype.close = function close() { this.open = false }
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
})

const monter = (busy = false) => act(() => {
  root.render(
    <OvertimeRulesDrawer onClose={ferme} busy={busy}>
      <div className="ot-rules-body">corps</div>
      <div className="ot-rules-footer"><button type="button">Sauvegarder</button></div>
    </OvertimeRulesDrawer>,
  )
})

const clic = (cible) => act(() => {
  cible.dispatchEvent(new MouseEvent('click', { bubbles: true }))
})

it('un clic sur le voile ferme le tiroir', () => {
  monter()
  clic(host.querySelector('dialog'))
  expect(ferme).toHaveBeenCalledTimes(1)
})

it('un clic dans le corps ou le pied ne ferme RIEN', () => {
  monter()
  clic(host.querySelector('.ot-rules-body'))
  clic(host.querySelector('.ot-rules-footer button'))
  expect(ferme).not.toHaveBeenCalled()
})

it('pendant une écriture, le clic dans le vide est ignoré', () => {
  /*  ⚠️ Le seul moment où fermer perd quelque chose : la personne attend son
      « Enregistré » et la fenêtre disparaîtrait sous sa main. */
  monter(true)
  clic(host.querySelector('dialog'))
  expect(ferme).not.toHaveBeenCalled()
})

// ═══════════════════════════════════════════════════════════════════════════
//  LE TIROIR PORTE LE BOGOLAN — EN HAUT **ET** EN BAS
// ═══════════════════════════════════════════════════════════════════════════
//  ⚠️ LE DÉFAUT A ÉTÉ SIGNALÉ DEUX FOIS. La première pose (PR #612) n'avait
//     réglé que la bande du HAUT : la capture renvoyée le lendemain montrait
//     encore l'aso-oke au pied, et le fondateur l'a dit en une phrase —
//     « change les bandeaux motif de ce modal en bandeau bogolan ». Un tiroir
//     à deux maisons n'est pas un tiroir habillé.
//  ⚠️ CE TEST LIT LE RENDU, PAS LA FEUILLE : c'est la seule façon de prouver
//     que le pied porte le MÊME dessin que le haut, et non un motif hérité.
it('les deux bandeaux du tiroir sont du bogolan, pas de l’aso-oke', async () => {
  const { readFileSync } = await import('node:fs')
  monter()
  const hauts = host.querySelectorAll('dialog .ec-cultural-top')
  const bas = host.querySelectorAll('dialog .ec-cultural-bottom')
  expect(hauts).toHaveLength(1)
  expect(bas).toHaveLength(1)
  expect(hauts[0].dataset.culturalMotif).toBe('tiroir-bogolan')
  expect(bas[0].dataset.culturalMotif, 'le pied aussi').toBe('tiroir-bogolan')

  /*  ⚠️ Et la feuille : le motif doit servir l'IMAGE fournie, et le pied doit
      avoir sa hauteur propre. Une hauteur oubliée laisse la règle générique
      de 32 px reprendre la main — c'est exactement ce qui s'était passé. */
  const css = readFileSync('src/pages/HeuresSupplementaires.css', 'utf8')
  const cssBandes = readFileSync('src/components/PageCulturalBand.css', 'utf8')
  expect(cssBandes).toContain("motif='tiroir-bogolan'")
  expect(cssBandes).toContain('/images/tiroir-regles-bogolan.webp')
  expect(css).toMatch(/\.ot-drawer > \.ec-cultural-bottom \{[^}]*height: 12px/)
})
