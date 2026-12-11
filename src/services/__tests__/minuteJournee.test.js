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

/*  ═══════════════════════════════════════════════════════════════════════
    🚧 ROUND 185 — LA SEMAINE RÉELLE D'HIPPO, ENFIN JUSTE.

    ⚠️ CE QUE CES CHIFFRES PROUVENT. L'ancienne fenêtre « J → J+1 14:00 »
       avec absorption des entrées à moins de 8 h donnait 14 h 32 le 08/12
       (au lieu de 3 h 56) et 0 min le 10/12 (16 h 53 > seuil 16 h). La
       semaine comptait alors 53 h et la paie proposait 8 h d'heures sup.
       Sur les vrais horodatages, la loi donne 42 h 27 → 2 h 27.

    ⚠️ LES HORODATAGES SONT EN UTC. Le Bénin est à UTC+1 toute l'année,
       sans heure d'été : aucune conversion ne peut dériver ici.
    ═══════════════════════════════════════════════════════════════════════ */
describe('semaine réelle du 7/12/2026 (Hippo, pointages UTC)', () => {
  const P = (t, ct) => ({ employee_id: 'emp-hippo', check_type: ct, check_time: t })
  const SEMAINE = [
    P('2026-12-07T10:44:00.000Z', 'in'), P('2026-12-07T21:46:00.000Z', 'out'),
    P('2026-12-08T19:28:00.000Z', 'in'), P('2026-12-08T23:04:00.000Z', 'out'),
    P('2026-12-08T23:47:00.000Z', 'in'), P('2026-12-09T00:07:00.000Z', 'out'),
    P('2026-12-09T00:26:00.000Z', 'in'), P('2026-12-09T09:47:00.000Z', 'out'),
    P('2026-12-09T10:48:00.000Z', 'in'), P('2026-12-09T11:36:00.000Z', 'out'),
    P('2026-12-09T12:47:00.000Z', 'in'), P('2026-12-09T13:14:00.000Z', 'out'),
    P('2026-12-10T06:51:27.972Z', 'in'), P('2026-12-10T23:44:13.611Z', 'out'),
  ]
  const SEUILS_PROD = { appariementHeures: 20 }

  it('chaque journée porte son propre total, aucun jour doublé', () => {
    //  ⚠️ 236 min le 08/12 = les deux vraies sessions du soir (3 h 36 + 20 min).
    //     L'ancienne version y ajoutait toute la matinée du 09/12 → 14 h 32.
    expect(minutesTravailleesParJour({
      attendances: SEMAINE, employeeId: 'emp-hippo', seuils: SEUILS_PROD,
    })).toEqual({
      '2026-12-07': 662,
      '2026-12-08': 236,
      '2026-12-09': 636,
      '2026-12-10': 1013,
    })
  })

  it('la session de 23 h 47 reste au 08/12, celle de 00 h 26 au 09/12', () => {
    //  ⚠️ Deux badges à 39 minutes d'écart, mais deux journées différentes.
    //     C'est exactement ce que l'ancienne fenêtre confondait.
    const j = minutesTravailleesParJour({
      attendances: SEMAINE, employeeId: 'emp-hippo', seuils: SEUILS_PROD,
    })
    expect(j['2026-12-08']).toBe(216 + 20)
    expect(j['2026-12-09']).toBe(561 + 48 + 27)
  })

  it('la semaine fait 42 h 27 — donc 2 h 27 d\'heures sup, pas 8 h', () => {
    const j = minutesTravailleesParJour({
      attendances: SEMAINE, employeeId: 'emp-hippo', seuils: SEUILS_PROD,
    })
    const total = Object.values(j).reduce((a, b) => a + b, 0)
    expect(total).toBe(2547)
    expect(((total - 40 * 60) / 60).toFixed(2)).toBe('2.45')
  })

  it('la journée du 10/12 seule vaut 16 h 53, plafond 12 h dépassé de 4 h 53', () => {
    //  ⚠️ 06:51:27 → 23:44:13 UTC = 60 766 s. Le module ne doit plus la jeter.
    const jour = minutesTravailleesParJour({
      attendances: SEMAINE,
      employeeId: 'emp-hippo',
      seuils: SEUILS_PROD,
      jourSeulement: '2026-12-10',
    })
    expect(jour).toEqual({ '2026-12-10': 1013 })
    expect(((1013 - 720) / 60).toFixed(2)).toBe('4.88')
  })

  it('sans le seuil de l\'entreprise, la journée de 16 h 53 reste écartée', () => {
    //  ⚠️ Contrat par défaut 16 h : on ne FABRIQUE pas de durée douteuse.
    //     C'est pourquoi la paie doit lire `appariement_heures` en base.
    expect(minutesTravailleesParJour({
      attendances: SEMAINE, employeeId: 'emp-hippo', jourSeulement: '2026-12-10',
    })).toEqual({ '2026-12-10': 0 })
  })
})
