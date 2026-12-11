import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  gabaritPourPays, construireDeclarationPays, declarationVersCsv, motifExport,
  ecartTauxPays, referencesDeclaration, variantesDeclaration,
  dimensionsDeclarationPays, DOMAINE_DECLARATION,
} from '../declarationSociale'

import { construireDeclaration, SOURCES_DONNEES } from '../moteurObligations'
import { OBLIGATIONS_BJ } from '../../data/pays/bj'
import { OBLIGATIONS_CG } from '../../data/pays/cg'
import { sourcesDeLObligation } from '../../data/pays'

/**
 * ⚠️ CE QUE CES TESTS PROTÈGENT
 *
 *   1. LE MODULE NE PORTE PLUS LE BÉNIN. C'est la migration du round 153 :
 *      avant, il contenait 5 + 13 colonnes, 3,6 %, et le mot CNSS. Ces valeurs
 *      devaient disparaître du code et vivre dans la fiche.
 *   2. LE CONGO NE PRODUIT RIEN — et le dit. Un pays sans forme ne reçoit pas
 *      celle du Bénin par défaut.
 *   3. UNE VALEUR ABSENTE RESTE VIDE. Un zéro serait une fausse déclaration.
 *   4. LE MOTEUR LIT LES COLONNES. Le nombre de colonnes est une conséquence
 *      de la fiche, jamais une constante.
 */

const ICI = dirname(fileURLToPath(import.meta.url))
const lire = (p) => readFileSync(resolve(ICI, '../../..', p), 'utf8')

/**
 * Le CODE seul, sans les commentaires.
 *
 * ⚠️ Les commentaires du module RACONTENT le Bénin (« il portait les 5 + 13
 *    colonnes, les taux, le mot CNSS »). C'est de la documentation honnête, et
 *    un test qui la prendrait pour du code interdisait d'expliquer quoi que ce
 *    soit. On vérifie donc ce qui S'EXÉCUTE.
 */
const codeSeul = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')   // blocs /* ... */
  .replace(/^\s*\/\/.*$/gm, '')       // lignes //
  .replace(/<!--[\s\S]*?-->/g, '')

const salaries = [
  { id: 's1', first_name: 'Hippo', last_name: 'BIYOKILA', cnps_number: '23536363', hire_date: '2026-09-24', contract_end_date: null },
  { id: 's2', first_name: 'Emma', last_name: 'BAYLE', cnps_number: null, hire_date: null, contract_end_date: null },
]

const bulletins = [
  { id: 'b1', employee_id: 's1', gross_salary: 264791, bonuses_total: 0, worked_days: 22, worked_hours: 176, is_deleted: false },
  { id: 'b2', employee_id: 's2', gross_salary: null, bonuses_total: 0, worked_days: 10, worked_hours: 80, is_deleted: false },
]

const donnees = {
  employeur: { cnss_employer_number: '10101010', nom: 'EN-NOUS' },
  periode: { mois: 10, annee: 2026 },
  salaries,
  bulletins,
  variante: 'mois',
}

describe('1. Le module ne porte plus le Bénin', () => {
  const source = lire('src/lib/declarationSociale.js')
  const code = codeSeul(source)

  it('aucun nombre de colonnes en dur', () => {
    expect(code).not.toMatch(/\b1[35]\b\s*colonne/i)
    expect(code).not.toMatch(/ENTETE_CNSS|LIGNES_CNSS/)
  })

  it('aucun taux béninois en dur', () => {
    expect(code).not.toMatch(/\b3[.,]6\b/)
    expect(code).not.toMatch(/\b16[.,]4\b/)
    expect(code).not.toMatch(/\b19[.,]4\b/)
  })

  it('aucun nom d\'organisme en dur', () => {
    expect(code).not.toMatch(/CNSS|CNPS|PVID/)
  })

  it('aucun numéro de loi en dur', () => {
    expect(code).not.toMatch(/98-019|98-004/)
  })
})

describe('2. Le moteur ne connaît aucun pays', () => {
  const source = lire('src/lib/moteurObligations.js')

  it('aucune colonne nommée en dur dans la construction', () => {
    expect(source).not.toMatch(/['"]numero_employeur['"]/)
    expect(source).not.toMatch(/['"]salaire_brut['"]/)
    expect(source).not.toMatch(/['"]masse_salariale['"]/)
  })

  it('les adresses de données sont génériques, pas des colonnes', () => {
    // `salarie.cnps_number` est une adresse ; `numero_assurance` serait une colonne.
    expect(SOURCES_DONNEES).toContain('salarie.cnps_number')
    expect(SOURCES_DONNEES).toContain('bulletin.gross_salary')
    expect(SOURCES_DONNEES.every(s => s.includes('.'))).toBe(true)
  })
})

describe('3. Le Bénin produit sa déclaration, avec SA forme', () => {
  const d = construireDeclarationPays('BJ', donnees)

  it('le fichier se construit', () => {
    expect(d.ok).toBe(true)
    expect(d.pays).toBe('BJ')
  })

  it('il a 5 colonnes d\'en-tête et 13 par travailleur — lues, pas codées', () => {
    expect(d.colonnes.entete).toHaveLength(5)
    expect(d.colonnes.lignes).toHaveLength(13)
  })

  it('les valeurs sont résolues par les adresses de la fiche', () => {
    expect(d.entete.numero_employeur).toBe('10101010')
    expect(d.entete.mois).toBe('10')
    expect(d.lignes[0].nom).toBe('BIYOKILA')
    expect(d.lignes[0].numero_assurance).toBe('23536363')
    expect(d.lignes[0].date_embauche).toBe('24/09/2026')
  })

  it('la variante "mois" lit les JOURS, pas les heures', () => {
    expect(d.lignes[0].jours_ou_heures).toBe('22')
  })

  it('la variante "heure" lit les HEURES', () => {
    const h = construireDeclarationPays('BJ', { ...donnees, variante: 'heure' })
    expect(h.lignes[0].jours_ou_heures).toBe('176')
  })
})

describe('4. Un brut inconnu reste vide, et rend le fichier non déposable', () => {
  const d = construireDeclarationPays('BJ', donnees)

  it('la cellule H du salarié sans brut est vide, pas 0,00', () => {
    const l = d.lignes[1]
    expect(l.salaire_brut).toBe('')
    expect(l.salaire_brut).not.toBe('0.00')
  })

  it('la masse est marquée incomplète', () => {
    expect(d.totaux.masse_incomplete).toBe(true)
    expect(d.totaux.masse_declaree).toBe(264791)
  })

  it('et le refus d\'export est motivé', () => {
    expect(d.deposable).toBe(false)
    expect(d.alertes.some(a => a.texte.includes('fausse déclaration'))).toBe(true)
  })
})

describe('5. Le Congo ne produit RIEN — et le dit', () => {
  it('le gabarit congolais est refusé, avec la raison', () => {
    const g = gabaritPourPays('CG')
    expect(g.ok).toBe(false)
    expect(g.motif).toMatch(/INCONNU|lues|forme/i)
  })

  it('la déclaration congolaise n\'hérite PAS des colonnes béninoises', () => {
    const d = construireDeclarationPays('CG', donnees)
    expect(d.ok).toBe(false)
    expect(d.colonnes).toBeUndefined()
  })

  it('le Congo ne produit aucun écart de taux, il déclare son ignorance', () => {
    const e = ecartTauxPays('CG', [{ rate_employee: 3.6, rate_employer: 15.4, is_active: true }])
    expect(e.saisi).toBe(false)
    expect(e.motif).toContain('ignorance')
  })
})

describe('6. Un pays sans fiche ne lève pas, il refuse', () => {
  it('gabaritPourPays rend un refus motivé', () => {
    const g = gabaritPourPays('XX')
    expect(g.ok).toBe(false)
    expect(g.motif).toContain('Aucune fiche')
  })

  it('dimensionsDeclarationPays aussi', () => {
    expect(dimensionsDeclarationPays('XX').ok).toBe(false)
  })

  it('referencesDeclaration rend un tableau vide, pas une erreur', () => {
    expect(referencesDeclaration('XX')).toEqual([])
  })
})

describe('7. L\'écart de taux se calcule depuis les branches du pays', () => {
  const cotisations = [
    { contribution_code: 'CNSS', rate_employee: 3.6, rate_employer: 15.4, is_active: true },
  ]

  it('EN-NOUS est hors de la fourchette calculée depuis la fiche', () => {
    const e = ecartTauxPays('BJ', cotisations)
    expect(e.saisi).toBe(true)
    expect(e.taux_employeur).toBe(15.4)
    expect(e.fourchette_employeur.min).toBeCloseTo(16.4, 2)
    expect(e.employeur_dans_fourchette).toBe(false)
  })

  it('le contrôle est INDICATIF : les taux ne sont adossés à aucun texte lu', () => {
    const e = ecartTauxPays('BJ', cotisations)
    expect(e.indicatif).toBe(true)
    expect(e.message).toContain('INDICATIF')
  })

  it('le salarié à 3,6 % est conforme : la fiche ne déclare que la vieillesse à sa charge', () => {
    // ⚠️ La fiche somme TOUTES les branches salariales : 0 + 0 + 3,6 = 3,6.
    //    C'est l'ensemble qui compte, pas un code de cotisation isolé.
    const e = ecartTauxPays('BJ', cotisations)
    expect(e.taux_salarie_attendu).toBe(3.6)
    expect(e.salarie_conforme).toBe(true)
  })

  it('une entreprise sans cotisation active ne peut rien justifier', () => {
    const e = ecartTauxPays('BJ', [])
    expect(e.saisi).toBe(false)
    expect(e.motif).toContain('justifier')
  })
})

describe('8. Le CSV vient des colonnes de la fiche', () => {
  /*  ⚠️ LE JEU DE DONNÉES COMPORTE VOLONTAIREMENT UN BRUT NULL (b2) : il sert
      à prouver qu'une cellule vide reste vide. Cette déclaration est donc
      `deposable: false`, et depuis le 24/10 le moteur REFUSE d'en produire un
      CSV. Pour éprouver le CSV, il faut une période complète — sinon on
      testerait le refus, qui a son propre test plus bas. */
  const csv = declarationVersCsv(construireDeclarationPays('BJ', {
    ...donnees,
    bulletins: donnees.bulletins.filter(b => b.gross_salary !== null),
  }))

  it('la première ligne est l\'en-tête déclaré par le pays', () => {
    const l = csv.split('\n')[0]
    expect(l).toContain("Numéro de l'employeur")
    expect(l).toContain('Masse salariale globale')
  })

  it('les cellules vides restent vides — pas des zéros', () => {
    // ⚠️ Le salarié de ce test n'a ni débauchage, ni rappel, ni IDR : quatre
    //    colonnes facultatives doivent être vides dans le fichier. Un zéro y
    //    serait une valeur DÉCLARÉE, donc une fausse déclaration.
    const ligne = csv.split('\n').find(l => l.includes('BIYOKILA'))
    expect(ligne).toBeTruthy()
    const cellules = ligne.split(';')
    expect(cellules[5]).toBe('')   // F — date de débauchage
    expect(cellules[8]).toBe('')   // I — rappel de salaire
    expect(cellules[10]).toBe('')  // K — indemnité de départ à la retraite
    expect(cellules[6]).toBe('22') // G — jours travaillés
  })

  it('un pays sans déclaration ne produit pas de CSV', () => {
    expect(declarationVersCsv({ ok: false })).toBe('')
  })

  it('une déclaration INCOMPLÈTE ne produit pas de CSV non plus', () => {
    // ⚠️ Ce refus vivait dans un `if` de l'écran React. Un moteur qui produit
    //    quand même le fichier, c'est une fausse déclaration qui attend le
    //    premier appelant qui aura oublié le `if`.
    const incomplete = construireDeclarationPays('BJ', {
      ...donnees,
      employeur: { nom: 'sans numéro' },
    })
    expect(incomplete.deposable).toBe(false)
    expect(declarationVersCsv(incomplete)).toBe('')
    expect(motifExport(incomplete)).toContain('bloquant')
  })

  it('et une déclaration complète en produit un, avec son motif de refus à null', () => {
    const complete = construireDeclarationPays('BJ', {
      ...donnees,
      bulletins: donnees.bulletins.filter(b => b.gross_salary !== null),
    })
    expect(complete.deposable).toBe(true)
    expect(declarationVersCsv(complete).length).toBeGreaterThan(0)
    expect(motifExport(complete)).toBeNull()
  })
})

describe('9. Les variantes et dimensions sont des DONNÉES', () => {
  it('le Bénin déclare deux variantes', () => {
    expect(variantesDeclaration('BJ')).toHaveLength(2)
    expect(variantesDeclaration('BJ').map(v => v.unite)).toEqual(['jours', 'heures'])
  })

  it('le Congo n\'en déclare aucune', () => {
    expect(variantesDeclaration('CG')).toEqual([])
  })

  it('les dimensions béninoises sont 5 et 13 — mais lues', () => {
    const d = dimensionsDeclarationPays('BJ')
    expect(d.ok).toBe(true)
    expect(d.entete).toBe(5)
    expect(d.lignes).toBe(13)
  })

  it('les dimensions congolaises sont inconnues', () => {
    expect(dimensionsDeclarationPays('CG').ok).toBe(false)
  })
})

describe('10. Les références séparent la loi de la pratique', () => {
  const refs = referencesDeclaration('BJ')

  it('la loi et la pratique de l\'organisme sont deux niveaux distincts', () => {
    const niveaux = refs.map(r => r.niveau)
    expect(niveaux).toContain('LOI')
    expect(niveaux).toContain('PRATIQUE_ORGANISME')
  })

  it('l\'article 28 est lisible quelque part dans les références', () => {
    const txt = refs.map(r => `${r.reference} ${r.texte}`).join(' ')
    expect(txt).toContain('98-019')
  })

  it('les taux sont marqués non lus — et ils le disent par leurs BRANCHES', () => {
    // ⚠️ Les taux ne vivent plus dans une source « taux » citée par l'obligation :
    //    ils sont dans `branches`, chacune portant sa preuve. C'est là qu'il
    //    faut vérifier qu'aucun n'est présenté comme prouvé.
    const e = ecartTauxPays('BJ', [{ rate_employee: 3.6, rate_employer: 15.4, is_active: true }])
    expect(e.branches).toHaveLength(3)
    expect(e.branches.every(b => b.preuve === 'NON_LU')).toBe(true)
    expect(e.indicatif).toBe(true)
  })
})

describe('11. Un pays sans forme ne reçoit pas celle d\'un autre', () => {
  it('construireDeclaration refuse une forme absente', () => {
    const o = OBLIGATIONS_CG.find(x => x.domaine === DOMAINE_DECLARATION)
    const d = construireDeclaration(
      { pays: 'CG', devise: 'XAF' }, o, donnees, [],
    )
    expect(d.ok).toBe(false)
  })

  it('et une forme prouvée mais sans colonnes est refusée aussi', () => {
    const d = construireDeclaration(
      { pays: 'ZZ' },
      {
        libelle: 'test',
        // ⚠️ Un état utilisable ET une source lue : ce qu'on teste ici est le
        //    refus d'une forme vide, pas le refus d'un texte non lu.
        etat: 'PLANCHER_LEGAL',
        sources: ['x'],
        forme: { type: 'FICHIER_TABULAIRE', entete: [], lignes: [] },
      },
      {}, [{ reference: 'r', preuve: 'LU' }],
    )
    expect(d.ok).toBe(false)
    expect(d.motif).toContain('sans colonnes')
  })

  it('le Bénin, lui, a bien ses deux blocs', () => {
    const o = OBLIGATIONS_BJ.find(x => x.domaine === DOMAINE_DECLARATION)
    const { resolues } = sourcesDeLObligation('BJ', o)
    const d = construireDeclaration({ pays: 'BJ' }, o, donnees, resolues)
    expect(d.ok).toBe(true)
  })
})

describe('12. Une variante non choisie quand il y en a plusieurs est une erreur', () => {
  it('sans variante explicite, la première s\'applique', () => {
    const d = construireDeclarationPays('BJ', { ...donnees, variante: null })
    expect(d.ok).toBe(true)
    expect(d.variante).toBe('mois')
  })

  it('une variante inconnue est refusée', () => {
    const d = construireDeclarationPays('BJ', { ...donnees, variante: 'trimestre' })
    expect(d.ok).toBe(false)
    expect(d.motif).toContain('variantes')
  })
})
