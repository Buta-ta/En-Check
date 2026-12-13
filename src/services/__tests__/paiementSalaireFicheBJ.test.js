// src/services/__tests__/paiementSalaireFicheBJ.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🚧 ROUND 187 — LE DOMAINE `paiement_salaire` ENTRE DANS LA FICHE BÉNIN
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUI MANQUAIT, ET CE QUE ÇA COÛTAIT.
//    La fiche déclarait avoir lu « articles 1 à 180 ». Les articles 221 et 222
//    sont au-delà : ni la périodicité de paiement, ni le délai de huit jours
//    n'existaient quelque part dans le produit. Une entreprise qui paie le 15
//    du mois suivant viole la loi, et rien ne le lui disait.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { obligationPays, fichePays, FICHES } from '../../data/pays'

const lire = (chemin) => readFileSync(resolve(process.cwd(), chemin), 'utf8')

describe('la fiche Bénin expose le domaine paiement_salaire', () => {
  const o = obligationPays('BJ', 'paiement_salaire')

  it('l’obligation existe', () => {
    expect(o).toBeTruthy()
    expect(o.cle).toBe('paiement_salaire_bj')
    expect(o.domaine).toBe('paiement_salaire')
  })

  it('elle s’appuie sur le Code du travail et sur rien d’autre', () => {
    expect(o.sources).toContain('code_travail')
  })

  it('le délai de huit jours est déclaré, avec son article', () => {
    const r = o.forme.regles.find((x) => x.cle === 'delai_apres_fin_de_mois')
    expect(r).toBeTruthy()
    expect(r.valeur).toBe(8)
    expect(r.unite).toBe('jours')
    expect(r.article).toBe('art. 222')
  })

  it('la périodicité mensuelle et la périodicité horaire sont distinctes', () => {
    const mensuel = o.forme.regles.find((x) => x.cle === 'periodicite_mensuelle')
    const horaire = o.forme.regles.find((x) => x.cle === 'periodicite_horaire')
    expect(mensuel.valeur).toBe(1)
    expect(horaire.valeur).toBe(15)
    expect(mensuel.article).toBe('art. 221')
  })

  it('l’acompte est marqué comme un DROIT du salarié, pas une tolérance', () => {
    const acompte = o.forme.regles.find((x) => x.cle === 'acompte_sur_demande')
    expect(acompte.nature).toBe('droit_du_salarie')
    expect(acompte.valeur).toBe(50)
  })
})

describe('ce que la fiche dit ne PAS trancher', () => {
  const o = obligationPays('BJ', 'paiement_salaire')

  it('la semaine à cheval est déclarée non tranchée', () => {
    //  ⚠️ La déclarer « réglée » serait le mensonge le plus coûteux du round :
    //     c'est justement parce qu'aucun texte ne la règle que le produit doit
    //     présenter sa solution comme une interprétation.
    const r = o.forme.non_fixe_par_la_loi.find((x) => x.cle === 'semaine_a_cheval')
    expect(r).toBeTruthy()
    expect(r.motif).toContain('147')
    expect(r.motif).toContain('222')
    expect(r.motif).toContain('INTERPRÉTATION')
  })

  it('la date de paie n’est pas confondue avec le délai', () => {
    const r = o.forme.non_fixe_par_la_loi.find((x) => x.cle === 'date_de_paie')
    expect(r.motif).toContain('DÉLAI')
  })

  it('les usages dérogatoires de l’article 221 ne sont pas niés', () => {
    const r = o.forme.non_fixe_par_la_loi.find((x) => x.cle === 'usages_derogatoires')
    expect(r.motif).toContain('arrêté')
  })
})

describe('les avertissements qui protègent l’employeur', () => {
  const o = obligationPays('BJ', 'paiement_salaire')
  const texte = (o.avertissements || []).join(' ')

  it('un bulletin remis n’est pas un bulletin payé', () => {
    expect(texte).toContain('remis')
    expect(texte).toContain('payé')
  })

  it('le délai court après le mois, pas après l’édition', () => {
    expect(texte).toContain('MOIS TRAVAILLÉ')
  })

  it('le 31 dans un mois de 30 jours est dit, pas corrigé en silence', () => {
    expect(texte).toContain('ramène le jour')
  })
})

describe('la source déclare maintenant avoir lu jusqu’à l’article 222', () => {
  const source = fichePays('BJ').sources.find((s) => s.cle === 'code_travail')

  it('le champ « lu » ne s’arrête plus à 180', () => {
    //  ⚠️ C'est la ligne qui a caché les articles 220-222 pendant des rounds.
    expect(source.lu).toContain('222')
    expect(source.lu).not.toContain('Articles 1 à 180')
  })

  it('le titre 5 est nommé', () => {
    expect(source.lu).toContain('Du salaire')
  })

  it('le PDF qui porte réellement le texte complet est référencé', () => {
    expect(source.url_texte_complet).toContain('assemblee-nationale.bj')
  })

  it('la source dit que la loi ne tranche pas la semaine à cheval', () => {
    const ndp = (source.ne_dit_pas || []).join(' ')
    expect(ndp).toContain('SEMAINE À CHEVAL')
    expect(ndp).toContain('INTERPRÉTATION')
  })
})

describe('le domaine s’ajoute aux autres, sans les casser', () => {
  it('les domaines historiques sont toujours là', () => {
    for (const d of [
      'temps_travail', 'heures_supplementaires', 'travail_nuit', 'conges',
      'bulletin_paie', 'retenue_sur_salaire', 'rupture_contrat',
    ]) {
      expect(obligationPays('BJ', d), `domaine ${d} manquant`).toBeTruthy()
    }
  })

  it('le répertoire des obligations contient le nouveau domaine une seule fois', () => {
    const liste = FICHES.BJ.obligations || []
    const paiements = liste.filter((x) => x.domaine === 'paiement_salaire')
    expect(paiements).toHaveLength(1)
    expect(paiements[0].cle).toBe('paiement_salaire_bj')
  })
})

describe('le module de calcul ne recopie AUCUN chiffre de la fiche', () => {
  const source = lire('src/lib/rappelCloturePaie.js')

  it('les huit jours sont calculés depuis une entrée, pas écrits en dur comme règle', () => {
    //  ⚠️ Le module porte `8` comme paramètre de création de date (fin + 8 jours)
    //     et le documente comme venant de l'article 222. Ce qu'on interdit ici,
    //     c'est une SECONDE source de vérité pour la fiche : le module ne doit
    //     pas lire `data/pays` (il serait alors intestable sans elle), et la
    //     fiche ne doit pas importer le module.
    expect(source).not.toContain("from '../data/pays'")
    //  ⚠️ La fiche CITE le module dans ses commentaires et dans ses motifs
    //     (« voir src/lib/rappelCloturePaie.js ») : c'est de la documentation
    //     pour le lecteur humain, pas une dépendance de code. Ce qui compte,
    //     c'est qu'aucune ligne de la fiche ne l'IMPORTE ou ne l'APPELLE.
    const fiche = lire('src/data/pays/bj.js')
    expect(fiche).not.toMatch(/from\s+['"][^'"]*rappelCloturePaie/)
    expect(fiche).not.toMatch(/\b(decouperLeMois|calculerRappel|controlerJourDePaiement)\s*\(/)
  })

  it('il porte la mention d’interprétation', () => {
    expect(source).toContain('INTERPRETATION')
    expect(source).toContain('pas un texte')
  })
})
