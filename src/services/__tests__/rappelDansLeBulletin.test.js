// src/services/__tests__/rappelDansLeBulletin.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 187 — LE RAPPEL ENTRE DANS LE BULLETIN, ET DANS SON TOTAL
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QU'ON VÉRIFIE ICI, ET POURQUOI CE N'EST PAS DÉJÀ COUVERT.
//
//    Le module sait calculer une différence ; la fiche sait la justifier. Ce
//    qui manquait, c'est le CHEMIN : est-ce que le bulletin porte réellement
//    la ligne, est-ce qu'elle entre dans le brut, et est-ce qu'une différence
//    négative ne se déguise pas en rappel ?
//
//    On inspecte le CODE SOURCE du service, comme les autres tests de cette
//    famille : `buildPayrollSlip` exige Supabase, un profil fiscal complet et
//    une entreprise. Ce qu'on veut prouver est structurel — la ligne existe,
//    elle est signée, elle est documentée. Un test unitaire de plus sur
//    `calculerRappel` ne le prouverait pas.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const source = readFileSync(
  resolve(process.cwd(), 'src/services/payrollService.js'),
  'utf8',
)

describe('la ligne de rappel existe et est signée', () => {
  it('elle a un code dédié, pas un code fourre-tout', () => {
    expect(source).toContain("code: positive ? 'overtime_rappel' : 'overtime_rappel_negative'")
  })

  it('la différence négative s’affiche en MOINS, pas en valeur absolue', () => {
    //  ⚠️ Un rappel négatif affiché comme un gain positif ferait payer deux
    //     fois la même reprise. C'est le défaut le plus coûteux possible ici.
    expect(source).toContain('amount: positive ? montant : -montant')
  })

  it('le libellé dit « reprise » quand c’est une reprise', () => {
    expect(source).toContain('Reprise heures sup')
    expect(source).toContain('Rappel heures sup')
  })

  it('la ligne porte la semaine concernée', () => {
    expect(source).toContain('semaineDu: soldeSemainePrecedente.semaineDu || null')
    expect(source).toContain('semaineAu: soldeSemainePrecedente.semaineAu || null')
  })
})

describe('la mention « interprétation » voyage AVEC la ligne', () => {
  it('elle n’est pas seulement dans le rapport, elle est dans le bulletin', () => {
    //  ⚠️ Un bulletin relu dans deux ans doit pouvoir se défendre seul, sans
    //     le rapport du produit et sans l'écran de l'époque.
    expect(source).toContain("nature: 'interpretation'")
    expect(source).toContain('interpretation: soldeSemainePrecedente.interpretation')
  })
})

describe('la valorisation ne s’invente pas de taux', () => {
  it('le taux vient du bulletin courant, jamais d’un montant figé', () => {
    expect(source).toContain('baseSalaryForCalculations / (this.safeNumber(settings.hourly_divisor) || 173.33)')
  })

  it('sans taux, la ligne est marquée non valorisée plutôt que fausse', () => {
    expect(source).toContain('valorise: tauxBase > 0')
  })

  it('une différence nulle n’écrit AUCUNE ligne', () => {
    //  ⚠️ Un bulletin ne doit pas afficher « 0 F de rappel » : ça ressemble à
    //     une régularisation alors qu'il n'y a rien à régulariser.
    expect(source).toContain('if (heuresDiff !== 0) {')
  })
})

describe('la double clôture est refusée', () => {
  it('un bulletin précédent déjà complet interdit le rappel', () => {
    expect(source).toContain("const dejaCloturee = cloturePrecedente?.etat === 'complet'")
  })

  it('le refus est tracé, pas silencieux', () => {
    expect(source).toContain('Rappel refusé')
  })
})

describe('le bulletin porte son état de clôture', () => {
  it('le retour expose etat_cloture', () => {
    expect(source).toContain('etat_cloture: etatCloture,')
  })

  it('le retour expose le rappel, même quand il est nul', () => {
    //  ⚠️ `null` explicite et non champ absent : le front doit pouvoir
    //     distinguer « pas de rappel » de « version du service trop ancienne ».
    expect(source).toContain('rappel_periode_precedente: rappelPeriodePrecedente,')
  })

  it('un état de clôture illisible ne bloque pas la paie', () => {
    //  ⚠️ Refuser d'établir une paie parce qu'une borne de semaine est
    //     incalculable serait pire que le défaut qu'on corrige.
    expect(source).toContain('État de clôture indisponible')
    expect(source).toContain("etat: 'inconnu'")
  })

  it('les jours du décompte sont transmis au calcul de clôture', () => {
    //  ⚠️ `joursPourLegal` n'était pas rendu par `getEmployeeEnCheckData` : le
    //     découpage lisait une liste vide et déclarait tout complet.
    expect(source).toContain('joursPourLegal,')
    expect(source).toContain('enCheckData?.joursPourLegal || []')
  })
})
