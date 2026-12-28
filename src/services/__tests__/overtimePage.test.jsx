// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import HeuresSupplementaires from '../../pages/HeuresSupplementaires'

const mocks = vi.hoisted(() => ({
  calculate: vi.fn(),
  save: vi.fn(),
  /*  ⚖️ LES RÉGLAGES LUS, RÉGLABLES PAR TEST (13/12/2026).
      Un mock figé à 25 / 50 ne pouvait pas décrire le cas signalé : un réglage
      DÉJÀ EN BASE sous le plancher légal (10 %). C'est pourtant ce cas qui
      laissait le produit « dire non et payer quand même ». */
  settings: vi.fn(),
  toggleTheme: vi.fn(),
  fail: false,
  /*  LA LIGNE DE L'ENTREPRISE, telle que le rail la veut. Deux champs y sont
        comptables et pas décoratifs : `logo_url` (sans lui, la pastille retombe
        sur la lettre et l'aiguille ci-dessous n'a rien à lire) et
        `module_heures_supplementaires` (la fabrique de sections du rail garde la
        rubrique par ce drapeau). L'adresse est PUBLIQUE : `PhotoSignee` la laisse
        telle quelle, donc le test peint l'image sans simposer un `storage`. */
  entreprise: {
    id: 'ent',
    name: 'Usine Sokale',
    code: 'SOK',
    /*  🚧 ROUND 185 — le pays n'est pas décoratif : il porte le plafond
          journalier (12 h au Bénin, art. 146). Sans lui, la section « Plafond
          journalier » n'affiche pas de champ et le test ne prouve rien. */
    country_code: 'BJ',
    logo_url:
      'https://exemple.supabase.co/storage/v1/object/public/photos/sokale.png',
    module_heures_supplementaires: true,
  },
}))
mocks.settings.mockResolvedValue({
  settings: { rate_normal: 25, rate_major: 50, overtime_major_after_hours: 2 },
  provenance: { origine: 'entreprise', motif: 'test' },
})

vi.mock('../../contexts/ThemeContext', () => ({
  //  `toggleTheme` est lu par la page pour BRANCHER la commande de la barre :
  //  un mock qui ne rendrait que `darkMode` laisserait `surTheme` indéfini, et
  //  le composant le remplacerait par son neutre — l'aiguille du thème ne
  //  pourrait plus rien dire.
  useTheme: () => ({ darkMode: false, toggleTheme: mocks.toggleTheme }),
}))
vi.mock('../../components/PageHeader', () => ({ default: () => null }))
vi.mock('../holidayService', () => ({
  default: { isHoliday: async () => null },
}))
vi.mock('../featureService', () => ({
  FEATURES: { HEURES_SUPPLEMENTAIRES: 'overtime' },
  default: {
    hasFeature: async () => true,
    getOvertimeSettings: async () => ({
      rate_normal: 25,
      rate_major: 50,
      overtime_major_after_hours: 2,
    }),
    //  ⚠️ Depuis G7, la page lit la version AVEC ORIGINE : `getOvertimeSettings`
    //  fusionne les défauts avec la ligne en base et perd le fait qu'un seuil
    //  ait été choisi. Le mock doit donc exposer le même contrat que le vrai
    //  service (settings + provenance), sinon la page ne reçoit rien.
    getOvertimeSettingsAvecOrigine: () => mocks.settings(),
    loadSchedules: async () => [],
    calculateOvertimeForEmployeeDay: mocks.calculate,
    saveOvertimeSettings: mocks.save,
  },
}))
/*  LE PROJETEUR — pourquoi le harnais doit CONNAÎTRE la liste des colonnes.
    Un faux `select: () => query` qui jette l'argument rend invisible la leçon
    écrite dans la page Absences : « la requête ne DEMANDAIT PAS `logo_url` ».
    Une mock qui renvoie de toute façon la ligne complète ne peut jamais être
    contredit par un `select('id, name')` — et l'aiguille de l'image resterait
    verte avec le défaut d'origine. Le harnais suit donc le contrat : `*` rend la
    ligne telle quelle, une liste la réduit à ses colonnes. */
function projection(colonnes, ligne) {
  if (!ligne || !colonnes || colonnes.includes('*')) return ligne
  const gardes = colonnes.split(',').map((c) => c.trim())
  return Object.fromEntries(
    Object.entries(ligne).filter(([champ]) => gardes.includes(champ)),
  )
}

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: (table) => {
      /*  Les colonnes demandées vivent dans LA CHAÎNE, pas dans une variable de
            module : deux requêtes en concurrence ne doivent pas se marcher sur la
            liste, sinon le projecteur mentirait sur l'une des deux. */
      let colonnesDemandees = ''
      const query = {
        select: (colonnes) => {
          colonnesDemandees = colonnes
          return query
        },
        eq: () => query,
        in: () => query,
        gte: () => query,
        lte: () => query,
        order: () => query,
        /*  `maybeSingle` est le terminal que la page emploie pour la ligne du
            RAIL d'un compte non super (la politique d'accès ne lui laisse pas
            lire la table entière). Un harnais qui ne connaît que `range` fait
            planter la page sur `requete.eq(...).maybeSingle is not a function` :
            le mock suit le contrat du composant, pas l'inverse. */
        maybeSingle: async () =>
          table === 'enterprises'
            ? { error: null, data: projection(colonnesDemandees, mocks.entreprise) }
            : { error: null, data: null },
        single: async () =>
          table === 'enterprises'
            ? { error: null, data: projection(colonnesDemandees, mocks.entreprise) }
            : { error: null, data: null },
        range: async () => ({
          error: mocks.fail ? new Error('offline') : null,
          data:
            table === 'enterprises'
              ? [projection(colonnesDemandees, mocks.entreprise)]
              : (
            table === 'employees'
              ? [
                  {
                    id: 'a',
                    enterprise_id: 'ent',
                    first_name: 'Amina',
                    photo_url: '/profile-amina.jpg',
                    last_name: 'D.',
                  },
                ]
              : table === 'attendances'
                ? [
                    {
                      employee_id: 'a',
                      check_type: 'in',
                      check_time: '2026-10-22T22:00:00Z',
                    },
                    {
                      employee_id: 'a',
                      check_type: 'out',
                      check_time: '2026-10-23T07:00:00Z',
                    },
                    {
                      employee_id: 'a',
                      check_type: 'in',
                      check_time: '2026-10-23T09:00:00Z',
                    },
                    {
                      employee_id: 'a',
                      check_type: 'out',
                      check_time: '2026-10-23T18:00:00Z',
                    },
                  ]
                : []
            ),
        }),
      }
      return query
    },
  },
}))
let root, host
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-10-23T12:00:00Z'))
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  mocks.fail = false
  mocks.calculate.mockReset().mockImplementation(({ totalWorkedSeconds }) => ({
    contractualSeconds: 28800,
    totalOvertimeSeconds: Math.max(0, totalWorkedSeconds - 28800),
    overtimeSeconds: Math.max(0, totalWorkedSeconds - 28800),
    rateApplied: 25,
  }))
  mocks.save.mockReset().mockResolvedValue(true)
  /*  ⚠️ Remis à son état « conforme » avant chaque test : un test qui pose un
      réglage illégal ne doit pas le laisser au suivant. */
  mocks.settings.mockReset().mockResolvedValue({
    settings: { rate_normal: 25, rate_major: 50, overtime_major_after_hours: 2 },
    provenance: { origine: 'entreprise', motif: 'test' },
  })
  localStorage.setItem(
    'admin',
    JSON.stringify({ role: 'admin', enterprise_id: 'ent' }),
  )
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
  }
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  vi.restoreAllMocks()
  vi.useRealTimers()
})
/*  Le chemin d'entrée est une aiguille en soi : le rail allume sa rubrique en
    comparant `item.path` au `pathname` du routeur. Monté à `/`, aucun item ne
    s'allume — et un rail qui ne sait pas où il est n'est pas un rail. */
async function mount(chemin = '/') {
  await act(async () =>
    root.render(
      <MemoryRouter initialEntries={[chemin]}>
        <HeuresSupplementaires />
      </MemoryRouter>,
    ),
  )
}
/*  Remonter sur une AUTRE adresse demande une RACINE neuve : React refuse
    `render` sur un root démonté (« Cannot update an unmounted root »), et ce
    n'est pas un caprice du harnais — c'est la garantie que deux rendus ne se
    partagent pas l'arbre. Le conteneur, lui, reste le même. */
async function remount(chemin) {
  await act(async () => root.unmount())
  root = createRoot(host)
  await mount(chemin)
}

async function click(text) {
  const button = [...host.querySelectorAll('button')].find(
    (b) => b.textContent === text,
  )
  expect(button).toBeTruthy()
  await act(async () => button.click())
}
it('uses the engine separately for every day of the month and aggregates overnight work once', async () => {
  await mount()
  mocks.calculate.mockClear()
  await click('Mois')
  const calls = mocks.calculate.mock.calls.map(([arg]) => arg)
  expect(calls).toHaveLength(31)
  expect(calls.find((c) => c.dateStr === '2026-10-22').totalWorkedSeconds).toBe(
    32400,
  )
  expect(calls.find((c) => c.dateStr === '2026-10-23').totalWorkedSeconds).toBe(
    32400,
  )
  expect(host.querySelectorAll('.ot-employee')).toHaveLength(1)
  expect(host.querySelector('.ot-stats').textContent).toContain('18h')
  expect(host.querySelector('.ot-stats').textContent).toContain('2h')
})
it('⚖️ le taux ne descend pas sous le plancher du pays — et le champ le dit', async () => {
  /*  ⚠️ LE DÉFAUT SIGNALÉ LE 13/12/2026, testé en tant qu'EN-NOUS (Bénin).
   *
   *     « Pourquoi quand je change la règle, ça m'autorise de descendre en
   *       dessous des taux acceptés par la loi béninoise ? »
   *
   *     Le champ portait `min="0.01"` : l'écran acceptait donc 10 %, 5 %, 1 %
   *     pour la première tranche, alors que l'article 147 pose 12 % comme
   *     PLANCHER. Le service refusait après coup, mais l'écran, lui, n'avait
   *     jamais dit quel chiffre était le bon.
   *
   *     La borne basse du champ est maintenant le plancher du pays, lu dans la
   *     fiche (aucun chiffre écrit dans le composant), et la phrase sous le
   *     champ nomme le minimum ET son article.
   *
   *  ⚠️ CE QUE CE TEST NE PEUT PAS PROUVER : jsdom n'applique pas `min` à la
   *     frappe. On vérifie donc la BORNE (l'attribut) et la PHRASE ; le refus
   *     lui-même est prouvé par le module, plus bas. */
  await mount()
  await click('Règles de calcul')
  const borne = (id) => host.querySelector(`#ot-${id}`).getAttribute('min')
  expect(borne('rate_normal'), 'art. 147 : 12 %').toBe('12')
  expect(borne('rate_major'), 'art. 147 : 35 %').toBe('35')
  expect(borne('rate_sunday'), 'art. 147 : 50 %').toBe('50')
  expect(borne('rate_holiday'), 'art. 147 : 50 %').toBe('50')

  const phrase = host
    .querySelector('#ot-rate_normal')
    .parentElement.querySelector('.ot-plancher')
  expect(phrase.textContent).toContain('minimum légal 12 %')
  expect(phrase.textContent).toContain('art. 147')
})

it('preserves draft on save failure and makes the rules explanations collapsible', async () => {
  await mount()
  await click('Règles de calcul')
  expect(host.querySelector('dialog[open]')).toBeTruthy()
  expect(host.querySelectorAll('dialog .ec-cultural-band')).toHaveLength(2)
  /*  🚧 ROUND 185 — CINQ SECTIONS, ET L'ORDRE COMPTE.
      ⚠️ Le plafond journalier est passé en PREMIÈRE section, avant le
         déclenchement : ce sont deux notions que le produit confondait, et
         l'ordre les sépare visuellement. Une journée au-delà du plafond n'est
         pas « plus d'heures sup », c'est une journée hors cadre légal. */
  expect(host.querySelectorAll('dialog .ot-rules-section')).toHaveLength(5)
  expect(
    host.querySelectorAll('.ot-rules-section')[0].querySelector('#ot-plafond_journalier_heures'),
  ).toBeTruthy()
  expect(
    host
      .querySelectorAll('.ot-rules-section')[3]
      .querySelector('#ot-rate_sunday'),
  ).toBeTruthy()
  //  ⏰ Seuil et alerte : deux objets distincts, dans leur propre section.
  expect(host.querySelector('#ot-weekly_threshold')).toBeTruthy()
  expect(host.querySelector('#ot-alerte_hebdo_activee').checked).toBe(false)
  expect(host.querySelector('dialog details[open]')).toBeNull()
  expect(host.querySelector('label[for="ot-rate_normal"]')).toBeTruthy()
  mocks.save.mockRejectedValueOnce(new Error('offline'))
  await click('Sauvegarder')
  expect(host.querySelector('dialog[open]')).toBeTruthy()
  /*  ⚠️ LE REFUS SE LIT DANS LE TIROIR (13/12/2026).
      Il partait en `toast`, et un toast s'affiche SOUS une `<dialog>` modale :
      on ne voyait qu'une tache à travers le voile. Le voici à sa place — et il
      dit trois choses : que RIEN n'a été enregistré, pourquoi, et que la saisie
      est conservée. */
  const refus = host.querySelector('dialog .ot-rules-avis')
  expect(refus, 'le refus est dans le tiroir').toBeTruthy()
  expect(refus.getAttribute('role')).toBe('alert')
  expect(refus.className).toContain('ot-rules-avis--refus')
  expect(refus.textContent).toContain('Rien n’a été enregistré')
  expect(refus.textContent).toContain('conservées')
  expect(
    [...host.querySelectorAll('button')].find(
      (b) => b.textContent === 'Sauvegarder',
    ).disabled,
  ).toBe(false)

  await click('Sauvegarder')
  /*  ⚠️ LE SUCCÈS SE LIT AUSSI, ET LE TIROIR NE SE REFERME PLUS TOUT SEUL.
      Fermer sur un silence faisait réussir un enregistrement exactement comme
      un échec. L'avis dit « Enregistré », le bouton devient « Fermer », et
      c'est un GESTE qui referme la fenêtre. */
  const succes = host.querySelector('dialog .ot-rules-avis')
  expect(succes.className).toContain('ot-rules-avis--succes')
  expect(succes.textContent).toContain('Enregistré')
  expect(host.querySelector('dialog[open]'), 'le tiroir reste ouvert').toBeTruthy()
  /*  ⚠️ CE TEST VERROUILLAIT LA CONCEPTION QUI A PRODUIT LES DEUX « FERMER »
      (14/12/2026). Il exigeait que « Sauvegarder » DISPARAISSE après un
      succès — et comme « Annuler » devenait « Fermer » au même moment, l'écran
      se retrouvait avec deux « Fermer » et aucun moyen d'enregistrer à nouveau.
      Le fondateur l'a vu sur sa capture.
      ⚠️ Ce qui était juste dans l'intention reste : on ne réécrit pas une fois
         de plus ce qui vient d'être écrit. Mais on l'obtient en DÉSACTIVANT le
         bouton, pas en le remplaçant par son voisin : il garde sa place, son
         mot et son rôle, et c'est son état qui parle. */
  const pleine = [...host.querySelectorAll('button')]
    .find((b) => /^(Sauvegarder|Enregistré)$/.test(b.textContent.trim()))
  expect(pleine, 'la pleine reste à sa place').toBeTruthy()
  expect(pleine.textContent.trim()).toBe('Enregistré')
  expect(pleine.disabled, 'et elle ne réécrit plus').toBe(true)

  //  Un seul geste pour sortir, et il s'appelle « Fermer ».
  const sorties = [...host.querySelectorAll('button')]
    .filter((b) => b.textContent.trim() === 'Fermer')
  expect(sorties, 'un seul Fermer').toHaveLength(1)
  await act(async () => sorties[0].click())
  expect(host.querySelector('dialog[open]')).toBeNull()
})
it('⚠️ un RESPONSABLE d’entreprise ouvre les règles — comme un admin', async () => {
  /*  ⚠️ LE DÉFAUT, MESURÉ EN BASE LE 13/12/2026.
   *
   *     La page autorisait `canEdit` à `super_admin` et `admin`. Les deux
   *     comptes qui administrent EN-NOUS et la Pharmacie Blanche Gomes portent
   *     le rôle `manager` — que le produit appelle « Responsable ». Ils
   *     voyaient donc les heures supplémentaires sans jamais pouvoir régler
   *     les seuils et les taux.
   *
   *     La base ne protégeait rien de plus : `overtime_settings` est gardée par
   *     `admin_has_access_to_enterprise`, qui vérifie l'APPARTENANCE, pas le
   *     rôle. Le bouton manquait, l'écriture était permise. */
  localStorage.setItem(
    'admin',
    JSON.stringify({ role: 'manager', enterprise_id: 'ent' }),
  )
  await mount()
  const bouton = [...host.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === 'Règles de calcul',
  )
  expect(bouton, 'un responsable doit voir les règles').toBeTruthy()
  await act(async () => bouton.click())
  expect(host.querySelector('dialog[open]')).toBeTruthy()
})

it('un compte sans droit d’écriture ne voit pas les règles', async () => {
  localStorage.setItem(
    'admin',
    JSON.stringify({ role: 'viewer', enterprise_id: 'ent' }),
  )
  await mount()
  const bouton = [...host.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === 'Règles de calcul',
  )
  expect(bouton).toBeUndefined()
})

it('refuses to activate the weekly alert without a usable threshold', async () => {
  await mount()
  await click('Règles de calcul')

  const caseAlerte = host.querySelector('#ot-alerte_hebdo_activee')
  await act(async () => caseAlerte.click())
  expect(caseAlerte.checked).toBe(true)

  //  Aucun seuil saisi : la sauvegarde doit refuser plutôt que d'enregistrer
  //  une alerte qui ne pourrait jamais se déclencher.
  mocks.save.mockClear()
  await click('Sauvegarder')
  expect(mocks.save).not.toHaveBeenCalled()
  expect(host.querySelector('dialog[open]')).toBeTruthy()
})

it('saves the threshold and the activation as two distinct values', async () => {
  await mount()
  await click('Règles de calcul')

  const seuil = host.querySelector('#ot-weekly_threshold')
  const setValeur = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  ).set
  await act(async () => {
    setValeur.call(seuil, '45')
    seuil.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await act(async () => host.querySelector('#ot-alerte_hebdo_activee').click())

  mocks.save.mockClear()
  mocks.save.mockResolvedValue(true)
  await click('Sauvegarder')

  expect(mocks.save).toHaveBeenCalledTimes(1)
  const [, payload] = mocks.save.mock.calls[0]
  expect(payload.weekly_threshold).toBe(45)
  expect(payload.alerte_hebdo_activee).toBe(true)
})

it('does not turn query errors into a zero-hours result and supports retry', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.fail = true
  await mount()
  expect(host.querySelector('[role="alert"]').textContent).toContain(
    'Impossible de charger',
  )
  expect(host.querySelector('.ot-stats')).toBeNull()
  mocks.fail = false
  await click('Réessayer')
  expect(host.querySelector('[role="alert"]')).toBeNull()
  expect(host.querySelector('.ot-stats')).toBeTruthy()
})

it('fails closed when the overtime engine returns no result before schedule access', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  mocks.calculate.mockReturnValueOnce(undefined)
  await mount()
  expect(mocks.calculate).toHaveBeenCalled()
  expect(host.querySelector('[role="alert"]').textContent).toContain(
    'Impossible de charger',
  )
  expect(host.querySelector('.ot-stats')).toBeNull()
})

it('shows the existing employee photo in overtime results', async () => {
  await mount()
  expect(host.querySelector('.ot-avatar img').getAttribute('src')).toBe(
    '/profile-amina.jpg',
  )
})

// ─────────────────────────────────────────────────────────────────────────────
//  G7 / V-B3 — « contrôle indisponible », sur l'écran qui affiche des heures
// ─────────────────────────────────────────────────────────────────────────────
//
//  Le défaut d'origine n'était pas dans la logique : la page affichait des
//  heures et un seuil sans jamais dire que le contrôle hebdomadaire n'était
//  pas fait. Un tableau plein de chiffres muet là-dessus se lit comme une
//  conformité constatée.

/*  ⚠️ CE QUI A CHANGÉ LE 13/12/2026, ET POURQUOI CES TROIS TESTS PARTENT.
 *
 *     Ils verrouillaient la BANDE de verdict du contrôle hebdomadaire :
 *     « Heures supplémentaires — contrôle indisponible », « Origine à
 *     confirmer ». Le responsable a demandé de retirer tout ce bloc de la
 *     page, pour la refaire ensuite étape par étape. La décision est
 *     assumée : ces trois assertions décrivent un écran qui n'existe plus.
 *
 *     ⚠️ CE QUI N'EST PAS PERDU POUR AUTANT : la lecture de l'origine
 *        (`provenance`) et la distinction « seuil choisi » / « défaut produit »
 *        restent dans `featureService` et dans ses tests. C'est l'AFFICHAGE
 *        qui part, pas la règle.
 */

/*  ──────────────────────────────────────────────────────────────────────────
    LA BARRE ET SON RAIL — la demande du 27/11 : « ramène la sidebar + son rail
    dans cette page, et n'oublie pas d'afficher les images des entreprises qui y
    sont ». Trois aiguilles, et elles ne sont pas décoratives :

      · la barre doit être ENFANT DIRECT de `.coque-admin` — `SidebarUnique.css`
        pose le registre par-dessus la page avec `.coque-admin > .sb`. Un wrapper
        de plus, et la barre redevient un flex-item qui ôte 254 px au `main` à
        chaque dépliage (la faute du 08/11, écrite dans CoqueAdmin.jsx) ;
      · la rubrique allumée se lit sur le CHEMIN du routeur, pas sur une classe
        que le rail porte tout le temps : la même page montée ailleurs doit
        allumer une autre rubrique, sinon l'aiguille ne verrouille rien ;
      · « l'image de l'entreprise » est un fait de REQUÊTE, pas de maquette : la
        pastille lit `logo_url`, et un `select('id, name')` laisse la lettre du
        nom à l'écran sans jamais dire qu'il a manqué une colonne. Le harnais ne
        fournit cette ligne que par `maybeSingle` — le terminal du compte
        d'entreprise — donc supprimer la branche non super du chargement éteint
        la bande et fait rougir ici, pas dans un commentaire.
    ────────────────────────────────────────────────────────────────────────── */
it('monte la barre et son rail autour de la page, allumés à sa rubrique', async () => {
  await mount('/heures-supplementaires')
  const barre = host.querySelector('.coque-admin > .sb')
  expect(
    barre,
    'la barre n’est plus enfant direct de `.coque-admin` : le registre va de nouveau manger 254 px au lieu de passer par-dessus',
  ).toBeTruthy()
  expect(barre.querySelector('.sb-rail'), 'la barre est là, son rail a disparu').toBeTruthy()
  expect(
    [...barre.querySelectorAll('.sb-rail-item.is-actif')].map((b) => b.getAttribute('aria-label')),
    'le rail ne sait pas sur quelle rubrique il est',
  ).toEqual(['Paie'])
  expect(host.querySelector('.eb-detail')?.textContent).toContain('Bénin')
  expect(host.querySelector('.eb-detail')?.textContent).toContain('23 octobre 2026')

  //  Et l'aiguille ci-dessus n'est pas une coutume : montée à une autre adresse,
  //    la même barre doit allumer AUTRE chose.
  await remount('/pointages')
  expect(
    [...host.querySelectorAll('.sb-rail-item.is-actif')].map((b) => b.getAttribute('aria-label')),
  ).toEqual(['Temps de travail'])
})

it('peint l’IMAGE de l’entreprise dans la barre, pas sa lettre', async () => {
  await mount('/heures-supplementaires')
  const bande = host.querySelector('.sb-rail .se-bande')
  expect(
    bande,
    'pas de bande d’entreprise dans le rail : la page ne monte plus ses entreprises pour ce rôle',
  ).toBeTruthy()
  const image = bande.querySelector('img')
  expect(
    image,
    'la pastille retombe sur la lettre du nom : `logo_url` n’arrive pas jusqu’à la barre (la requête ne le demande pas, ou la liste est vide)',
  ).toBeTruthy()
  expect(image.getAttribute('src')).toContain(
    '/storage/v1/object/public/photos/sokale.png',
  )
  expect(bande.querySelector('.se-bande-nom')?.textContent).toBe('Usine Sokale')
})

it('garde les étages du tiroir en ordre : corps scrollable entre l’en-tête et le pied', async () => {
  await mount('/heures-supplementaires')
  await click('Règles de calcul')
  const tiroir = host.querySelector('dialog.ot-drawer')
  expect(tiroir, 'le tiroir des règles ne s’est pas ouvert').toBeTruthy()
  /*  L'ORDRE est le défaut du 27/11 : le pied est peint APRÈS le corps, donc un
        corps qui déborde (sans `overflow-y`) se retrouve RAYÉ par le pied et la
        bande du bas — le dernier réglage du tiroir devenait illisible et
        hors d'écran. Rendre le pied ou la bande premier enfant ne se voit pas
        à l'œil sur une capture de 600 px de haut ; ça se verrouille ici. */
  expect([...tiroir.querySelectorAll(':scope > div')].map((d) => d.className)).toEqual([
    'ec-cultural-band ec-cultural-top',
    'ot-rules-header',
    'ot-rules-body',
    'ot-rules-footer',
    'ec-cultural-band ec-cultural-bottom',
  ])
})

it('⚖️ un taux stocké sous la loi est ANNONCÉ dans le tiroir, avec le taux appliqué', async () => {
  /*  ⚠️ LE DÉFAUT DU 13/12/2026, SA SECONDE MOITIÉ : « tu l'enregistres quand
      même et tu l'appliques quand même ».
      · Le refus d'écriture est prouvé ailleurs (aucun `update` sur 10 %).
      · Le fait que le CALCUL ne descende plus sous le plancher est prouvé par
        `tauxStockesSousLePlancher`.
      · Ce qui manquait encore : le DIRE. La personne lisait « 20 % » dans son
        champ, le produit payait 35 %, et rien n'expliquait l'écart.
      ⚠️ On vérifie donc que le tiroir nomme le chiffre déclaré ET le chiffre
      appliqué — pas seulement « c'est non conforme ». */
  mocks.settings.mockResolvedValueOnce({
    settings: { rate_normal: 10, rate_major: 20, rate_sunday: 60, rate_holiday: 60, daily_threshold: 8 },
    provenance: { origine: 'entreprise', motif: 'test' },
  })
  await mount()
  await click('Règles de calcul')
  const bloc = host.querySelector('dialog .ot-releve')
  expect(bloc, 'l’écart est écrit dans le tiroir').toBeTruthy()
  const texte = bloc.textContent
  expect(texte).toContain('Votre réglage passe sous la loi')
  expect(texte).toContain('ne les paie pas')
  expect(texte).toContain('déclaré 10 %')
  expect(texte).toContain('appliqué 12 %')
  expect(texte).toContain('déclaré 20 %')
  expect(texte).toContain('appliqué 35 %')
  /*  ⚠️ Et les taux DÉJÀ conformes ne sont pas listés : un avertissement qui
      nomme aussi ce qui va bien dilue ce qui ne va pas. */
  expect(texte).not.toContain('taux dimanche')
})

it('⚖️ le clavier est LIBRE, et l’alerte rouge dit le plancher', async () => {
  /*  ⚠️ CE TEST DISAIT L'INVERSE, ET C'ÉTAIT MON ERREUR (13/12/2026).
      J'avais écrit ici que la frappe devait être « ramenée au plancher ». À
      l'usage, cela donnait : sélectionner « 25 », taper « 1 » → le champ passe
      à « 12 », puis le « 0 » donne « 120 ». Impossible d'écrire 10 %, curseur
      qui saute, il ne reste que les flèches. Le fondateur l'a dit en une
      phrase : « je ne peux écrire les chiffres dans les champs ».
      ⚠️ Ce qui est exigé maintenant : la frappe passe TELLE QUELLE, et
      l'avertissement est un MESSAGE rouge sous le champ — pas un clavier
      verrouillé. */
  const { act } = await import('react')
  await mount()
  await click('Règles de calcul')
  const champ = host.querySelector('#ot-rate_normal')
  const frapper = async (valeur) => {
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, 'value',
      ).set
      setter.call(champ, valeur)
      champ.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  await frapper('10')
  expect(champ.value, 'la frappe est respectée, pas réécrite').toBe('10')

  /*  ⚠️ Et l'alerte est là, nommée : le chiffre, le plancher, l'article. */
  const alerte = host.querySelector('#ot-rate_normal')
    .closest('.ot-champ')
    .querySelector('.ot-plancher-alerte')
  expect(alerte, 'l’alerte rouge est sous le champ').toBeTruthy()
  expect(alerte.getAttribute('role')).toBe('alert')
  expect(alerte.textContent).toContain('10 %')
  expect(alerte.textContent).toContain('12 %')
  expect(alerte.textContent).toContain('art. 147')

  /*  ⚠️ Au-dessus du plancher, l'alerte disparaît : un avertissement qui reste
      après correction fait douter de la correction. */
  await frapper('60')
  expect(champ.value).toBe('60')
  expect(host.querySelector('#ot-rate_normal').closest('.ot-champ')
    .querySelector('.ot-plancher-alerte')).toBeNull()
})

/*  ═══════════════════════════════════════════════════════════════════════════
    LA CAPTURE DU 14/12/2026, REJOUÉE
    Le fondateur a changé un TAUX (11), cliqué Sauvegarder, et lu :
    « Rien n'a été enregistré — plafond journalier ». Personne n'avait touché
    au plafond. Le plafond valait `null` en base — la valeur légitime pour
    « laisser vide, on prend celui du pays » — et `Number(null)` vaut 0 : mon
    garde-fou y voyait une saisie de zéro.
    Ces deux tests montent l'écran pour de vrai. Un test qui lit le source
    n'aurait jamais attrapé ça : le source était bien écrit, c'est la valeur
    qui ne voulait pas dire ce que je croyais.
    ═══════════════════════════════════════════════════════════════════════════ */
it('un plafond vide (null) ne bloque pas la sauvegarde d’un taux', async () => {
  mocks.settings.mockResolvedValue({
    settings: {
      rate_normal: 25,
      rate_major: 50,
      overtime_major_after_hours: 2,
      plafond_journalier_heures: null,
    },
    provenance: { origine: 'entreprise', motif: 'test' },
  })
  await mount()
  await click('Règles de calcul')

  mocks.save.mockClear()
  mocks.save.mockResolvedValue({ ok: true, motif: null })
  await click('Sauvegarder')

  //  ⚠️ C'est la ligne qui échouait : le garde-fou refusait avant l'envoi.
  expect(mocks.save).toHaveBeenCalledTimes(1)
  const avis = host.querySelector('.ot-rules-avis')
  expect(avis, 'un avis doit dire ce qui s’est passé').toBeTruthy()
  expect(avis.textContent).not.toContain('plafond journalier')
})

it('sous le plancher légal, le taux n’est PAS envoyé — et le refus dit pourquoi', async () => {
  mocks.settings.mockResolvedValue({
    settings: { rate_normal: 25, rate_major: 50, overtime_major_after_hours: 2 },
    provenance: { origine: 'entreprise', motif: 'test' },
  })
  await mount()
  await click('Règles de calcul')

  const champ = host.querySelector('#ot-rate_normal')
  const setValeur = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  ).set
  await act(async () => {
    setValeur.call(champ, '11')
    champ.dispatchEvent(new Event('input', { bubbles: true }))
  })

  mocks.save.mockClear()
  await click('Sauvegarder')

  /*  ⚠️ LE CŒUR DE LA DEMANDE : « ne sauvegarde pas, et dis à l'utilisateur
      que tu ne sauvegardes et tu dis la raison ». La requête ne part donc pas —
      on ne laisse pas la base refuser ce que l'écran sait déjà. */
  expect(mocks.save).not.toHaveBeenCalled()
  const avis = host.querySelector('.ot-rules-avis')
  expect(avis.textContent).toContain('Je n’enregistre pas')
  expect(avis.textContent).toContain('11')
  expect(avis.textContent).toContain('12')
})

it('au-dessus du plancher, la sauvegarde part vraiment — et le succès le dit', async () => {
  mocks.settings.mockResolvedValue({
    settings: {
      rate_normal: 25,
      rate_major: 50,
      overtime_major_after_hours: 2,
      plafond_journalier_heures: null,
    },
    provenance: { origine: 'entreprise', motif: 'test' },
  })
  await mount()
  await click('Règles de calcul')

  const champ = host.querySelector('#ot-rate_normal')
  const setValeur = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  ).set
  await act(async () => {
    setValeur.call(champ, '35')
    champ.dispatchEvent(new Event('input', { bubbles: true }))
  })

  mocks.save.mockClear()
  mocks.save.mockResolvedValue({ ok: true, motif: null })
  await click('Sauvegarder')

  expect(mocks.save).toHaveBeenCalledTimes(1)
  const [, payload] = mocks.save.mock.calls[0]
  expect(payload.rate_normal).toBe(35)
  const avis = host.querySelector('.ot-rules-avis')
  expect(avis.className).toContain('succes')
  expect(avis.textContent).toContain('Enregistré')
  expect(avis.textContent).toContain('tels quels')
})

/*  ═══════════════════════════════════════════════════════════════════════════
    CE QUE LA SORTIE DU TIROIR DOIT FAIRE (14/12/2026)
    « Je tape un chiffre en dessous du taux légal, tu dis que tu n'enregistres
    pas, je sors, je reviens, et le chiffre est encore là. »
    Le fondateur a tranché plus loin que moi : un chiffre sous le plancher « ne
    doit pas survivre, pour la simple raison qu'il est en dessous ».
    ═══════════════════════════════════════════════════════════════════════════ */
it('un taux refusé ne survit pas à la sortie du tiroir', async () => {
  mocks.settings.mockResolvedValue({
    settings: { rate_normal: 25, rate_major: 50, overtime_major_after_hours: 2 },
    provenance: { origine: 'entreprise', motif: 'test' },
  })
  await mount()
  await click('Règles de calcul')

  const champ = host.querySelector('#ot-rate_normal')
  const setValeur = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value',
  ).set
  await act(async () => {
    setValeur.call(champ, '10')
    champ.dispatchEvent(new Event('input', { bubbles: true }))
  })
  expect(host.querySelector('#ot-rate_normal').value).toBe('10')

  //  On refuse…
  mocks.save.mockClear()
  await click('Sauvegarder')
  expect(mocks.save).not.toHaveBeenCalled()

  //  …puis on sort, et on revient.
  await click('Annuler')
  await click('Règles de calcul')

  /*  ⚠️ LA BASE N'A RIEN REÇU : le champ doit donc revenir à ce qui EST
      enregistré (25), et non garder la frappe refusée. L'écran ne doit jamais
      montrer un réglage qui n'existe pas. */
  expect(host.querySelector('#ot-rate_normal').value).toBe('25')
  expect(host.querySelector('.ot-rules-avis')).toBeNull()
})

it('après un enregistrement, il reste UN seul bouton pour sortir, et Sauvegarder existe encore', async () => {
  mocks.settings.mockResolvedValue({
    settings: { rate_normal: 25, rate_major: 50, overtime_major_after_hours: 2 },
    provenance: { origine: 'entreprise', motif: 'test' },
  })
  await mount()
  await click('Règles de calcul')

  mocks.save.mockClear()
  mocks.save.mockResolvedValue({ ok: true, motif: null })
  await click('Sauvegarder')

  const pied = host.querySelector('.ot-rules-footer')
  const libelles = [...pied.querySelectorAll('button')].map((b) => b.textContent.trim())
  /*  ⚠️ Défaut de la capture : après un succès, « Annuler » devenait « Fermer »
      ET « Sauvegarder » devenait « Fermer » — deux boutons identiques, et plus
      aucun moyen de sauvegarder à nouveau sans quitter. */
  /*  ⚠️ Le défaut n'était pas le MOT « Fermer », c'était le DOUBLON : deux
      boutons pour la même action, et « Sauvegarder » qui disparaissait. Il doit
      donc rester exactement UNE sortie, et la pleine doit garder sa place. */
  expect(libelles.filter((l) => /fermer/i.test(l)), 'une seule sortie').toHaveLength(1)
  expect(libelles, 'Sauvegarder ne se transforme pas en son voisin').toContain('Enregistré')
})
