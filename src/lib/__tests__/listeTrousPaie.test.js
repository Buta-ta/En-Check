/**
 * LES TROIS TROUS DE PAIE — la liste qui les rend corrigeables
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Un trou signalé sans chemin pour le combler n'est pas un signalement,
 * c'est une plainte. Le produit savait DÉJÀ dire :
 *   - « N° CNPS manquant »              (`preCheckResults`, FichesPaie)
 *   - « sans type de contrat »          (registre du personnel)
 *   - « taux de risques non renseigné » (`MESSAGE_RISQUES_MANQUANT`)
 *
 * Il ne donnait aucun chemin pour le combler. Ces tests portent sur ce qui
 * manquait : le CHEMIN, et le fait qu'il soit attaché au bon trou.
 *
 * ⚠️ Aucune donnée n'est écrite ici — ni par le module, ni par ces tests.
 *    La liste DIT où l'entreprise saisit ; c'est elle qui saisit.
 */

import { describe, it, expect } from 'vitest'
import {
  trousDesSalaries,
  trousDeLEntreprise,
  resumeDesTrous,
  phraseDeTrous,
  MESSAGE_SANS_CNPS,
  MESSAGE_SANS_CONTRAT,
  MESSAGE_SANS_TAUX_RISQUES,
  ROUTE_FICHE_SALARIE,
} from '../listeTrousPaie'

/* Les six salariés réels d'EN-NOUS, relevés en base le 07/12/2026. */
const EN_NOUS = [
  { id: 'e1', first_name: 'BAYLE', last_name: 'Emma', matricule: 'ENN-0001', cnps_number: null, contract_type: null },
  { id: 'e2', first_name: 'BIYOKILA', last_name: 'Hippo', matricule: 'ENN-0002', cnps_number: '23536363', contract_type: 'CDI' },
  { id: 'e5', first_name: 'H', last_name: 'Hector', matricule: 'ENN-0005', cnps_number: null, contract_type: 'CDI' },
  { id: 'e6', first_name: 'ya', last_name: 'ya', matricule: 'ENN-0006', cnps_number: null, contract_type: 'CDI' },
  { id: 'r1', first_name: 'RECETTE', last_name: 'A', matricule: 'REC-0001', cnps_number: null, contract_type: null },
]

describe('1. Chaque trou juridique a son message, et il nomme le document', () => {
  it('le numéro social : la notification d’affiliation CNSS', () => {
    expect(MESSAGE_SANS_CNPS).toMatch(/CNPS/)
    expect(MESSAGE_SANS_CNPS).toMatch(/affiliation/)
    // Ce n'est pas un choix : il ne doit jamais être présenté comme tel.
    expect(MESSAGE_SANS_CNPS).not.toMatch(/choisir|choix/i)
  })

  it('le contrat : la pièce signée', () => {
    expect(MESSAGE_SANS_CONTRAT).toMatch(/contrat/i)
    expect(MESSAGE_SANS_CONTRAT).toMatch(/sign/i)
  })

  it('le taux de risques : attribué par la CNSS, entre 1 % et 4 %', () => {
    expect(MESSAGE_SANS_TAUX_RISQUES).toMatch(/CNSS/)
    expect(MESSAGE_SANS_TAUX_RISQUES).toMatch(/1 %/)
    expect(MESSAGE_SANS_TAUX_RISQUES).toMatch(/4 %/)
    expect(MESSAGE_SANS_TAUX_RISQUES).toMatch(/attribu/i)
  })
})

describe('2. Les salariés — un trou par ligne, avec son chemin', () => {
  it('5 salariés d’EN-NOUS sur 6 sans numéro social : 4 ici (hors RECETTE)', () => {
    const trous = trousDesSalaries(EN_NOUS)
    // e1, e5, e6, r1 n'ont pas de CNPS → 4 lignes « sans_cnps ».
    expect(trous.filter(t => t.cle === 'sans_cnps').map(t => t.salarie).sort())
      .toEqual(['ENN-0001', 'ENN-0005', 'ENN-0006', 'REC-0001'])
  })

  it('chaque trou porte l’identifiant du salarié, pour ouvrir SA fiche', () => {
    const trous = trousDesSalaries(EN_NOUS)
    for (const t of trous) {
      expect(t.salarieId, t.cle).toBeTruthy()
      expect(typeof t.salarieId).toBe('string')
    }
  })

  it('le chemin mène à la fiche du salarié, jamais à un écran de réglage', () => {
    const trous = trousDesSalaries(EN_NOUS)
    for (const t of trous) {
      expect(t.chemin).toBe(ROUTE_FICHE_SALARIE(t.salarieId))
      expect(t.chemin).toMatch(/^\/employes\/[^/?]+\?completer=1$/)
    }
  })

  it('le trou « contrat » dit le champ exact (« Type de contrat »)', () => {
    const contrats = trousDesSalaries(EN_NOUS).filter(t => t.cle === 'sans_contrat')
    expect(contrats.map(t => t.salarie).sort()).toEqual(['ENN-0001', 'REC-0001'])
    expect(contrats[0].ou).toBe('Type de contrat')
  })

  it('le trou « CNPS » dit le champ exact (« N° CNPS / Sécurité sociale »)', () => {
    const cnps = trousDesSalaries(EN_NOUS).filter(t => t.cle === 'sans_cnps')
    expect(cnps[0].ou).toBe('N° CNPS / Sécurité sociale')
  })

  it('un contrat vide et un contrat en blanc, c’est le même trou', () => {
    const blancs = trousDesSalaries([
      { id: 'x', first_name: 'A', last_name: 'B', matricule: 'M1', cnps_number: '1', contract_type: '   ' },
    ])
    expect(blancs.map(t => t.cle)).toEqual(['sans_contrat'])
  })
})

describe('2 bis. Le lien ouvre la FICHE, pas la page en lecture', () => {
  it('le chemin demande l’ouverture de la modale d’édition', () => {
    //  Sans `?completer=1`, « Compléter » aboutit sur une fiche en lecture :
    //  l'utilisateur doit retrouver lui-même le bouton « Modifier ».
    expect(ROUTE_FICHE_SALARIE('abc')).toBe('/employes/abc?completer=1')
  })
})

describe('3. L’entreprise — le taux de risques, qui ne se corrige pas sur une fiche', () => {
  it('un taux null donne UN trou, pas un par salarié', () => {
    const trous = trousDeLEntreprise({ taux_risques_professionnels: null })
    expect(trous).toHaveLength(1)
    expect(trous[0].cle).toBe('sans_taux_risques')
    // Il appartient à l'ENTREPRISE : aucun salarié à ouvrir.
    expect(trous[0].salarieId).toBeUndefined()
  })

  it('le chemin mène au simulateur, onglet « Simulation » du volet Fiscalité', () => {
    const [t] = trousDeLEntreprise({ taux_risques_professionnels: null })
    expect(t.chemin).toBe('/paie?onglet=simulation')
    expect(t.ou).toMatch(/Taux de risques professionnels/)
  })

  it('un taux renseigné ne produit AUCUN trou', () => {
    expect(trousDeLEntreprise({ taux_risques_professionnels: 2.5 })).toEqual([])
  })

  it('⚠️ 0 n’est PAS un taux renseigné — une entreprise paie toujours ≥ 1 %', () => {
    const trous = trousDeLEntreprise({ taux_risques_professionnels: 0 })
    expect(trous.map(t => t.cle)).toEqual(['sans_taux_risques'])
  })

  it('des réglages absents ou illisibles ne font pas planter : ils sont un trou', () => {
    expect(trousDeLEntreprise(null).map(t => t.cle)).toEqual(['sans_taux_risques'])
    expect(trousDeLEntreprise(undefined)).toHaveLength(1)
    expect(trousDeLEntreprise({}).map(t => t.cle)).toEqual(['sans_taux_risques'])
  })
})

describe('4. Le résumé — de quoi dire « combien » avant d’entrer dans le détail', () => {
  it('compte les trous par nature, et le total', () => {
    const trous = [
      ...trousDesSalaries(EN_NOUS),
      ...trousDeLEntreprise({ taux_risques_professionnels: null }),
    ]
    const r = resumeDesTrous(trous)
    expect(r.sans_cnps).toBe(4)
    expect(r.sans_contrat).toBe(2)
    expect(r.sans_taux_risques).toBe(1)
    expect(r.total).toBe(7)
    // Le nombre de salariés concernés n'est pas le nombre de trous :
    // e1 et r1 cumulent deux trous chacun.
    expect(r.salariesConcernes).toBe(4)
  })

  it('un trou de taux n’ajoute AUCUN salarié concerné', () => {
    const r = resumeDesTrous(trousDeLEntreprise({ taux_risques_professionnels: null }))
    expect(r.salariesConcernes).toBe(0)
    expect(r.total).toBe(1)
  })

  it('zéro trou se dit sans négation bancale', () => {
    const r = resumeDesTrous([])
    expect(r.total).toBe(0)
    expect(phraseDeTrous(r)).toMatch(/rien à signaler/i)
  })

  it('la phrase chiffrée nomme les natures, pas seulement le total', () => {
    const r = resumeDesTrous([
      ...trousDesSalaries(EN_NOUS),
      ...trousDeLEntreprise({ taux_risques_professionnels: null }),
    ])
    const p = phraseDeTrous(r)
    expect(p).toMatch(/4 salarié\(s\) sans numéro/i)
    expect(p).toMatch(/2 salarié\(s\) sans contrat/i)
    expect(p).toMatch(/taux de risques/i)
  })
})

describe('5. Contre-épreuve — ce qui ne doit JAMAIS arriver', () => {
  it('aucun trou n’est inventé quand tout est renseigné', () => {
    const complets = [
      { id: 'a', first_name: 'A', last_name: 'A', matricule: 'M1', cnps_number: '111', contract_type: 'CDI' },
      { id: 'b', first_name: 'B', last_name: 'B', matricule: 'M2', cnps_number: '222', contract_type: 'CDD' },
    ]
    const trous = [
      ...trousDesSalaries(complets),
      ...trousDeLEntreprise({ taux_risques_professionnels: 1 }),
    ]
    expect(trous).toEqual([])
    expect(resumeDesTrous(trous).total).toBe(0)
  })

  it('un salarié sans identifiant n’est pas présenté comme corrigeable par lien', () => {
    const trous = trousDesSalaries([
      { first_name: 'Sans', last_name: 'Id', matricule: 'M9', cnps_number: null, contract_type: 'CDI' },
    ])
    expect(trous).toHaveLength(1)
    expect(trous[0].salarieId).toBeNull()
    // On ne fabrique pas une URL avec `undefined` comme identifiant.
    expect(trous[0].chemin).toBeNull()
  })

  it('un salarié sans matricule est nommé par son nom, jamais « undefined »', () => {
    const trous = trousDesSalaries([
      { id: 'z', first_name: 'Zoé', last_name: 'Kponou', cnps_number: null, contract_type: 'CDI' },
    ])
    expect(trous[0].salarie).toBe('Kponou Zoé')
    expect(trous[0].salarie).not.toMatch(/undefined|null/)
  })
})
