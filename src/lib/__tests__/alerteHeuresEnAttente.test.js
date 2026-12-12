// src/lib/__tests__/alerteHeuresEnAttente.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔔 ROUND 199 — NE PAS CRIER TROP FORT, SINON PLUS PERSONNE N'ÉCOUTE
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUI EST PROTÉGÉ ICI N'EST PAS « L'ALERTE PART ».
//    C'est « l'alerte ne part PAS » dans les trois cas où elle détruirait sa
//    propre valeur : aucune dette, dette insignifiante, dette déjà signalée.
//    Une alerte qui se répète apprend à ignorer toutes les suivantes.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  SEUIL_HEURES_SIGNIFICATIF,
  TYPE,
  empreinteDeLaDette,
  deciderAlerte,
  empreintesDesNotifications,
} from '../alerteHeuresEnAttente'

describe('1. ⚠️ On ne dépose rien quand il n’y a rien', () => {
  it('zéro heure → pas de notification', () => {
    expect(deciderAlerte({ heures: 0 }).deposer).toBe(false)
    expect(deciderAlerte({ heures: 0 }).raison).toBe('aucune_heure_en_attente')
  })

  it('une valeur illisible ou négative ne déclenche rien', () => {
    expect(deciderAlerte({ heures: -3 }).deposer).toBe(false)
    expect(deciderAlerte({ heures: 'beaucoup' }).deposer).toBe(false)
    expect(deciderAlerte({ heures: null }).deposer).toBe(false)
  })
})

describe('2. ⚠️ En dessous du seuil, on ne dérange pas', () => {
  it('trois heures ne déclenchent pas de notification', () => {
    const d = deciderAlerte({ heures: 3 })
    expect(d.deposer).toBe(false)
    expect(d.raison).toBe('sous_le_seuil')
  })

  it('le seuil lui-même déclenche — il est inclusif', () => {
    //  ⚠️ Un seuil exclusif ferait qu'« à partir de 4 h » ne signalerait
    //     jamais 4 h : la phrase et le code diraient deux choses différentes.
    expect(deciderAlerte({ heures: SEUIL_HEURES_SIGNIFICATIF }).deposer).toBe(true)
  })

  it('le seuil est un paramètre, pas une constante cachée', () => {
    const d = deciderAlerte({ heures: 3, seuil: 2 })
    expect(d.deposer).toBe(true)
  })

  it('⚠️ une dette sous le seuil reste une dette — elle est juste déjà dite ailleurs', () => {
    const d = deciderAlerte({ heures: 2 })
    expect(d.deposer).toBe(false)
    //  Le module ne prétend pas qu'il n'y a rien : il dit « pas de notification ».
    expect(d.empreinte).toBeNull()
  })
})

describe('3. ⚠️ On ne répète pas la même alerte', () => {
  it('une dette déjà signalée ne redépose pas', () => {
    const e = empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7, periode: '2026-03' })
    const d = deciderAlerte({
      heures: 7, periode: '2026-03', entrepriseId: 'ENT', empreintesDejaSignalees: [e],
    })
    expect(d.deposer).toBe(false)
    expect(d.raison).toBe('deja_signalee')
    expect(d.empreinte).toBe(e)
  })

  it('⚠️ une dette PLUS GROSSE est une AUTRE dette — elle doit être signalée', () => {
    const ancienne = empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7, periode: '2026-03' })
    const d = deciderAlerte({
      heures: 20, periode: '2026-03', entrepriseId: 'ENT', empreintesDejaSignalees: [ancienne],
    })
    expect(d.deposer).toBe(true)
  })

  it('une dette sur une AUTRE période est une autre dette', () => {
    const mars = empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7, periode: '2026-03' })
    const d = deciderAlerte({
      heures: 7, periode: '2026-04', entrepriseId: 'ENT', empreintesDejaSignalees: [mars],
    })
    expect(d.deposer).toBe(true)
  })

  it('une autre ENTREPRISE a sa propre mémoire', () => {
    const e = empreinteDeLaDette({ entrepriseId: 'AUTRE', heures: 7, periode: '2026-03' })
    const d = deciderAlerte({
      heures: 7, periode: '2026-03', entrepriseId: 'ENT', empreintesDejaSignalees: [e],
    })
    expect(d.deposer).toBe(true)
  })
})

describe('4. ⚠️ L’empreinte ne change pas toute seule', () => {
  it('deux appels le même jour donnent la même empreinte', () => {
    const a = empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7, periode: '2026-03' })
    const b = empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7, periode: '2026-03' })
    expect(a).toBe(b)
  })

  it('⚠️ elle NE CONTIENT PAS la date du jour', () => {
    //  Une empreinte journalière redéposerait une notification chaque matin :
    //  exactement le bruit qu'on veut éviter.
    const e = empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7, periode: '2026-03' })
    const aujourdhui = new Date().toISOString().slice(0, 10)
    expect(e).not.toContain(aujourdhui)
  })

  it('un arrondi flottant ne crée pas une seconde dette', () => {
    const a = empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7, periode: '2026-03' })
    const b = empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7.0000000001, periode: '2026-03' })
    expect(a).toBe(b)
  })

  it('7,5 h et 7 h restent deux dettes distinctes', () => {
    const a = empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7.5, periode: '2026-03' })
    const b = empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7, periode: '2026-03' })
    expect(a).not.toBe(b)
  })
})

describe('5. Le message : informer, puis orienter', () => {
  it('le titre porte les heures et le mot « à valoriser »', () => {
    const d = deciderAlerte({ heures: 7, entrepriseId: 'ENT' })
    expect(d.titre).toBe('7 h d’heures complémentaires restent à valoriser')
  })

  it('⚠️ le corps dit que les heures sont DUES', () => {
    const d = deciderAlerte({ heures: 7, entrepriseId: 'ENT' })
    expect(d.corps).toMatch(/sont dues/i)
  })

  it('⚠️ le corps dit que le bulletin n’est pas définitif', () => {
    const d = deciderAlerte({ heures: 7, entrepriseId: 'ENT' })
    expect(d.corps).toMatch(/déclaré définitif/i)
  })

  it('le corps dit COMMENT débloquer : convention, ou décision motivée', () => {
    const d = deciderAlerte({ heures: 7, entrepriseId: 'ENT' })
    expect(d.corps).toMatch(/convention collective de branche/i)
    expect(d.corps).toMatch(/décision de l’entreprise motivée/i)
  })

  it('⚠️ le corps rappelle que le taux ne s’invente pas', () => {
    const d = deciderAlerte({ heures: 7, entrepriseId: 'ENT' })
    expect(d.corps).toMatch(/ne peut pas être inventé/i)
  })

  it('⚠️ la gravité est `attention`, jamais `critique`', () => {
    //  `critique` est réservé à ce qui est imposé sans accord. Une dette non
    //  chiffrée est un problème à traiter, pas une décision prise en douce.
    const d = deciderAlerte({ heures: 7, entrepriseId: 'ENT' })
    expect(d.gravite).toBe('attention')
    expect(d.gravite).not.toBe('critique')
  })

  it('le type est celui qui existe déjà en base', () => {
    expect(TYPE).toBe('heures_complementaires_en_attente')
  })

  it('le corps est assez long pour la contrainte SQL (20 caractères)', () => {
    const d = deciderAlerte({ heures: 7, entrepriseId: 'ENT' })
    expect(d.corps.length).toBeGreaterThanOrEqual(20)
    expect(d.titre.length).toBeGreaterThanOrEqual(5)
  })
})

describe('6. La mémoire, relue depuis ce que l’entreprise a lu', () => {
  it('relit les heures dans le titre', () => {
    //  ⚠️ ON PASSE L'ENTREPRISE EN CONTEXTE : les lignes rendues par
    //     `encheck_notifications_non_lues` ne la portent pas. Sans ce
    //     contexte, l'empreinte serait `|sans-periode|7` et ne correspondrait
    //     jamais à celle qu'on cherche — c'est le défaut que ce test a trouvé.
    const e = empreintesDesNotifications(
      [{ type: TYPE, titre: '7 h d’heures complémentaires restent à valoriser' }],
      { entrepriseId: 'ENT' },
    )
    expect(e).toContain(empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7 }))
  })

  it('accepte une ligne qui porte elle-même son entreprise', () => {
    //  ⚠️ `entreprise_id`, PAS `enterprise_id` : la convention du dépôt est
    //     française. Écrit à l'anglaise dans ce test au premier jet, il
    //     « prouvait » un défaut qui n'existait pas — le module lisait bien la
    //     colonne, c'est le test qui regardait la mauvaise.
    const e = empreintesDesNotifications([
      { type: TYPE, titre: '7 h d’heures complémentaires restent à valoriser', entreprise_id: 'ENT' },
    ])
    expect(e).toContain(empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7 }))
  })

  it('ignore les autres types', () => {
    const e = empreintesDesNotifications([
      { type: 'changement_fondement_applique', titre: '12 h de quelque chose', enterprise_id: 'ENT' },
    ])
    expect(e).toEqual([])
  })

  it('ne plante pas sur une ligne inattendue', () => {
    //  Une alerte qui tombe en erreur cesse d'alerter : on tolère l'imprévu.
    expect(() => empreintesDesNotifications([null, {}, { type: TYPE }])).not.toThrow()
    expect(empreintesDesNotifications([null, {}, { type: TYPE }])).toEqual([])
  })

  it('accepte une entrée absente', () => {
    expect(empreintesDesNotifications()).toEqual([])
  })

  it('⚠️ relit aussi une heure décimale', () => {
    const e = empreintesDesNotifications(
      [{ type: TYPE, titre: '7.5 h d’heures complémentaires restent à valoriser' }],
      { entrepriseId: 'ENT' },
    )
    expect(e).toContain(empreinteDeLaDette({ entrepriseId: 'ENT', heures: 7.5 }))
  })
})

describe('7. Le parcours complet, tel qu’il se produira', () => {
  it('⚠️ première alerte → déposée ; seconde lecture du même état → rien', () => {
    const etat = { heures: 7, periode: '2026-03', entrepriseId: 'ENT' }

    const premiere = deciderAlerte(etat)
    expect(premiere.deposer).toBe(true)

    //  Ce que l'entreprise lira, et que la base gardera :
    const notifications = [{ type: TYPE, titre: premiere.titre }]

    const seconde = deciderAlerte({
      ...etat,
      empreintesDejaSignalees: empreintesDesNotifications(notifications, {
        entrepriseId: 'ENT',
        periode: '2026-03',
      }),
    })
    expect(seconde.deposer).toBe(false)
    expect(seconde.raison).toBe('deja_signalee')
  })
})
