// ═══════════════════════════════════════════════════════════════════════════
// 📊 LES CHIFFRES DE LA PAGE « EMPLOYÉS » — ce qu'ils comptent, et quand ils
//    refusent de compter
//
// Sa demande du 5/12 : « il faut des chiffres qu'un utilisateur peut
// comprendre ». Un chiffre incompréhensible est souvent un chiffre FAUX :
// ces tests prennent les cas réels d'EN-NOUS, relevés en base le 5/12, et
// vérifient que la page ne raconte plus n'importe quoi.
//
// Les trois fautes que ce fichier empêche
//   1. QUATRE RETARDS UN SAMEDI. Quatre personnes ont un horaire lundi→
//      vendredi ; le samedi, l'ancien calcul voyait « 8 h passées, aucun
//      pointage » et comptait quatre retards.
//   2. LA TOLÉRANCE IGNORÉE. Chaque horaire déclare 15 min ; le code en
//      appliquait 10 en dur. Une arrivée à 08:12 était un retard de 12 min
//      alors que l'entreprise avait dit « 15 min ».
//   3. LE POURCENTAGE QUI NE VEUT RIEN DIRE. 20 présences sur 17 jours font
//      1,18 personne par jour : « ↘ 15 % » se comprend seulement si on fait
//      le calcul de tête. On affiche désormais des personnes.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, expect, it } from 'vitest'
import {
  tailleDePresence,
  ecartEnPersonnes,
  ecartEnPourcent,
  heureDebutPrevue,
  joursTravailles,
  joursTravaillesEntre,
  moyennePresents,
  phraseEcart,
  retardDuJour,
  surTotal,
  toleranceDe,
  TOLERANCE_PAR_DEFAUT,
} from '../chiffresEmployes'

// ── Les horaires réels d'EN-NOUS, tels que lus en base ───────────────────
// « Journée de travail » : 08:00 → 17:00, lundi→vendredi, tolérance 15 min.
const horaireStandard = {
  use_custom_hours: false,
  schedule_id: 'ws-1',
  work_schedules: {
    name: 'Journée de travail',
    start_time: '08:00:00',
    end_time: '17:00:00',
    work_days: [1, 2, 3, 4, 5],
    late_tolerance_minutes: 15,
  },
}

// « Personnalisé » d'Hippo : heures VIDES. C'est le cas réel qui rendait
// tout calcul de retard impossible — sans qu'on le dise.
const horaireInconnu = {
  use_custom_hours: true,
  schedule_id: null,
  custom_start_time: null,
  custom_end_time: null,
  custom_work_days: null,
  work_schedules: null,
}

const SAMEDI = 6
const VENDREDI = 5
const LUNDI = 1

describe('le retard ne se compte que les jours travaillés', () => {
  it('UN SAMEDI, PERSONNE N’EST EN RETARD — le cas EN-NOUS du 5/12', () => {
    //  Sans cette garde, la page affichait « 4 » : RECETTE A, RECETTE B,
    //  Hector et ya, tous en horaire lundi→vendredi, tous « en retard »
    //  un jour où ils ne devaient pas venir.
    const retard = retardDuJour({
      horaire: horaireStandard,
      jourSemaine: SAMEDI,
      arriveeMinutes: null,
      maintenantMinutes: 10 * 60 + 40, // 10 h 40 : 8 h est bien dépassée
    })
    expect(retard).toBeNull()
  })

  it('un vendredi, la même situation EST un retard', () => {
    const retard = retardDuJour({
      horaire: horaireStandard,
      jourSemaine: VENDREDI,
      arriveeMinutes: null,
      maintenantMinutes: 10 * 60 + 40,
    })
    //  8 h → 10 h 40 = 160 minutes
    expect(retard).toBe(160)
  })

  it('la tolérance de l’horaire est RESPECTÉE — 15 min chez EN-NOUS', () => {
    //  08:12 : 12 minutes. L'ancien code (10 min en dur) criait au retard ;
    //  l'entreprise avait pourtant déclaré 15 minutes de tolérance.
    expect(retardDuJour({
      horaire: horaireStandard, jourSemaine: LUNDI, arriveeMinutes: 8 * 60 + 12,
    })).toBeNull()

    //  08:16 : 16 minutes, au-delà des 15 déclarées → retard de 16 min.
    expect(retardDuJour({
      horaire: horaireStandard, jourSemaine: LUNDI, arriveeMinutes: 8 * 60 + 16,
    })).toBe(16)
  })

  it('une arrivée à l’heure, ou en avance, n’est jamais un retard', () => {
    expect(retardDuJour({
      horaire: horaireStandard, jourSemaine: LUNDI, arriveeMinutes: 8 * 60,
    })).toBeNull()
    expect(retardDuJour({
      horaire: horaireStandard, jourSemaine: LUNDI, arriveeMinutes: 7 * 60 + 30,
    })).toBeNull()
  })

  it('sans horaire connu, on ne mesure RIEN — on n’invente pas un référent', () => {
    //  Le cas d'Hippo : horaire « personnalisé » aux heures vides. L'ancien
    //  code ne le comptait ni présent ni en retard, sans le dire.
    expect(retardDuJour({
      horaire: horaireInconnu, jourSemaine: LUNDI, maintenantMinutes: 10 * 60,
    })).toBeNull()
    expect(retardDuJour({
      horaire: null, jourSemaine: LUNDI, maintenantMinutes: 10 * 60,
    })).toBeNull()
    //  Et on sait LE DIRE : le module avoue qu'il ne sait pas.
    expect(joursTravailles(horaireInconnu)).toBeNull()
    expect(heureDebutPrevue(horaireInconnu)).toBeNull()
  })

  it('un jour « personnalisé » qui travaille le samedi compte le samedi', () => {
    const horaireSamedi = {
      use_custom_hours: true,
      custom_start_time: '09:00',
      custom_end_time: '13:00',
      custom_work_days: [1, 2, 3, 4, 5, 6],
      work_schedules: null,
    }
    expect(joursTravailles(horaireSamedi)).toContain(SAMEDI)
    expect(retardDuJour({
      horaire: horaireSamedi, jourSemaine: SAMEDI, arriveeMinutes: 9 * 60 + 30,
    })).toBe(30)
  })

  it('la tolérance vient de l’horaire ; à défaut, du repli', () => {
    expect(toleranceDe(horaireStandard)).toBe(15)
    expect(toleranceDe(horaireInconnu)).toBe(TOLERANCE_PAR_DEFAUT)
    expect(toleranceDe({ work_schedules: { late_tolerance_minutes: 0 } })).toBe(0)
    //  Une valeur aberrante ne doit pas désarmer la mesure.
    expect(toleranceDe({ work_schedules: { late_tolerance_minutes: -5 } }))
      .toBe(TOLERANCE_PAR_DEFAUT)
    expect(toleranceDe({ work_schedules: { late_tolerance_minutes: null } }))
      .toBe(TOLERANCE_PAR_DEFAUT)
  })
})

describe('les jours travaillés', () => {
  it('un horaire sans jour déclaré vaut la semaine de travail', () => {
    expect(joursTravailles({ use_custom_hours: false, work_schedules: {} }))
      .toEqual([1, 2, 3, 4, 5])
  })

  it('compte les jours de la fenêtre, pas ceux du calendrier', () => {
    //  Du 5 au 12 novembre 2026 (7 jours) : lun 9 → ven 13 ? Non : on prend
    //  une fenêtre réelle et on compare au calendrier.
    const du = new Date('2026-11-05T00:00:00Z') // jeudi
    const au = new Date('2026-11-12T00:00:00Z') // jeudi suivant
    const jourSemaineDe = (d) => {
      const n = new Date(d).getUTCDay()
      return n === 0 ? 7 : n
    }
    const jours = joursTravaillesEntre({ du, au, jourSemaineDe, jours: [1, 2, 3, 4, 5] })
    //  7 jours calendaires : jeu, ven, sam, dim, lun, mar, mer → 5 ouvrés
    expect(jours).toHaveLength(5)
  })

  it('un jour sans pointage compte POUR ZÉRO, pas comme un trou', () => {
    //  ⚠️ C'est la différence avec l'ancien calcul : il ne divisait que par
    //  les jours « habités », ce qui effaçait les absences collectives —
    //  précisément ce qu'un patron veut voir.
    const presences = new Map([['2026-11-23', 1], ['2026-11-24', 2]])
    const jours = ['2026-11-23', '2026-11-24', '2026-11-25']
    expect(moyennePresents(presences, jours)).toBe(1) // 3 sur 3 jours
  })

  /*  ═══════════════════════════════════════════════════════════════════════
      LA FAUTE DU 6/12 — « NaN » AFFICHÉ DANS LA CARTE PRÉSENTS

      La page range, pour chaque jour, un `Set` des personnes ayant pointé.
      `moyennePresents` faisait `Number(new Set(...))`, ce qui vaut `NaN`.
      Résultat à l'écran : « ↘ NaN », « NaN personne de moins qu'un jour
      ordinaire », « NaN de moyenne sur 21 jours travaillés ».

      ⚠️ ET MES 18 TESTS NE L'ONT PAS VU, parce qu'ils passaient un `Map` de
      NOMBRES — mon idée du format, pas celui de l'appelant. Ces tests-ci
      utilisent donc la forme RÉELLE. Un test qui n'emploie pas les vraies
      données ne prouve rien : il valide une intention.
      ═══════════════════════════════════════════════════════════════════════ */

  it('compte les personnes d’un `Set` — la forme que la page envoie vraiment', () => {
    const presences = new Map([
      ['2026-11-23', new Set(['emp-1'])],
      ['2026-11-24', new Set(['emp-1', 'emp-2'])],
    ])
    const jours = ['2026-11-23', '2026-11-24', '2026-11-25']
    const moyenne = moyennePresents(presences, jours)
    //  1 + 2 + 0 sur 3 jours
    expect(moyenne).toBe(1)
    expect(Number.isFinite(moyenne), 'la moyenne est NaN').toBe(true)
  })

  it('accepte aussi un tableau et un nombre, pour ne jamais rendre NaN', () => {
    expect(tailleDePresence(new Set([1, 2, 3]))).toBe(3)
    expect(tailleDePresence([1, 2])).toBe(2)
    expect(tailleDePresence(4)).toBe(4)
    expect(tailleDePresence(0)).toBe(0)
    //  Ce qu'on ne sait pas lire vaut zéro : un jour illisible ne doit pas
    //  contaminer la moyenne de tous les autres.
    expect(tailleDePresence(null)).toBe(0)
    expect(tailleDePresence(undefined)).toBe(0)
    expect(tailleDePresence('bonjour')).toBe(0)
    expect(tailleDePresence(NaN)).toBe(0)
  })

  it('sans jour travaillé, il n’y a pas de moyenne — et pas de zéro inventé', () => {
    expect(moyennePresents(new Map(), [])).toBeNull()
  })
})

describe('la chaîne complète, avec les données réelles d’EN-NOUS', () => {
  it('17 jours de pointages réels produisent « 1,2 » et « 0,2 » — jamais NaN', () => {
    //  ⚠️ C'est CE test qui manquait le 5/12. Il ne teste pas une fonction
    //  isolée : il rejoue la chaîne que la page exécute vraiment —
    //  `Set` de personnes par jour → moyenne → écart → phrase affichée.
    const releve = [
      ['2026-11-06', 1], ['2026-11-07', 1], ['2026-11-09', 1], ['2026-11-10', 1],
      ['2026-11-12', 1], ['2026-11-15', 1], ['2026-11-17', 2], ['2026-11-19', 1],
      ['2026-11-20', 1], ['2026-11-22', 1], ['2026-11-23', 1], ['2026-11-24', 2],
      ['2026-11-26', 2], ['2026-11-28', 1], ['2026-11-29', 1], ['2026-12-03', 1],
      ['2026-12-05', 1],
    ]
    //  La forme EXACTE que la page construit : un `Set` par jour.
    const jours = new Map(releve.map(([jour, n]) => [
      jour,
      new Set(Array.from({ length: n }, (_, i) => `emp-${jour}-${i}`)),
    ]))
    const cles = [...jours.keys()]

    const moyenne = moyennePresents(jours, cles)
    expect(Number.isFinite(moyenne), `moyenne = ${moyenne}`).toBe(true)
    expect(moyenne.toFixed(1).replace('.0', '.',)).toBe('1.2')

    const ecart = ecartEnPersonnes(1, moyenne)
    expect(ecart).toBe(-0.2) // 20 présences / 17 jours = 1,1765 → −0,18 arrondi
    expect(ecartEnPourcent(1, moyenne)).toBe(-15)

    const phrase = phraseEcart(ecart)
    expect(phrase).toBe('0,2 personne de moins qu’un jour ordinaire')
    //  Le contrôle qui aurait attrapé le bug en une ligne :
    expect(`${moyenne} ${ecart} ${phrase}`).not.toContain('NaN')
  })
})

describe('l’écart se dit en personnes', () => {
  //  Les chiffres réels d'EN-NOUS : 20 présences sur 17 jours ouvrés.
  const moyenneEnNous = 20 / 17 // 1,1765

  it('« 15 % » devient « 0,2 personne de moins »', () => {
    expect(ecartEnPersonnes(1, moyenneEnNous)).toBe(-0.2)
    expect(phraseEcart(-0.2)).toBe('0,2 personne de moins qu’un jour ordinaire')
  })

  it('le pourcentage reste disponible, pour qui le cherche', () => {
    expect(ecartEnPourcent(1, moyenneEnNous)).toBe(-15)
    expect(ecartEnPourcent(2, moyenneEnNous)).toBe(70)
  })

  it('à égalité, on le dit en mots — pas « 0 % »', () => {
    expect(phraseEcart(0)).toBe('autant qu’un jour ordinaire')
  })

  it('dans l’autre sens, la phrase dit « de plus »', () => {
    expect(phraseEcart(1.5)).toBe('1,5 personnes de plus qu’un jour ordinaire')
  })

  it('ni l’écart ni la phrase ne laissent passer un NaN', () => {
    //  Le second filet : même si un appelant se trompe, l'écran ne doit pas
    //  afficher « NaN ». On préfère ne rien dire.
    expect(ecartEnPersonnes(1, NaN)).toBeNull()
    expect(ecartEnPersonnes(NaN, 1.2)).toBeNull()
    expect(ecartEnPourcent(1, NaN)).toBeNull()
    expect(phraseEcart(NaN)).toBe('')
  })

  it('sans moyenne, aucun écart : on préfère le silence au faux zéro', () => {
    expect(ecartEnPersonnes(1, null)).toBeNull()
    expect(ecartEnPersonnes(1, 0)).toBeNull()
    expect(phraseEcart(null)).toBe('')
    expect(ecartEnPourcent(1, null)).toBeNull()
  })
})

describe('un chiffre porte toujours son total', () => {
  it('« 3 sur 6 », jamais « 3 » tout seul', () => {
    expect(surTotal(3, 6)).toBe('3 personnes sur 6')
    expect(surTotal(1, 6)).toBe('1 personne sur 6')
  })

  it('ne divise pas par zéro : rend null', () => {
    expect(surTotal(0, 0)).toBeNull()
    expect(surTotal(3, undefined)).toBeNull()
  })
})
