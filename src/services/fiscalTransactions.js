import { db } from '../lib/db'

export function fiscalError(error) {
  if (error?.code === 'PGRST202' || error?.code === '42883') return new Error('Protection fiscale non installée en base. Faites valider et installer le SQL de sécurisation ; aucune modification n’a été effectuée.')
  if (error?.code === '40001') return new Error('Ces règles ont changé depuis leur ouverture. Rechargez la configuration avant de réessayer.')
  return new Error(error?.message || 'Opération fiscale refusée.')
}

// No client-side delete/insert fallback: a missing RPC must never empty a configuration.
export async function remplacerConfigurationFiscale(enterpriseId, { contributions, taxBrackets, rules, countryCode = null, currency = null, fiscalLabel = null }) {
  if (!enterpriseId) throw new Error('Entreprise obligatoire')
  const { data, error } = await db().rpc('paie_remplacer_configuration', {
    p_enterprise_id: enterpriseId, p_contributions: contributions,
    p_tranches: taxBrackets, p_rules: rules,
    p_country_code: countryCode, p_currency: currency, p_fiscal_label: fiscalLabel,
  })
  if (error) throw fiscalError(error)
  if (data !== true) throw new Error('Remplacement fiscal non confirmé.')
  return true
}

// ═══════════════════════════════════════════════════════════════════════════
// 🩹 LA COUTURE DU MODÈLE PAYS — quand l'entreprise change de pays
//
// DÉCISION DU FONDATEUR (24/10/2026), OPTION B
// ────────────────────────────────────────────────────────────────────────────
// « L'écran affiche les deux modèles et l'admin choisit. »
//
// POURQUOI CES DEUX FONCTIONS SONT ICI ET PAS DANS L'ÉCRAN
// ────────────────────────────────────────────────────────────────────────────
// La logique SQL vit en base (`encheck_couture_modele`,
// `encheck_remplacer_par_modele_pays`), parce qu'elle ne doit pas dépendre du
// navigateur — leçon du témoin `TEMOIN-CM` : créé par SQL, il n'avait reçu
// AUCUN modèle. Ces deux appels ne font que traduire.
//
// ⚠️ CE QU'ON A MESURÉ SANS CES FONCTIONS
//    Une entreprise camerounaise passée au Sénégal gardait `crtv` et `fne` —
//    la redevance audiovisuelle et le fonds camerounais. C'est pire que « pas
//    de modèle » : c'est un modèle faux et silencieux.
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Le modèle de l'entreprise correspond-il encore à celui de son pays ?
 *
 * @returns {{ paysActuel: string|null, cotisations: number, baremes: number,
 *             aConfiguration: boolean, correspondAuPays: boolean }}
 *
 * `correspondAuPays: false` signale que l'entreprise a déménagé (ou modifié
 * son modèle). L'écran s'en sert pour PROPOSER un choix — jamais pour décider.
 */
export async function coutureModele(entrepriseId) {
  if (!entrepriseId) throw new Error('Entreprise obligatoire')
  const { data, error } = await db().rpc('encheck_couture_modele', {
    p_entreprise: entrepriseId,
  })
  if (error) throw fiscalError(error)

  const ligne = Array.isArray(data) ? data[0] : data
  return {
    paysActuel: ligne?.pays_actuel ?? null,
    cotisations: Number(ligne?.cotisations ?? 0),
    baremes: Number(ligne?.baremes ?? 0),
    aConfiguration: Boolean(ligne?.a_configuration),
    correspondAuPays: Boolean(ligne?.correspond_au_pays),
  }
}

/**
 * Applique le modèle d'un pays. **Appelée uniquement après un choix explicite.**
 *
 * La base supprime le modèle hérité et CONSERVE les lignes marquées
 * `personnalisee`. Le message rendu par la base compte les deux.
 */
export async function remplacerParModelePays(entrepriseId, pays) {
  if (!entrepriseId) throw new Error('Entreprise obligatoire')
  if (!pays) throw new Error('Pays obligatoire')
  const { data, error } = await db().rpc('encheck_remplacer_par_modele_pays', {
    p_entreprise: entrepriseId,
    p_pays: pays,
  })
  if (error) throw fiscalError(error)
  return data
}
