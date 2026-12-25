/**
 * 🧪 LA COUVERTURE AMO, VUE PAR LE SALARIÉ
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * POURQUOI CE FICHIER EXISTE
 * --------------------------
 * Mesure du 24 octobre 2026 : la table `employee_amo` n'accordait la lecture
 * qu'aux ADMINISTRATEURS (deux politiques fondées sur
 * `admin_has_access_to_enterprise`). Le salarié ne pouvait pas voir la
 * couverture dont la part est retenue sur son salaire.
 *
 * Ce service comble ce trou. Les tests ci-dessous verrouillent deux choses :
 *
 *   1. IL N'ENVOIE AUCUN IDENTIFIANT. La fonction SQL déduit l'employé de
 *      `auth.uid()`. Si un jour quelqu'un « améliore » l'appel en passant un
 *      `employee_id`, le test 1 tombe. C'est le verrou de sécurité.
 *
 *   2. LES TROIS ÉTATS NE SE CONFONDENT PAS. « Aucune couverture » n'est pas
 *      « montant inconnu », et aucun des deux n'est « couvert ». Les réduire
 *      à un booléen ferait dire à l'écran le contraire de la vérité.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const rpcMock = vi.fn()

vi.mock('../../lib/supabase', () => ({
  supabaseEmployee: { rpc: (...a) => rpcMock(...a) },
  supabase: { from: vi.fn() },
  default: { from: vi.fn() },
}))

import {
  maCouvertureAmo,
  normaliserCouverture,
  STATUTS_AMO,
} from '../maCouvertureAmo'

describe('maCouvertureAmo — la couverture du salarié, sans identifiant à falsifier', () => {
  beforeEach(() => rpcMock.mockReset())
  afterEach(() => vi.restoreAllMocks())

  // ── 1. ⭐ LE VERROU DE SÉCURITÉ
  it('1. l\'appel ne transmet AUCUN argument : l\'identité vient de la session', async () => {
    rpcMock.mockResolvedValue({ data: { statut: 'couvert' }, error: null })

    await maCouvertureAmo()

    expect(rpcMock).toHaveBeenCalledTimes(1)
    // ⚠️ La fonction SQL d'abord, puis AUCUN paramètre.
    //    Ajouter un objet ici rouvrirait la porte à un identifiant falsifié.
    expect(rpcMock).toHaveBeenCalledWith('encheck_ma_couverture_amo')
    expect(rpcMock.mock.calls[0]).toHaveLength(1)
  })

  // ── 2. PAS DE SESSION : RIEN, PAS MÊME UNE ABSENCE
  it('2. sans session, la lecture renvoie null et ne fabrique aucune couverture', async () => {
    rpcMock.mockResolvedValue({ data: null, error: null })

    const resultat = await maCouvertureAmo()

    expect(resultat).toBeNull()
    // ⚠️ Surtout PAS { statut: 'aucune_couverture' } : ce serait affirmer
    //    quelque chose sur quelqu'un qu'on n'a pas identifié.
  })

  // ── 3. LES TROIS ÉTATS SONT DISTINCTS
  it('3. les trois états portent chacun leur libellé et leur drapeau', () => {
    const aucune = normaliserCouverture({ statut: STATUTS_AMO.AUCUNE })
    const inconnu = normaliserCouverture({ statut: STATUTS_AMO.MONTANT_INCONNU })
    const couvert = normaliserCouverture({
      statut: STATUTS_AMO.COUVERT,
      prime_annuelle: 16000,
      part_employeur_pct: 80,
      part_salariale_mensuelle: 267,
      part_employeur_mensuelle: 1067,
    })

    expect(aucune.obligationNonHonoree).toBe(true)
    expect(aucune.estCouvert).toBe(false)
    expect(aucune.prixInconnu).toBe(false)

    expect(inconnu.prixInconnu).toBe(true)
    expect(inconnu.obligationNonHonoree).toBe(false)
    expect(inconnu.estCouvert).toBe(false)

    expect(couvert.estCouvert).toBe(true)
    expect(couvert.obligationNonHonoree).toBe(false)
    expect(couvert.prixInconnu).toBe(false)

    // Les trois libellés sont différents — sinon l'écran ne distinguerait rien.
    const libelles = new Set([aucune.libelle, inconnu.libelle, couvert.libelle])
    expect(libelles.size).toBe(3)
  })

  // ── 4. LES MONTANTS SONT REPRIS TELS QUELS, PAS RECALCULÉS
  it('4. les parts viennent de la base : le service ne les recalcule pas', async () => {
    rpcMock.mockResolvedValue({
      data: {
        statut: 'couvert',
        prime_annuelle: '16000',
        part_salariale_mensuelle: 267,
        part_employeur_mensuelle: 1067,
      },
      error: null,
    })

    const c = await maCouvertureAmo()

    expect(c.primeAnnuelle).toBe(16000)          // chaîne → nombre
    expect(c.partSalarialeMensuelle).toBe(267)
    expect(c.partEmployeurMensuelle).toBe(1067)
  })

  // ── 5. UN MONTANT ABSENT RESTE NULL, JAMAIS ZÉRO
  it('5. un montant absent devient null, pas 0', () => {
    const c = normaliserCouverture({ statut: 'montant_non_renseigne', prime_annuelle: null })
    expect(c.primeAnnuelle).toBeNull()
    expect(c.primeAnnuelle).not.toBe(0)
    expect(c.partSalarialeMensuelle).toBeNull()
  })

  // ── 6. ⭐ UN ÉTAT INCONNU N'EST PAS PRÉSENTÉ COMME RASSURANT
  it('6. un statut inconnu n\'est jamais rangé dans « couvert »', () => {
    const c = normaliserCouverture({ statut: 'suspendu_pour_impaye' })

    expect(c.statutConnu).toBe(false)
    expect(c.estCouvert).toBe(false)
    expect(c.libelle).toContain('suspendu_pour_impaye')
  })

  // ── 7. UNE PANNE EST DITE, PAS AVALÉE
  it('7. une erreur de lecture lève, au lieu de renvoyer une couverture vide', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: 'permission denied' } })

    await expect(maCouvertureAmo()).rejects.toThrow(/permission denied/)
    // Un objet vide ferait afficher « pas de couverture » : c'est un mensonge
    // sur une panne technique.
  })

  // ── 8. LA DESCRIPTION VIENT DE LA BASE, PAS DE L'ÉCRAN
  it('8. l\'explication est celle écrite en base, pas une phrase inventée ici', async () => {
    rpcMock.mockResolvedValue({
      data: {
        statut: 'aucune_couverture',
        explication: 'Aucune couverture AMO n\'est enregistrée à votre nom.',
      },
      error: null,
    })

    const c = await maCouvertureAmo()
    expect(c.explication).toMatch(/Aucune couverture AMO/)
  })

  // ── 9. UNE RÉPONSE DÉGRADÉE NE FAIT PAS PLANTER L'ÉCRAN
  it('9. une réponse vide ne produit ni NaN ni plantage', () => {
    for (const entree of [{}, { statut: null }, null]) {
      const c = normaliserCouverture(entree)
      expect(c.estCouvert).toBe(false)
      expect(c.primeAnnuelle).toBeNull()
      expect(c.partSalarialeMensuelle).toBeNull()
      expect(String(c.libelle)).not.toContain('NaN')
    }
  })
})

it('ne traite pas une couverture non établie comme une absence avérée', () => {
  const r = normaliserCouverture({ statut: 'couverture_non_etablie', explication: 'À vérifier.' })
  expect(r.statutConnu).toBe(true)
  expect(r.couvertureNonEtablie).toBe(true)
  expect(r.obligationNonHonoree).toBe(false)
  expect(r.estCouvert).toBe(false)
})
