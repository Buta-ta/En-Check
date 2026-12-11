// src/services/__tests__/minuteJournee.test.js
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 184, CHANTIER 3 — « UN SEUL MODULE DE RÉSOLUTION DE JOURNÉE »
// ═══════════════════════════════════════════════════════════════════════════
//
// Ce que ces tests protègent, en une phrase : LE MÊME POINTAGE DOIT DONNER LA
// MÊME DURÉE PARTOUT — page Pointages, écran heures sup, Rapports, paie.
//
// Avant ce round, quatre endroits calculaient la même journée :
//
//   page Pointages       seuils lus en base (20 h)   → 16 h 53   ✓
//   page Heures sup      borne propre (18 h)         → 16 h 53   ✓
//   LA PAIE              « <= 16 » codé en dur       → 0 min     ✗
//   Rapports             copie de la paie            → 0 min     ✗
//
// La journée réelle utilisée ici est celle d'Hippo BIYOKILA, 10/12/2026,
// relevée sur les données de production d'En-Nous :
//
//   entrée 06:51:27.972Z   sortie 23:44:13.611Z   = 60 766 s = 1013 min
//   (soit 07:51 → 00:44 heure du Bénin : la sortie est le lendemain civil)
//
// C'est le cas exact qui a mis le défaut au jour. Il reste le cas de référence.

import { describe, it, expect } from 'vitest'
import {
  minutesTravailleesParJour,
  seuilAppariementHeures,
} from '../minuteJournee'
import { SEUILS_PAR_DEFAUT } from '../seuilsPointage'

const EMP = 'emp-hippo'
const AUTRE = 'emp-emma'

/** La journée de référence : 16 h 52 min 46 s, sortie après minuit. */
const JOURNEE_HIPPO = [
  { employee_id: EMP, check_type: 'in', check_time: '2026-12-10T06:51:27.972Z' },
  { employee_id: EMP, check_type: 'out', check_time: '2026-12-10T23:44:13.611Z' },
]

/** Les badges d'Emma, même journée, pour vérifier qu'on ne mélange pas. */
const JOURNEE_EMMA = [
  { employee_id: AUTRE, check_type: 'in', check_time: '2026-12-10T11:17:00.873Z' },
  { employee_id: AUTRE, check_type: 'out', check_time: '2026-12-10T23:44:57.533Z' },
]

/** Seuils tels qu'ils sont réglés en base pour En-Nous au 24/10/2026. */
const SEUILS_ENTREPRISE = { ...SEUILS_PAR_DEFAUT, appariementHeures: 20 }

describe('minuteJournee — le seuil d\'appariement', () => {
  it('lit le seuil de la base quand il est fourni', () => {
    expect(seuilAppariementHeures(SEUILS_ENTREPRISE)).toBe(20)
    expect(seuilAppariementHeures({ appariementHeures: 12 })).toBe(12)
  })

  it('retombe sur le contrat par défaut quand aucun seuil n\'est chargé', () => {
    // ⚠️ `null` arrive au premier rendu, avant la lecture en base. On ne doit
    //    ni planter, ni considérer qu'il n'y a « aucun seuil » (ce qui ferait
    //    accepter n'importe quel écart entrée↔sortie).
    expect(seuilAppariementHeures(null)).toBe(SEUILS_PAR_DEFAUT.appariementHeures)
    expect(seuilAppariementHeures(undefined)).toBe(SEUILS_PAR_DEFAUT.appariementHeures)
    expect(seuilAppariementHeures({})).toBe(SEUILS_PAR_DEFAUT.appariementHeures)
  })

  it('refuse les valeurs absurdes plutôt que de les appliquer', () => {
    //  ⚠️ `Number(null) === 0` — le piège classique. Un 0 signifierait
    //     « accepter une sortie seulement si elle tombe à la même seconde ».
    expect(seuilAppariementHeures({ appariementHeures: 0 })).toBe(SEUILS_PAR_DEFAUT.appariementHeures)
    expect(seuilAppariementHeures({ appariementHeures: -5 })).toBe(SEUILS_PAR_DEFAUT.appariementHeures)
    expect(seuilAppariementHeures({ appariementHeures: 'beaucoup' })).toBe(SEUILS_PAR_DEFAUT.appariementHeures)
  })
})

describe('minuteJournee — la journée de référence (Hippo, 10/12)', () => {
  it('compte 1013 minutes avec le seuil de l\'entreprise (20 h)', () => {
    const r = minutesTravailleesParJour({
      attendances: JOURNEE_HIPPO,
      employeeId: EMP,
      seuils: SEUILS_ENTREPRISE,
    })
    expect(r['2026-12-10']).toBe(1013)
  })

  it('compte ZÉRO avec le contrat par défaut (16 h) — et c\'est voulu', () => {
    //  ⚠️ Ce test n'excuse pas le défaut : il le fige pour qu'on ne le
    //     réintroduise pas silencieusement. Avec un seuil de 16 h, une sortie
    //     à 16 h 53 est hors tolérance, donc la session ne produit rien.
    //     La différence entre ce test et le précédent EST le bug de la paie.
    const r = minutesTravailleesParJour({
      attendances: JOURNEE_HIPPO,
      employeeId: EMP,
      seuils: null,
    })
    expect(r['2026-12-10']).toBe(0)
  })

  it('ne fabrique aucune durée à partir d\'une entrée jamais refermée', () => {
    const r = minutesTravailleesParJour({
      attendances: [{ employee_id: EMP, check_type: 'in', check_time: '2026-12-10T06:51:27.972Z' }],
      employeeId: EMP,
      seuils: SEUILS_ENTREPRISE,
    })
    expect(r['2026-12-10']).toBe(0)
  })
})

describe('minuteJournee — les personnes ne se mélangent pas', () => {
  it('n\'attribue à Hippo que les badges d\'Hippo', () => {
    const r = minutesTravailleesParJour({
      attendances: [...JOURNEE_HIPPO, ...JOURNEE_EMMA],
      employeeId: EMP,
      seuils: SEUILS_ENTREPRISE,
    })
    //  Emma : 11:17 → 23:44 = 44 877 s = 748 min. Un calcul qui prendrait
    //  « la première entrée trouvée » rendrait autre chose.
    expect(r['2026-12-10']).toBe(1013)
    expect(r['2026-12-10']).not.toBe(748)
  })

  it('rend une carte vide pour une personne sans pointage', () => {
    const r = minutesTravailleesParJour({
      attendances: JOURNEE_HIPPO,
      employeeId: AUTRE,
      seuils: SEUILS_ENTREPRISE,
    })
    expect(r).toEqual({})
  })
})

describe('minuteJournee — le paramètre jourSeulement', () => {
  const DEUX_JOURS = [
    { employee_id: EMP, check_type: 'in', check_time: '2026-12-09T07:00:00.000Z' },
    { employee_id: EMP, check_type: 'out', check_time: '2026-12-09T16:00:00.000Z' },
    ...JOURNEE_HIPPO,
  ]

  it('ne calcule que le jour demandé (c\'est l\'usage d\'EmployeeHeures)', () => {
    const r = minutesTravailleesParJour({
      attendances: DEUX_JOURS,
      employeeId: EMP,
      seuils: SEUILS_ENTREPRISE,
      jourSeulement: '2026-12-09',
    })
    expect(Object.keys(r)).toEqual(['2026-12-09'])
    expect(r['2026-12-09']).toBe(540) // 07:00 → 16:00 = 9 h
  })

  it('sans jourSeulement, rend chaque jour pointé', () => {
    const r = minutesTravailleesParJour({
      attendances: DEUX_JOURS,
      employeeId: EMP,
      seuils: SEUILS_ENTREPRISE,
    })
    expect(Object.keys(r).sort()).toEqual(['2026-12-09', '2026-12-10'])
    expect(r['2026-12-10']).toBe(1013)
  })
})

describe('minuteJournee — la doctrine « on invente, on marque, on n\'encaisse pas »', () => {
  it('écarte une sortie estimée et non validée', () => {
    //  ⚠️ `filtrerPointagesPayables` est la garde commune : une sortie
    //     fabriquée (`is_auto_closed`) ne doit pas gonfler un bulletin, un
    //     rapport ni un cumul tant qu'un humain ne l'a pas validée.
    const avecEstimation = [
      { employee_id: EMP, check_type: 'in', check_time: '2026-12-10T07:00:00.000Z' },
      {
        employee_id: EMP, check_type: 'out', check_time: '2026-12-10T17:00:00.000Z',
        is_auto_closed: true, is_validated: false,
      },
    ]
    const r = minutesTravailleesParJour({
      attendances: avecEstimation,
      employeeId: EMP,
      seuils: SEUILS_ENTREPRISE,
    })
    expect(r['2026-12-10']).toBe(0)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
//  🔒 LES QUATRE APPELANTS — vérification par lecture du texte source.
//
//  ⚠️ Pourquoi lire les fichiers : le défaut de ce round n'était pas un
//     calcul faux, c'était le MÊME calcul recopié. Un test unitaire du module
//     ne prouve donc rien sur le branchement — il passerait même si les quatre
//     écrans gardaient leur propre copie. On vérifie donc que la copie a bien
//     disparu et que l'appel existe.
//
//  ⚠️ `@testing-library/react` n'existe pas dans ce dépôt : lire le source est
//     la méthode de test des composants ici.
// ═══════════════════════════════════════════════════════════════════════════
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const lire = (chemin) => readFileSync(resolve(process.cwd(), chemin), 'utf8')

describe('minuteJournee — les quatre écrans appellent le module, aucun ne le recopie', () => {
  const APPELANTS = [
    ['la paie', 'src/services/payrollService.js'],
    ['les rapports', 'src/pages/Rapports.jsx'],
    ['les heures sup du salarié', 'src/pages/employee/EmployeeHeures.jsx'],
  ]

  for (const [nom, chemin] of APPELANTS) {
    it(`${nom} importe minutesTravailleesParJour`, () => {
      expect(lire(chemin)).toContain('minutesTravailleesParJour')
    })
  }

  it('la constante « <= 16 » a disparu des trois fichiers', () => {
    //  ⚠️ C'est LA ligne qui a coûté 0 min à Hippo sur son bulletin.
    for (const [, chemin] of APPELANTS) {
      expect(lire(chemin)).not.toContain('diffHours <= 16')
    }
  })

  it('la paie ne garde plus sa boucle d\'appariement personnelle', () => {
    //  ⚠️ La signature de la boucle d'origine : dès qu'elle revient, on sait
    //     qu'une deuxième vérité est née.
    const paie = lire('src/services/payrollService.js')
    expect(paie).not.toContain("if (pt.check_type === 'in')")
  })

  it('Rapports et EmployeeHeures chargent le seuil en base, pas un chiffre à eux', () => {
    expect(lire('src/pages/Rapports.jsx')).toContain('chargerSeuilsPointage')
    expect(lire('src/pages/employee/EmployeeHeures.jsx')).toContain('chargerSeuilsPointage')
  })
})
