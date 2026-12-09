/**
 * « CES CHOIX S'APPLIQUENT AUX BULLETINS SUIVANTS » — rendre la promesse vraie
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * LE DÉFAUT, MESURÉ LE 09/12/2026
 * -------------------------------
 * L'écran du simulateur affichait : « Choix enregistrés. Ils s'appliquent aux
 * bulletins SUIVANTS. » C'était faux.
 *
 *   · `appliquerChoix` écrivait dans `payroll_rule_choices` ;
 *   · **aucun service de paie ne lit cette table** ;
 *   · la paie réelle ne lit qu'une chose pour la base imposable :
 *     `payroll_settings.custom_tax_rules.charges_deductibles`
 *     (`TaxationService`, l. 157).
 *
 * Un choix enregistré ne changeait donc aucun bulletin à venir. L'écran
 * promettait un effet qu'il n'avait pas — et c'est plus grave qu'un bug
 * d'affichage : c'est une décision fiscale que l'entreprise croit avoir prise.
 *
 * CE QUE CE MODULE FAIT
 * ---------------------
 * Il écrit le choix de base ITS **là où la paie le lit**, en passant par
 * l'écrivain unique `PayrollService.saveCustomTaxRules` (compare-and-set,
 * `paie_enregistrer_regles`). Il ne crée pas un second chemin d'écriture.
 *
 * ⚠️ IL N'ÉCRIT QUE CE QUI A UN EFFET
 *    - « brut » (la recommandation) = `charges_deductibles: []` : si c'est
 *      déjà le cas, on n'écrit RIEN et on le dit.
 *    - une base « brut − CNSS » sans aucune cotisation CNSS dans
 *      l'entreprise : on n'écrit RIEN non plus, et on le dit. Écrire un
 *      tableau vide ferait croire au choix.
 *
 * ⚠️ ET LA PHRASE SUIT LES FAITS. `message` ne promet « bulletins suivants »
 *    que si une écriture a réellement eu lieu. Une promesse conditionnée à
 *    ce qu'on a fait, pas à ce qu'on espérait.
 *
 * ⚠️⚠️ LE PIÈGE QUE CE MODULE AURAIT PU CRÉER LUI-MÊME.
 *    Avant, les variantes « usage » (non recommandées) ne changeaient rien,
 *    puisque rien ne s'appliquait. Maintenant qu'elles s'appliquent vraiment,
 *    choisir « brut − CNSS » ferait entrer dans la PAIE RÉELLE une règle que
 *    le simulateur lui-même présente comme NON SOURCÉE — sans un mot.
 *    Ce module refuse de le faire en silence : il le dit, et il chiffre.
 */

import PayrollService from './payrollService'
import { chargesPourBaseIts } from '../lib/chargesDeductibles'
import { VARIANTES_BENIN } from '../lib/simulateurPaie'

/** Compare deux listes de codes sans tenir compte de l'ordre. */
function memeCharges(a, b) {
  const x = [...new Set(a || [])].sort()
  const y = [...new Set(b || [])].sort()
  return x.length === y.length && x.every((v, i) => v === y[i])
}

/**
 * Enregistre le choix de base ITS dans les règles fiscales de l'entreprise.
 *
 * @param {object} opts
 * @param {string} opts.entrepriseId
 * @param {object} opts.choix          le résultat du simulateur ({ its_base: { valeur } })
 * @param {object} opts.reglesActuelles les règles telles qu'elles sont en base
 * @param {Array}  opts.contributions  les cotisations RÉELLES de l'entreprise
 * @returns {Promise<{ecrit:boolean, message:string, avertissement?:string, charges?:Array<string>}>}
 */
export async function conserverChoixPaiement({
  entrepriseId,
  choix = {},
  reglesActuelles = {},
  contributions = [],
}) {
  const base = choix?.its_base?.valeur
  const depart = Array.isArray(reglesActuelles?.charges_deductibles)
    ? reglesActuelles.charges_deductibles
    : []

  //  Pas de choix de base : il n'y a rien à conserver. Ce module ne traite
  //  QUE la base ITS ; les tranches et le VPS restent des choix de
  //  simulation tant qu'ils n'ont pas d'écrivain côté paie.
  if (!base) {
    return {
      ecrit: false,
      message: 'Aucun choix de base imposable à enregistrer. Les bulletins ne changent pas.',
    }
  }

  const codes = (contributions || [])
    .map(c => c.contribution_code || c.code)
    .filter(Boolean)
  const charges = chargesPourBaseIts(base, codes)

  //  ⚠️ « brut − CNSS » sans CNSS dans l'entreprise : le choix est vide.
  //     Écrire `[]` ferait croire qu'il s'applique ; ne rien écrire et le
  //     dire est la seule sortie honnête.
  if (base !== 'brut' && charges.length === 0) {
    return {
      ecrit: false,
      avertissement:
        `Aucune cotisation de sécurité sociale salariale n'a été trouvée dans ${entrepriseId ? 'cette entreprise' : 'l’entreprise'} `
        + `(codes examinés : ${codes.join(', ') || 'aucun'}). La base « ${base} » n’aurait donc aucun effet : `
        + 'rien n’a été enregistré. Ajoutez d’abord la cotisation dans « Cotisations sociales ».',
      message: 'Rien n’a été enregistré : le choix n’aurait eu aucun effet sur la paie.',
    }
  }

  if (memeCharges(charges, depart)) {
    return {
      ecrit: false,
      charges,
      message: 'Ces charges sont déjà appliquées : aucun changement pour les bulletins suivants.',
    }
  }

  //  ⚠️ On préserve TOUT le reste : on ne réécrit que `charges_deductibles`.
  //     Un enregistrement complet écraserait les abattements, la situation de
  //     famille et les règles personnalisées — mesuré comme un risque réel.
  const rules = { ...(reglesActuelles || {}), charges_deductibles: charges }

  await PayrollService.saveCustomTaxRules(entrepriseId, rules, reglesActuelles)

  /*  ⚠️ SI LA VARIANTE N'EST PAS SOURCÉE, ON LE MET DANS LE MESSAGE, AVEC
      LE MONTANT. Un « usage » qui devient la loi de la paie sans que
      personne ne le lise, c'est exactement ce que ce chantier combat.
      On lit l'état dans VARIANTES_BENIN, pas dans ce que le client envoie :
      un état déclaré par l'appelant ne prouve rien. */
  const variante = (VARIANTES_BENIN.its_base || []).find(v => v.valeur === base)
  const sourcee = variante?.etat === 'sourcee'
  const ecart = Number(choix?.its_base?.ecart?.ecartIts) || 0

  const avertissement = sourcee ? null
    : `⚠️ Cette base n'est pas sourcée (${variante?.source || 'aucun texte cité'}) : `
      + 'elle applique donc un usage au calcul réel de la paie, pas une règle établie.'
      + (ecart !== 0
        ? ` Sur le brut de référence, cela change l’impôt de ${ecart > 0 ? '+' : ''}${ecart} F par bulletin.`
        : ' Sur le brut de référence, cela ne change rien.')

  return {
    ecrit: true,
    charges,
    avertissement,
    message:
      'Base imposable enregistrée : elle s’applique aux bulletins SUIVANTS.',
  }
}

export default { conserverChoixPaiement }
