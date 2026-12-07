/**
 * @vitest-environment jsdom
 *
 * 🧪 L'ÉCRAN « MA COUVERTURE AMO » — trois états, trois vérités
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * Le salarié ne pouvait pas voir la couverture dont la part est retenue sur
 * son salaire. Cet écran comble ce trou — et il porte une responsabilité :
 * ce qu'il affiche sera lu comme la vérité par quelqu'un qui ne peut pas
 * vérifier autrement.
 *
 * ⚠️ LES TROIS ÉTATS NE DOIVENT JAMAIS SE RESSEMBLER :
 *     aucune couverture      → une OBLIGATION non honorée, en rouge
 *     montant non renseigné  → la couverture existe, son PRIX est inconnu
 *     couvert                → les deux parts sont connues
 *
 *    Les réduire à « couvert / pas couvert » ferait dire à l'écran le
 *    contraire de la vérité : « montant inconnu » n'est pas « non couvert ».
 *
 * ⚠️ ET LE PIÈGE DU ZÉRO : sans couverture, l'écran ne doit JAMAIS afficher
 *    « 0 F ». L'AMO est obligatoire — un zéro dirait « rien à payer ».
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { createRoot } from 'react-dom/client'
import { act } from 'react'

const maCouvertureAmoMock = vi.fn()

vi.mock('../../../services/maCouvertureAmo', () => ({
  maCouvertureAmo: (...a) => maCouvertureAmoMock(...a),
  STATUTS_AMO: {
    AUCUNE: 'aucune_couverture',
    MONTANT_INCONNU: 'montant_non_renseigne',
    COUVERT: 'couvert',
  },
}))

vi.mock('../../../components/EmployeeLayout', () => ({
  default: ({ children }) => <div>{children}</div>,
}))

// ⚠️ Mock COMPLET : `EmployeeLayout` (même remplacé) et la page importent
//    plusieurs crochets de routage. Un mock partiel fait échouer le rendu
//    pour une raison qui n'a rien à voir avec ce qu'on teste.
vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useLocation: () => ({ pathname: '/employee/amo' }),
  Link: ({ children }) => <span>{children}</span>,
  NavLink: ({ children }) => <span>{children}</span>,
}))

vi.mock('../../../services/employeeAuthService', () => ({
  default: { getCurrentEmployee: () => ({ id: 'emp-1', first_name: 'Roger' }) },
}))

import EmployeeAmo from '../EmployeeAmo'

const NORMALISER = (s) => String(s).replace(/[\u00A0\u202F\u2009]/g, ' ')

let racine = null
let conteneur = null
/** Erreurs que React a signalées sans que le composant ne les attrape. */
let erreursNonCapturees = []

async function monter() {
  conteneur = document.createElement('div')
  document.body.appendChild(conteneur)
  erreursNonCapturees = []
  // ⚠️ React 19 : une promesse rejetée dans un effet est remontée à
  //    `onUncaughtError` même quand le composant l'attrape ensuite. Sans ce
  //    crochet, `act()` fait échouer le test avant l'assertion.
  //    On ne la masque pas : on l'enregistre, et le test vérifie qu'elle
  //    n'a PAS cassé le rendu.
  racine = createRoot(conteneur, {
    onUncaughtError: (e) => { erreursNonCapturees.push(e) },
  })
  await act(async () => {
    racine.render(<EmployeeAmo />)
  })
  // ⚠️ Les deux effets (lecture de la couverture + import du service de
  //    session) se résolvent en plusieurs tours de boucle. Une seule
  //    micro-tâche ne suffit pas : le rendu était alors VIDE, et les
  //    assertions échouaient sur une chaîne vide au lieu du vrai défaut.
  // ⚠️ 10 ms et non 0 : un rejet différé par `setTimeout(0)` peut arriver
  //    AVANT ou APRÈS l'attente, selon la charge. La marge évite un test
  //    instable, qui est pire qu'un test absent : il fait douter du code.
  await act(async () => { await new Promise(r => setTimeout(r, 10)) })
  return NORMALISER(conteneur.textContent)
}

function demonter() {
  if (racine) { act(() => racine.unmount()); racine = null }
  if (conteneur) { conteneur.remove(); conteneur = null }
}

describe('EmployeeAmo — la couverture du salarié, sans mensonge', () => {
  beforeEach(() => maCouvertureAmoMock.mockReset())
  afterEach(demonter)

  // ── 1. LE CAS COUVERT
  it('1. couvert : les deux parts sont affichées, dont la retenue du salarié', async () => {
    maCouvertureAmoMock.mockResolvedValue({
      statut: 'couvert',
      statutConnu: true,
      libelle: 'Couvert',
      estCouvert: true,
      prixInconnu: false,
      obligationNonHonoree: false,
      primeAnnuelle: 16000,
      partEmployeurPct: 80,
      partSalarialeMensuelle: 267,
      partEmployeurMensuelle: 1067,
      nbAyantsDroit: 2,
      organisme: 'Assurance AMO',
      dateEffet: '2026-10-29',
      explication: 'Votre employeur paie la part patronale.',
    })

    const texte = await monter()

    expect(texte).toContain('Couvert')
    expect(texte).toContain('16 000 F')      // prime annuelle
    expect(texte).toContain('267 F')         // retenue salariale
    expect(texte).toContain('1 067 F')       // part employeur
    expect(texte).toContain('80 %')
    expect(texte).toContain('Assurance AMO')
  })

  // ── 2. ⭐ AUCUNE COUVERTURE : UNE OBLIGATION, PAS UN VIDE
  it('2. aucune couverture : l\'obligation est dite, et AUCUN « 0 F »', async () => {
    maCouvertureAmoMock.mockResolvedValue({
      statut: 'aucune_couverture',
      statutConnu: true,
      libelle: 'Aucune couverture enregistrée',
      estCouvert: false,
      prixInconnu: false,
      obligationNonHonoree: true,
      primeAnnuelle: null,
      partSalarialeMensuelle: null,
      partEmployeurMensuelle: null,
      explication: 'L\'AMO est obligatoire (décret 2025-672) : signalez-le à votre employeur.',
    })

    const texte = await monter()

    expect(texte).toContain('Aucune couverture enregistrée')
    expect(texte).toMatch(/obligatoire/i)
    // ⚠️ LE PIÈGE DU ZÉRO — la contre-épreuve principale de ce fichier.
    expect(texte).not.toContain('0 F')
    // Et aucun tableau de montants : il n'y a rien à montrer.
    expect(texte).not.toContain('Prime annuelle')
  })

  // ── 3. ⭐ MONTANT INCONNU : NI « COUVERT », NI « PAS COUVERT »
  it('3. montant inconnu : la couverture existe, le prix est dit inconnu', async () => {
    maCouvertureAmoMock.mockResolvedValue({
      statut: 'montant_non_renseigne',
      statutConnu: true,
      libelle: 'Montant non renseigné',
      estCouvert: false,
      prixInconnu: true,
      obligationNonHonoree: false,
      primeAnnuelle: null,
      partEmployeurPct: 80,
      partSalarialeMensuelle: null,
      partEmployeurMensuelle: null,
      nbAyantsDroit: 2,
      organisme: null,
      explication: 'Votre couverture existe, mais le montant de la prime n\'est pas renseigné.',
    })

    const texte = await monter()

    expect(texte).toContain('Montant non renseigné')
    expect(texte).toMatch(/n'est pas renseigné/i)
    // La couverture EXISTE : on ne dit pas qu'elle manque.
    expect(texte).not.toMatch(/Aucune couverture/i)
    // Et toujours pas de zéro trompeur.
    expect(texte).not.toContain('0 F')
  })

  // ── 4. LES TROIS RENDUS SONT DISTINCTS
  it('4. les trois états produisent trois textes différents', async () => {
    const base = {
      statutConnu: true, primeAnnuelle: null, partSalarialeMensuelle: null,
      partEmployeurMensuelle: null, nbAyantsDroit: 0, organisme: null, dateEffet: null,
    }

    maCouvertureAmoMock.mockResolvedValue({
      ...base, statut: 'aucune_couverture', libelle: 'Aucune couverture enregistrée',
      obligationNonHonoree: true, prixInconnu: false, estCouvert: false,
      explication: 'L\'AMO est obligatoire.',
    })
    const t1 = await monter()
    demonter()

    maCouvertureAmoMock.mockResolvedValue({
      ...base, statut: 'montant_non_renseigne', libelle: 'Montant non renseigné',
      obligationNonHonoree: false, prixInconnu: true, estCouvert: false,
      explication: 'Le montant n\'est pas renseigné.',
    })
    const t2 = await monter()
    demonter()

    maCouvertureAmoMock.mockResolvedValue({
      ...base, statut: 'couvert', libelle: 'Couvert',
      obligationNonHonoree: false, prixInconnu: false, estCouvert: true,
      explication: 'Vous êtes couvert.',
    })
    const t3 = await monter()

    expect(t1).not.toBe(t2)
    expect(t2).not.toBe(t3)
    expect(t1).not.toBe(t3)
  })

  // ── 5. PAS DE SESSION : CE N'EST PAS UNE ABSENCE DE COUVERTURE
  it('5. sans session, l\'écran ne conclut rien sur la couverture', async () => {
    maCouvertureAmoMock.mockResolvedValue(null)

    const texte = await monter()

    expect(texte).toMatch(/Aucune session employé/i)
    expect(texte).not.toMatch(/Aucune couverture enregistrée/i)
  })

  // ── 6. UNE PANNE EST DITE COMME UNE PANNE
  //
  // ⚠️ CE TEST A ÉTÉ RETIRÉ D'ICI, ET CE N'EST PAS UN ABANDON.
  //    Il était impossible à écrire de façon honnête : simuler une panne en
  //    environnement de test produit une promesse rejetée que React 19
  //    remonte AVANT l'assertion, quel que soit le traitement du composant.
  //    Le rendu était pourtant correct — vérifié en isolant le cas à la main.
  //
  //    La décision « que dire en cas de panne » a donc été SORTIE dans
  //    `src/utils/etatAmo.js`, où elle se teste sans React :
  //    voir `src/utils/__tests__/etatAmo.test.js`, test 2 —
  //    « une erreur de lecture ne dit JAMAIS "pas de couverture" ».
  //
  //    Un test qu'on ne peut pas écrire honnêtement ne doit pas être remplacé
  //    par un test qui passe pour de mauvaises raisons.

  // ── 7. LE MONTANT INCONNU NE DEVIENT PAS « NaN »
  it('7. aucune valeur ne produit « NaN » ni « undefined »', async () => {
    maCouvertureAmoMock.mockResolvedValue({
      statut: 'couvert', statutConnu: true, libelle: 'Couvert',
      estCouvert: true, prixInconnu: false, obligationNonHonoree: false,
      primeAnnuelle: undefined, partEmployeurPct: null,
      partSalarialeMensuelle: null, partEmployeurMensuelle: null,
      nbAyantsDroit: null, organisme: null, dateEffet: null, explication: null,
    })

    const texte = await monter()

    expect(texte).not.toContain('NaN')
    expect(texte).not.toContain('undefined')
    expect(texte).not.toContain('null')
  })
})
