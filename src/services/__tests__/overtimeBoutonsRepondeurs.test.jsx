// @vitest-environment jsdom
/*  ┌────────────────────────────────────────────────────────────────────────┐
    │  « LES BOUTONS EXPORTER CSV ET RÈGLES DE CALCUL NE SONT PAS            │
    │   FONCTIONNELS. » (fondateur, 27/11, capture à l'appui : les deux       │
    │   boutons en beige, sans cerclage.)                                      │
    │                                                                          │
    │  Ils étaient « désactivés » — `disabled={loading || error || !rows.length}`│
    │  et `disabled={enterpriseId === 'all' && isSuperAdmin}` — donc le clic   │
    │  était AVALÉ : aucune réponse, aucune raison, aucun mouvement. Un        │
    │  bouton inerte n'apprend rien à celui qui le regarde ; ici de surcroît    │
    │  l'état désactivé du kit (fond `surface2`, bordure transparente) se        │
    │  lisait comme une impression ratée, pas comme un refus.                  │
    │                                                                          │
    │  Ce fichier verrouille la loi neuve : un bouton de cet écran soit FAIT,   │
    │  soit DIT. Le `disabled` ne garde qu'une justification — ce qui est en    │
    │  train d'arriver (chargement, erreur réseau). Tout le reste devient un    │
    │  avis écrit (`role="status"`) ET un focus envoyé sur la commande qui     │
    │  débloque. Les deux sont vérifiés ici, stylo en main : `onExport`/       │
    │  `onSettings` espionnés, `document.activeElement` comparé.               │
    └────────────────────────────────────────────────────────────────────────┘ */
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import OvertimeDashboard from '../../components/OvertimeDashboard'
import { overtimePeriod } from '../../utils/overtimePresentation'

const row = (id, dateStr, worked, overtime) => ({
  employee: { id, first_name: 'Amina', last_name: id },
  dateStr,
  totalSecondes: worked,
  overtime: {
    totalOvertimeSeconds: overtime,
    contractualSeconds: 28800,
    overtimeSeconds: overtime,
    rateApplied: 25,
  },
})
const rows = [
  row('a', '2026-10-01', 32400, 3600),
  row('a', '2026-10-08', 36000, 7200),
  row('b', '2026-10-08', 28800, 0),
]

const props = (sur) => ({
  rows,
  dates: overtimePeriod('2026-10-23', 'monthly'),
  mode: 'monthly',
  setMode: vi.fn(),
  selectedDate: '2026-10-23',
  setDate: vi.fn(),
  loading: false,
  error: null,
  retry: vi.fn(),
  enterprises: [{ id: 'ent', name: 'Atelier de Porto-Novo' }],
  enterpriseId: 'all',
  setEnterprise: vi.fn(),
  isSuperAdmin: true,
  canEdit: true,
  onSettings: vi.fn(),
  ...sur,
})

const parTexte = (host, libelle) =>
  [...host.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === libelle || b.getAttribute('aria-label') === libelle,
  )

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  root.unmount()
  host.remove()
})
const monter = async (p) => {
  await act(async () => root.render(<OvertimeDashboard {...p} />))
}
const toucher = async (b) => {
  await act(async () => b.click())
}

it('⚠️ le refus d’exporter le vide a SUIVI le bouton, il n’a pas disparu', async () => {
  /*  ⚠️ CE TEST A CHANGÉ DE CAMP LE 13/12/2026, ET C'EST UNE RÉGRESSION ÉVITÉE.
   *
   *     Le bouton « Exporter CSV » vivait dans `OvertimeDashboard`, et le
   *     refus « Rien à exporter » vivait avec lui. Le bouton est passé dans le
   *     bento d'en-tête : le refus est resté dans le composant, orphelin, et
   *     ce test l'a vu tout de suite — `expected undefined to be truthy`.
   *
   *     Le refus est donc remonté dans `HeuresSupplementaires`, avec le
   *     bouton (`exporterOuRefuser`). Ce qui reste vérifiable ICI, c'est le
   *     contrat du composant : il ne reçoit plus d'export, donc il ne peut
   *     plus avaler un clic. Le refus lui-même se teste dans la page, avec le
   *     bouton — c'est le seul endroit où on peut le voir.
   */
  const p = props({ rows: [] })
  await monter(p)
  expect(parTexte(host, 'Exporter CSV'), 'le bouton a déménagé dans le bento').toBeUndefined()
  //  Ce qui est resté, et qui n'appartient qu'à cette rangée : les règles.
  expect(parTexte(host, 'Règles de calcul')).toBeTruthy()
})

it('n’ouvre pas les règles sur « Toutes les entreprises » sans mener au sélecteur', async () => {
  const p = props({})
  await monter(p)
  await toucher(parTexte(host, 'Règles de calcul'))
  expect(p.onSettings).not.toHaveBeenCalled()
  const avis = host.querySelector('.ot-avis')
  expect(avis.textContent).toContain('Une entreprise à la fois')
  //  le focus part sur LE champ qui rendra le prochain clic fécond
  expect(document.activeElement.id).toBe('ot-filtre-entreprise')
})

it('ouvre les règles quand la condition est réunie', async () => {
  /*  ⚠️ L'EXPORT EST SORTI DE CE TEST AVEC LE BOUTON (13/12/2026).
      Il vérifiait que l'export part quand une entreprise est choisie. Le
      bouton est dans le bento, donc c'est `HeuresSupplementaires` qui le
      porte, et c'est là qu'il faut le vérifier — pas ici, où il n'existe
      plus. Ce qui reste appartient bien à ce composant : les règles. */
  const p = props({ enterpriseId: 'ent' })
  await monter(p)
  await toucher(parTexte(host, 'Règles de calcul'))
  expect(p.onSettings).toHaveBeenCalledTimes(1)
  expect(host.querySelector('.ot-avis')).toBeNull()
})

it('⚠️ le responsable d’entreprise voit les règles — son rôle s’écrit « manager »', async () => {
  /*  ⚠️ LE DÉFAUT, MESURÉ SUR LA BASE LE 13/12/2026.
   *
   *     La page ne montrait les « Règles de calcul » qu'aux rôles
   *     `super_admin` et `admin` (`HeuresSupplementaires.jsx`). Or les deux
   *     comptes d'entreprise qui administrent réellement EN-NOUS et la
   *     Pharmacie Blanche Gomes portent le rôle **`manager`** — que le produit
   *     appelle « Responsable » dans la page des comptes. Ils voyaient la page
   *     des heures supplémentaires, ses chiffres, son taux, ses actes… mais pas
   *     les règles.
   *
   *     Le rôle qui donne le droit d'écrire un réglage est celui que la base
   *     accepterait de toute façon d'écrire : `overtime_settings` est gardée
   *     par `admin_has_access_to_entreprise`, qui ne regarde pas le rôle mais
   *     l'appartenance. Refuser le bouton à un responsable n'était donc pas une
   *     protection — seulement un écran qui cache une action permise.
   *
   *     Ce composant ne reçoit pas le rôle, il reçoit `canEdit`. Le test
   *     verrouille donc les DEUX bouts : la page calcule `canEdit` pour les
   *     trois rôles d'administration, et le composant obéit à `canEdit`. */
  const p = props({ enterpriseId: 'ent', isSuperAdmin: false, canEdit: true })
  await monter(p)
  expect(parTexte(host, 'Règles de calcul'), 'un responsable doit le voir').toBeTruthy()
  await toucher(parTexte(host, 'Règles de calcul'))
  expect(p.onSettings).toHaveBeenCalledTimes(1)
})

it('et ne le voit pas s’il n’a pas le droit d’écrire', async () => {
  const p = props({ enterpriseId: 'ent', isSuperAdmin: false, canEdit: false })
  await monter(p)
  expect(parTexte(host, 'Règles de calcul')).toBeUndefined()
})

it('enterrer l’avis avec la situation, pas avec un chronomètre', async () => {
  const p = props({})
  await monter(p)
  await toucher(parTexte(host, 'Règles de calcul'))
  expect(host.querySelector('.ot-avis')).toBeTruthy()
  //  une entreprise est choisie : le refus n'a plus d'objet, il doit disparaître
  //  sans que personne ne clique deux fois.
  await monter(props({ ...p, enterpriseId: 'ent' }))
  expect(host.querySelector('.ot-avis')).toBeNull()
})

it('ne cache plus les chiffres muets quand le chargement ou l’erreur est là', async () => {
  /*  ⚠️ LE `disabled` DU BOUTON D'EXPORT A SUIVI LE BOUTON (13/12/2026).
      Il se lit désormais sur la tuile du bento, dans la page. Ce qui reste
      vérifiable ici, et qui a la même cause : quand rien n'est chargé ou que
      la lecture a échoué, ce composant ne montre ni les chiffres périmés ni
      le détail d'une période qu'il n'a pas. */
  for (const etat of [{ loading: true }, { error: 'Impossible de charger' }]) {
    await monter(props(etat))
    expect(host.querySelector('.ot-stats')).toBeNull()
    expect(host.textContent).not.toContain('Amina')
  }
})

it('donne à chaque vide une cause chiffrée et une sortie', () => {
  const vide = renderToStaticMarkup(<OvertimeDashboard {...props({ rows: [] })} />)
  //  le mot d'avant est gardé mot pour mot — il est le titre, plus le seul
  //  élément de la phrase.
  expect(vide).toContain('Aucun pointage clôturé sur cette période.')
  expect(vide).toContain('Aucune heure supplémentaire sur cette période.')
  //  la cause : des nombres déjà calculés par la page, en mono, rien d'inventé
  expect(vide).toMatch(/Du 2026-10-01 au 2026-10-31/)
  /*  le même nombre, DEUX fois : le trou du graphe et le trou de la liste
        examinent la MÊME période, et s'ils s'écrivaient des durées différentes
        l'un des deux mentirait. L'aiguille compte donc les deux occurrences. */
  expect(vide.match(/<strong class="ot-vide-nombre">31<\/strong>/g) || []).toHaveLength(2)
  expect(vide).toContain('journée')
  expect(vide).toContain('seuls les couples entrée')
  expect(vide).toContain('travaillées sur')
  expect(vide).toContain('aucune ne dépasse le seuil')
  //  la sortie : UN geste, celui qui change la cause
  //  le geste, pas l'aria-label de la flèche du filtre : `<button>` entier.
  expect(vide).toMatch(/<button type="button" class="ch-btn-contour">Période précédente<\/button>|class="ch-btn-contour">Période précédente/)
  //  et la table vide ne fait plus semblant d'avoir des colonnes
  expect(vide).not.toContain('ot-table-head')
  expect(vide.match(/role="status"/g)).toHaveLength(2)
  const plein = renderToStaticMarkup(<OvertimeDashboard {...props({})} />)
  expect(plein).toContain('ot-table-head')
  expect(plein).not.toContain('ot-vide')
})

it('fait reculer la période depuis l’état vide, et effacer la recherche du sien', async () => {
  const p = props({ rows: [], setDate: vi.fn() })
  await monter(p)
  await toucher(parTexte(host, 'Période précédente'))
  //  mensuel, 2026-10-23 → premier jour du mois précédent : c'est `shift(-1)`,
  //  le MÊME que la flèche du filtre — pas un second calcul d'un autre bord.
  expect(p.setDate).toHaveBeenCalledWith('2026-09-01')

  const avecRecherche = props({})
  await monter(avecRecherche)
  const champ = host.querySelector('.ot-search input')
  const setValeur = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  ).set
  await act(async () => {
    setValeur.call(champ, 'zzz')
    champ.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(host.textContent).toContain('Aucun employé ne correspond à la recherche.')
  //  `textContent` et non le HTML : React coupe `employé{'s'}` d'un commentaire
  //  et une aiguille sur la chaîne crue chercherait un mot qui n'existe pas.
  expect(host.textContent).toContain('2 employés ont des heures')
  const geste = parTexte(host, 'Effacer la recherche')
  expect(geste).toBeTruthy()
  await toucher(geste)
  expect(host.querySelector('.ot-search input').value).toBe('')
  expect(host.querySelector('.ot-vide')).toBeNull()
})
