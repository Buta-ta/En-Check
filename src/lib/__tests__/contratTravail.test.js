// src/lib/__tests__/contratTravail.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 188 — LE CONTRAT DE TRAVAIL, PAR EMPLOYÉ
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUE CES TESTS PROUVENT.
//
//    Le produit stockait `contract_type` depuis toujours et ne le confrontait à
//    rien. Ces tests fixent ce que la loi 2017-05 et la CCT 2005 permettent
//    d'en dire — et surtout ce qu'elles NE permettent PAS d'en dire.
//
//    Le cas le plus important est le temps partiel : c'est lui qui décide si le
//    seuil de 40 h s'applique, donc si les heures sup sont payées ou non.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import {
  TYPES_CONTRAT,
  qualifierTypeDeContrat,
  qualifierTempsPartiel,
  controlerEssai,
  controlerContrat,
  seuilPourCeSalarie,
  echeanceCDD,
  heuresHebdomadairesDepuisMensuel,
  categorieEssaiDepuisClassification,
} from '../contratTravail'

/*  ═══════════════════════════════════════════════════════════════════════════
    LE TEMPS PARTIEL — art. 14 : « inférieure d'un cinquième au moins »
    Sur 40 h : 40 × 4/5 = 32 h. À 32 h ou moins, c'est un temps partiel.
    ═══════════════════════════════════════════════════════════════════════════ */
describe('qualifierTempsPartiel — le seuil qui commande tout', () => {
  it('20 h/semaine est un temps partiel', () => {
    const q = qualifierTempsPartiel({ heuresSemaine: 20 })
    expect(q.tempsPartiel).toBe(true)
    expect(q.seuilTempsPartiel).toBe(32)
    expect(q.article).toBe('loi 2017-05, art. 14')
  })

  it('32 h est encore un temps partiel — c’est la limite exacte', () => {
    expect(qualifierTempsPartiel({ heuresSemaine: 32 }).tempsPartiel).toBe(true)
  })

  it('33 h n’en est plus un', () => {
    expect(qualifierTempsPartiel({ heuresSemaine: 33 }).tempsPartiel).toBe(false)
  })

  it('39 h n’est PAS un temps partiel — et le motif le dit', () => {
    //  ⚠️ Le piège : « moins de 40 h » se lit souvent comme du temps partiel.
    //     La loi dit « un cinquième de moins au moins », soit 32 h.
    const q = qualifierTempsPartiel({ heuresSemaine: 39 })
    expect(q.tempsPartiel).toBe(false)
    expect(q.motif).toContain('32')
    expect(q.motif).toContain('seuil légal de 40 h s’y applique')
  })

  it('sans durée renseignée, le produit ne devine pas', () => {
    const q = qualifierTempsPartiel({ heuresSemaine: null })
    expect(q.tempsPartiel).toBeNull()
  })

  it('le seuil suit la durée légale du pays, pas un 40 écrit en dur', () => {
    //  ⚠️ Sur une base de 35 h, le seuil est 28 h (35 × 4/5) — pas 32.
    expect(qualifierTempsPartiel({ heuresSemaine: 28, dureeLegale: 35 }).seuilTempsPartiel).toBe(28)
    expect(qualifierTempsPartiel({ heuresSemaine: 28, dureeLegale: 35 }).tempsPartiel).toBe(true)
    //  ⚠️ Et 30 h sur 35 h n'en est PAS : 30/35 = 86 %, il manque 5 points.
    //     Mon premier test affirmait le contraire ; le code avait raison.
    expect(qualifierTempsPartiel({ heuresSemaine: 30, dureeLegale: 35 }).tempsPartiel).toBe(false)
  })
})

describe('seuilPourCeSalarie — le lien avec les heures sup', () => {
  it('un temps partiel n’a AUCUN seuil d’heures sup — null, pas 40', () => {
    //  🔴 LE CŒUR DU ROUND. Un 20 h à qui on applique 40 h ne déclenche
    //     jamais rien : ses 6 heures au-delà du contrat ne sont pas vues.
    const s = seuilPourCeSalarie({
      codePays: 'BJ',
      contrat: { contract_hours_per_month: Math.round(20 * 52 / 12 * 100) / 100 },
    })
    expect(s.seuil).toBeNull()
    expect(s.regime).toBe('temps_partiel')
    expect(s.motif).toContain('heures complémentaires')
  })

  it('un contrat à temps plein applique la durée légale', () => {
    const s = seuilPourCeSalarie({ codePays: 'BJ', contrat: { contract_hours_per_month: 173.33 } })
    expect(s.seuil).toBe(40)
    expect(s.regime).toBe('duree_legale')
  })

  it('sans durée contractuelle, le produit dit que c’est un défaut de donnée', () => {
    const s = seuilPourCeSalarie({ codePays: 'BJ', contrat: {} })
    expect(s.seuil).toBe(40)
    expect(s.motif).toContain('DÉFAUT DE DONNÉE')
  })
})

/*  ═══════════════════════════════════════════════════════════════════════════
    LE TYPE DE CONTRAT — dont deux qui ne sont pas des contrats de travail
    ═══════════════════════════════════════════════════════════════════════════ */
describe('qualifierTypeDeContrat', () => {
  it('CDI et CDD sont des contrats de travail', () => {
    expect(qualifierTypeDeContrat('CDI').contractuel).toBe(true)
    expect(qualifierTypeDeContrat('CDD').contractuel).toBe(true)
  })

  it('Freelance N’EST PAS un contrat de travail', () => {
    //  ⚠️ Un freelance est un prestataire : pas de lien de subordination, donc
    //     pas de contrat de travail (art. 6). Le compter comme salarié fausse
    //     l'effectif, les congés et la déclaration CNSS.
    const q = qualifierTypeDeContrat('Freelance')
    expect(q.contractuel).toBe(false)
    expect(q.motif).toContain('subordination')
  })

  it('Stage n’est pas couvert par la loi 2017-05', () => {
    expect(qualifierTypeDeContrat('Stage').contractuel).toBe(false)
  })

  it('Intérim est marqué double contrat, et hors effectif de l’utilisatrice', () => {
    const q = qualifierTypeDeContrat('Interim')
    expect(q.fiche.doubleContrat).toBe(true)
    expect(q.fiche.horsEffectifUtilisatrice).toBe(true)
  })

  it('un type vide n’est pas une erreur : le verbal vaut CDI', () => {
    const q = qualifierTypeDeContrat('')
    expect(q.connu).toBe(false)
    expect(q.motif).toContain('CCT 2005, art. 7')
  })
})

/*  ═══════════════════════════════════════════════════════════════════════════
    L'ESSAI — les durées viennent de la CCT, jamais de la loi
    ═══════════════════════════════════════════════════════════════════════════ */
describe('controlerEssai', () => {
  it('15 jours pour un occasionnel : conforme', () => {
    expect(controlerEssai({ type: 'CDD', categorie: 'occasionnel', dureeJours: 15 }).conforme).toBe(true)
  })

  it('16 jours pour un occasionnel : un jour de trop', () => {
    const c = controlerEssai({ type: 'CDD', categorie: 'occasionnel', dureeJours: 16 })
    expect(c.conforme).toBe(false)
    expect(c.depassement).toBe(1)
  })

  it('3 mois pour un cadre : conforme (90 jours)', () => {
    expect(controlerEssai({ type: 'CDI', categorie: 'maitrise', dureeJours: 90 }).conforme).toBe(true)
  })

  it('6 mois pour un agent d’exécution : refusé', () => {
    const c = controlerEssai({ type: 'CDI', categorie: 'execution', dureeJours: 180 })
    expect(c.conforme).toBe(false)
    expect(c.limiteJours).toBe(30)
  })

  it('un essai renouvelé sur un CDD est irrégulier, MÊME court', () => {
    //  ⚠️ C'est la règle la plus violée en pratique. 10 jours renouvelés font
    //     20 jours, sous la limite d'un mois — et pourtant c'est illégal.
    const c = controlerEssai({ type: 'CDD', categorie: 'execution', dureeJours: 10, renouvele: true })
    expect(c.conforme).toBe(false)
    expect(c.motif).toContain('PAS renouvelable')
  })

  it('un essai renouvelé sur un CDI reste permis', () => {
    expect(controlerEssai({ type: 'CDI', categorie: 'execution', dureeJours: 20, renouvele: true }).conforme)
      .toBe(true)
  })

  it('sans catégorie, le produit refuse de choisir', () => {
    const c = controlerEssai({ type: 'CDI', categorie: null, dureeJours: 45 })
    expect(c.conforme).toBeNull()
    expect(c.motif).toContain('ne peut pas choisir')
  })

  it('la source est la CCT, et elle est nommée', () => {
    expect(controlerEssai({ type: 'CDI', categorie: 'execution', dureeJours: 30 }).source)
      .toBe('convention_collective')
  })
})

/*  ═══════════════════════════════════════════════════════════════════════════
    LE CONTRÔLE COMPLET
    ═══════════════════════════════════════════════════════════════════════════ */
describe('controlerContrat', () => {
  it.each(['Autre', 'Stage', 'Freelance', 'Apprentissage'])('ne qualifie pas automatiquement les règles de travail pour %s', (type) => {
    const r = controlerContrat({ codePays: 'BJ', contrat: { contract_type: type, classification: 'employe', essai_jours: 180, contract_hours_per_month: 80 } })
    expect(r.manques.find(m => m.champ === 'essai_jours')).toBeUndefined()
    expect(r.tempsPartiel).toBeNull()
    expect(r.alertes.some(a => a.niveau === 'inconnu')).toBe(true)
  })

  it('un CDD sans terme est signalé, avec son article', () => {
    const c = controlerContrat({ codePays: 'BJ', contrat: { contract_type: 'CDD' } })
    const manque = c.manques.find((m) => m.champ === 'contract_end_date')
    expect(manque).toBeTruthy()
    expect(manque.texte).toContain('art. 12')
  })

  it('un CDI n’exige pas de terme', () => {
    const c = controlerContrat({ codePays: 'BJ', contrat: { contract_type: 'CDI' } })
    expect(c.manques.find((m) => m.champ === 'contract_end_date')).toBeUndefined()
  })

  it('un temps partiel déclenche l’alerte « heures complémentaires »', () => {
    const c = controlerContrat({
      codePays: 'BJ',
      contrat: { contract_type: 'CDI', contract_hours_per_month: 86.67 },
    })
    const alerte = c.alertes.find((a) => a.niveau === 'a_calculer')
    expect(alerte).toBeTruthy()
    expect(alerte.texte).toContain('COMPLÉMENTAIRES')
    /*  🔴 ROUND 191 — CE TEST FIGEAIT UNE PHRASE DEVENUE FAUSSE.
        Il exigeait « ne les paie pas ». Depuis que le taux peut être saisi
        avec sa source et son article, le produit PEUT les valoriser — et il
        le fait quand le taux existe. Ce qui reste vrai, c'est le DÉFAUT : sans
        taux renseigné, les heures sont comptées sans être valorisées.
        ⚠️ On vérifie donc le fait, pas la formule : ni l'un ni l'autre ne
        doit prétendre qu'aucun taux n'existe quelque part. */
    expect(alerte.texte).toContain('Aucun texte national ne fixe leur majoration')
    expect(alerte.texte).toContain('les compte sans les valoriser')
    expect(alerte.texte).not.toContain('n’est pas dans la fiche')
  })

  it('un temps plein ne déclenche PAS cette alerte', () => {
    const c = controlerContrat({
      codePays: 'BJ',
      contrat: { contract_type: 'CDI', contract_hours_per_month: 173.33 },
    })
    expect(c.alertes.find((a) => a.niveau === 'a_calculer')).toBeUndefined()
  })

  it('le CDD signale que l’écrit n’est pas vérifiable', () => {
    //  ⚠️ Le produit ne stocke pas l'existence du document. Le dire est le seul
    //     comportement honnête ; faire comme si l'écrit était acquis, non.
    const c = controlerContrat({ codePays: 'BJ', contrat: { contract_type: 'CDD' } })
    const alerte = c.alertes.find((a) => a.texte.includes('pas encore'))
    expect(alerte).toBeTruthy()
  })

  it('un pays sans règle rend « je ne sais pas », jamais « conforme »', () => {
    const c = controlerContrat({ codePays: 'CG', contrat: { contract_type: 'CDD' } })
    expect(c.sourceLue).toBe(false)
    expect(c.alertes[0].niveau).toBe('inconnu')
    expect(c.alertes[0].texte).toContain('Ce n’est pas une conformité')
  })
})

describe('echeanceCDD', () => {
  it('compte les jours restants', () => {
    const e = echeanceCDD({ contract_end_date: '2026-12-31', aujourdhui: '2026-12-01' })
    expect(e.joursRestants).toBe(30)
    expect(e.proche).toBe(true)
    expect(e.echu).toBe(false)
  })

  it('un terme dépassé est signalé échu', () => {
    const e = echeanceCDD({ contract_end_date: '2026-12-01', aujourdhui: '2026-12-11' })
    expect(e.joursRestants).toBe(-10)
    expect(e.echu).toBe(true)
  })

  it('sans terme, rien à dire', () => {
    expect(echeanceCDD({ contract_end_date: null })).toBeNull()
  })
})

describe('la liste des types reste alignée sur l’écran', () => {
  it('les six types proposés par FicheEmployeModal sont connus', () => {
    //  ⚠️ Si l'écran ajoute un type sans l'ajouter ici, ce test le dit.
    for (const t of ['CDI', 'CDD', 'Stage', 'Interim', 'Apprentissage', 'Freelance']) {
      expect(TYPES_CONTRAT[t], `type ${t} absent`).toBeTruthy()
    }
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUND 190 — LA CONVERSION MENSUEL → HEBDO, EN UN SEUL ENDROIT
// ═══════════════════════════════════════════════════════════════════════════
// Cette fonction était recopiée à quatre endroits. Ces tests existent pour
// qu'elle reste unique et pour fixer ce qu'elle REFUSE : ce n'est pas une
// division, c'est la porte par laquelle une erreur d'unité deviendrait une
// erreur de droit.
// ═══════════════════════════════════════════════════════════════════════════

describe('heuresHebdomadairesDepuisMensuel — l’unité du contrat', () => {
  it('la semaine légale de 40 h fait 173,33 h par mois', () => {
    expect(heuresHebdomadairesDepuisMensuel(173.33)).toBe(40)
  })

  it('un mi-temps de 20 h fait 86,67 h par mois', () => {
    expect(heuresHebdomadairesDepuisMensuel(86.67)).toBe(20)
  })

  it('arrondit au centième, jamais au-delà', () => {
    const h = heuresHebdomadairesDepuisMensuel(100)
    expect(h).toBe(23.08)
    expect(String(h).split('.')[1].length).toBeLessThanOrEqual(2)
  })

  it('⚠️ zéro n’est PAS un temps plein : c’est une absence de durée', () => {
    //  0 h par mois = null. Rendre 0 ferait dire au produit « 0 h de contrat »
    //  et rendrait toute heure complémentaire — un contresens.
    expect(heuresHebdomadairesDepuisMensuel(0)).toBeNull()
  })

  it('null, undefined, NaN, chaîne vide et négatif valent null', () => {
    for (const v of [null, undefined, NaN, '', 'abc', -10]) {
      expect(heuresHebdomadairesDepuisMensuel(v)).toBeNull()
    }
  })

  it('accepte une chaîne numérique — la base rend parfois du texte', () => {
    expect(heuresHebdomadairesDepuisMensuel('173.33')).toBe(40)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUGE 4 — LE PONT ENTRE LA FICHE ET LA CCT
// ═══════════════════════════════════════════════════════════════════════════
// La fiche enregistre cinq classifications ; la CCT raisonne en trois
// catégories d'essai. Aucun code ne faisait le pont : tout contrôle d'essai
// lancé depuis un vrai salarié tombait sur « catégorie non renseignée » et ne
// vérifiait donc RIEN. Ces tests fixent la traduction et ses refus.
// ═══════════════════════════════════════════════════════════════════════════

describe('categorieEssaiDepuisClassification — le vocabulaire de la fiche', () => {
  it('employé et ouvrier suivent l’art. 21 : un mois, donc 30 jours', () => {
    expect(categorieEssaiDepuisClassification('employe')).toBe('execution')
    expect(categorieEssaiDepuisClassification('ouvrier')).toBe('execution')
  })

  it('cadre et agent de maîtrise : trois mois, donc 90 jours', () => {
    expect(categorieEssaiDepuisClassification('cadre')).toBe('maitrise')
    expect(categorieEssaiDepuisClassification('agent_maitrise')).toBe('maitrise')
  })

  it('accepte les libellés de la CCT tels quels — un import peut les porter', () => {
    expect(categorieEssaiDepuisClassification('execution')).toBe('execution')
    expect(categorieEssaiDepuisClassification('occasionnel')).toBe('occasionnel')
  })

  it('tolère la casse et les espaces', () => {
    expect(categorieEssaiDepuisClassification('  CADRE ')).toBe('maitrise')
  })

  it('⚠️ un stagiaire n’a pas d’essai au sens de la CCT : null, pas une catégorie inventée', () => {
    expect(categorieEssaiDepuisClassification('stagiaire')).toBeNull()
  })

  it('un échelon de convention (A1) ne devient pas une catégorie d’essai', () => {
    for (const v of ['A1', 'B2', 'C4', '', null, undefined, 'inconnu']) {
      expect(categorieEssaiDepuisClassification(v)).toBeNull()
    }
  })
})

describe('controlerContrat branche enfin l’essai sur la fiche', () => {
  it('120 jours pour un employé classé « employe » : dépassement nommé', () => {
    const r = controlerContrat({
      codePays: 'BJ',
      contrat: { contract_type: 'CDI', essai_jours: 120, classification: 'employe' },
    })
    expect(r.manques.length).toBeGreaterThan(0)
    const essai = r.manques.find((m) => m.champ === 'essai_jours')
    expect(essai).toBeTruthy()
    expect(essai.texte).toMatch(/jours de trop/)
  })

  it('un stagiaire classé « stagiaire » reste NON VÉRIFIÉ, pas conforme', () => {
    const r = controlerContrat({
      codePays: 'BJ',
      contrat: { contract_type: 'Stage', essai_jours: 90, classification: 'stagiaire' },
    })
    //  ⚠️ Le contrôle ne peut pas choisir une limite qui ne le concerne pas :
    //     il le dit (`conforme: null` → alerte « inconnu »).
    expect(r.manques.find((m) => m.champ === 'essai_jours')).toBeUndefined()
    expect(r.alertes.some((a) => a.niveau === 'inconnu')).toBe(true)
  })

  it('une `categorie` explicite reste prioritaire sur la classification', () => {
    const r = controlerContrat({
      codePays: 'BJ',
      contrat: {
        contract_type: 'CDI', essai_jours: 90,
        classification: 'employe', categorie: 'maitrise',
      },
    })
    //  90 jours sont légaux pour un cadre, pas pour un employé : c'est la
    //  catégorie explicite qui doit gagner, sinon l'appelant ne peut plus rien
    //  contrôler finement.
    expect(r.manques.find((m) => m.champ === 'essai_jours')).toBeUndefined()
  })
})
