/**
 * L'ORIGINE D'UNE RÈGLE — PAYS, COPIE OU PERSONNALISÉE
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * LE DÉFAUT MESURÉ LE 9/12/2026
 * ----------------------------
 * La base a déjà une colonne `origine` sur `enterprise_payroll_contributions`
 * et `enterprise_tax_brackets` :
 *
 *     origine varchar DEFAULT 'pays'
 *     CHECK (origine IN ('pays', 'personnalisee'))
 *
 * Et l'écran d'ajout manuel (`ConfigurationFiscale.jsx`, l. 548-566) ne renseigne
 * JAMAIS `origine`. La base applique donc son défaut : **'pays'**.
 *
 * Conséquence, pour une entreprise qui ajoute sa propre cotisation :
 *
 *     encheck_remplacer_par_modele_pays()
 *       → delete from enterprise_payroll_contributions where origine = 'pays'
 *       → la cotisation MAISON est supprimée, sans un mot
 *
 * Le seul moyen de la sauver est de mettre `origine = 'personnalisee'` à la
 * main en base. Autement dit : l'entreprise ne peut PAS exercer le droit que
 * la base lui donne. C'est exactement le défaut que l'utilisateur a décrit :
 * « l'entreprise doit pouvoir créer ses propres règles ».
 *
 * CE QUE CES TESTS EXIGENT
 * ------------------------
 *   1. ce que l'on ajoute à la main est une PERSONNALISATION, pas un pays ;
 *   2. ce qui est MODIFIÉ depuis le pays devient une SURCHARGE qui garde
 *      mémoire de sa valeur d'origine ;
 *   3. ce qui n'a pas changé est reconnu comme non modifié — donc effaçable
 *      sans perte au changement de pays ;
 *   4. le verrou : une règle marquée non modifiable refuse l'écriture ;
 *   5. ce qui n'a pas d'origine connue est traité avec prudence, jamais
 *      supprimé en silence.
 */

import { describe, it, expect } from 'vitest'
import {
  origineDEcriture,
  surchargeDepuisLePays,
  aChangeParRapportAuPays,
  refusVerrou,
  ORIGINES,
} from '../origineRegle'

//  Une cotisation du pays, telle que la base la stocke.
const CNSS_PAYS = {
  contribution_code: 'CNSS',
  contribution_name: 'Caisse nationale de sécurité sociale',
  paid_by: 'both',
  rate_employee: 3.6,
  rate_employer: 15.4,
  calculation_method: 'percentage',
  calculation_base: 'gross_salary',
  origine: 'pays',
}

describe('1. Ajouter à la main = personnaliser, jamais « pays »', () => {
  it('une cotisation ajoutée sans origine explicite est une PERSONNALISATION', () => {
    const ecrite = origineDEcriture({ contribution_code: 'MUTUELLE_MAISON', rate_employee: 1 })
    expect(ecrite.origine).toBe(ORIGINES.PERSONNALISEE)
  })

  it('on ne peut pas prétendre qu’une ligne inventée vient du pays', () => {
    //  ⚠️ Un client qui enverrait origine='pays' sur une ligne qu'il crée
    //     ferait supprimer sa propre règle au prochain changement de pays.
    const ecrite = origineDEcriture({ contribution_code: 'X', origine: 'pays' }, { creeParEntreprise: true })
    expect(ecrite.origine).toBe(ORIGINES.PERSONNALISEE)
  })

  it('modifier une cotisation du pays la transforme en SURCHARGE, pas en pays', () => {
    const ecrite = origineDEcriture(
      { ...CNSS_PAYS, rate_employee: 5 },
      { valeurPays: CNSS_PAYS, creeParEntreprise: false },
    )
    expect(ecrite.origine).toBe(ORIGINES.SURCHARGE)
    //  ⚠️ On garde la valeur du pays : sans elle, impossible de dire à
    //     l'écran « vous appliquez 5 % là où la loi dit 3,6 % ».
    expect(ecrite.valeur_pays).toMatchObject({ rate_employee: 3.6, rate_employer: 15.4 })
  })

  it('une ligne du pays enregistrée à l’identique RESTE une ligne du pays', () => {
    //  C'est ce qui distingue « j'ai regardé et validé » de « j'ai décidé
    //  autre chose ». Sans cette distinction, tout devient une surcharge et
    //  plus rien ne peut être remplacé au changement de pays.
    const ecrite = origineDEcriture({ ...CNSS_PAYS }, { valeurPays: CNSS_PAYS, creeParEntreprise: false })
    expect(ecrite.origine).toBe(ORIGINES.PAYS)
    expect(ecrite.valeur_pays).toBeNull()
  })
})

describe('2. Ce qui a changé par rapport au pays', () => {
  it('un taux différent est un changement', () => {
    expect(aChangeParRapportAuPays({ ...CNSS_PAYS, rate_employee: 5 }, CNSS_PAYS)).toBe(true)
  })

  it('un libellé différent seul est aussi un changement — et il se voit', () => {
    expect(aChangeParRapportAuPays({ ...CNSS_PAYS, contribution_name: 'CNSS (maison)' }, CNSS_PAYS)).toBe(true)
  })

  it('même valeurs = pas de changement', () => {
    expect(aChangeParRapportAuPays({ ...CNSS_PAYS }, CNSS_PAYS)).toBe(false)
  })

  it('les nombres venus du JSON (chaînes) ne créent pas un faux changement', () => {
    //  ⚠️ PostgREST peut rendre « 3.60 » là où l'on a écrit 3.6. Comparer
    //     naïvement ferait croire à une personnalisation à chaque aller-retour.
    expect(aChangeParRapportAuPays({ ...CNSS_PAYS, rate_employee: '3.60' }, CNSS_PAYS)).toBe(false)
  })

  it('une ligne sans valeur pays de référence est un changement (on ne sait pas)', () => {
    expect(aChangeParRapportAuPays({ rate_employee: 5 }, null)).toBe(true)
  })
})

describe('3. La surcharge garde la trace de ce qu’elle remplace', () => {
  it('la surcharge expose les DEUX valeurs pour l’écran', () => {
    const s = surchargeDepuisLePays({ ...CNSS_PAYS, rate_employee: 5 }, CNSS_PAYS)
    expect(s.applique.rate_employee).toBe(5)
    expect(s.pays.rate_employee).toBe(3.6)
  })

  it('sans valeur pays, la surcharge le dit au lieu d’inventer', () => {
    const s = surchargeDepuisLePays({ rate_employee: 5 }, null)
    expect(s.pays).toBeNull()
    expect(s.inconnu).toBe(true)
  })
})

describe('4. Le verrou : certaines règles ne se modifient pas', () => {
  it('un barème d’impôt non modifiable refuse l’écriture', () => {
    const r = refusVerrou({ regle: 'bareme_its', modifiable: false }, 'entreprise')
    expect(r).not.toBeNull()
    expect(r.message).toMatch(/loi/i)
  })

  it('le verrou tombe AVANT l’écriture, avec le nom de la règle', () => {
    const r = refusVerrou({ regle: 'taux_cnss', modifiable: false }, 'entreprise')
    expect(r.message).toContain('taux_cnss')
  })

  it('une règle modifiable passe', () => {
    expect(refusVerrou({ regle: 'abattement', modifiable: true }, 'entreprise')).toBeNull()
  })

  it('un verrou absent ne bloque pas : l’absence n’est pas une interdiction', () => {
    //  ⚠️ Le contraire — présumer verrouillé par défaut — empêcherait toute
    //     personnalisation sur les 22 pays qui n'ont pas encore de drapeau.
    expect(refusVerrou({ regle: 'abattement' }, 'entreprise')).toBeNull()
  })

  it('une règle de pays qui n’existe pas dans le catalogue est modifiable', () => {
    expect(refusVerrou(null, 'entreprise')).toBeNull()
  })
})
