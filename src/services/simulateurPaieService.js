/**
 * SIMULATEUR DE PAIE — accès aux données
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Lit et écrit les trois choses que le simulateur ajoute à la configuration :
 *   1. le taux de risques professionnels (jamais de défaut) ;
 *   2. les choix de règles (tracés avec source, écart et auteur) ;
 *   3. la prime AMO par salarié.
 *
 * ⚠️ AUCUNE de ces fonctions n'écrit dans la paie réelle. La seule écriture
 *    qui touche à la paie est `appliquerChoix`, et elle ne change que la
 *    configuration pour les bulletins SUIVANTS.
 */

import { supabase } from '../lib/supabase'
import { choixParDefaut, varianteRecommandee, VARIANTES_BENIN } from '../lib/simulateurPaie'

/** Le taux de risques professionnels, ou null s'il n'est pas renseigné. */
export async function lireTauxRisques(enterpriseId) {
  const { data, error } = await supabase
    .from('payroll_settings')
    .select('taux_risques_professionnels, taux_risques_piece, taux_risques_le')
    .eq('enterprise_id', enterpriseId)
    .maybeSingle()

  if (error) throw new Error(`Taux de risques illisible : ${error.message}`)
  if (!data) return { taux: null, piece: null, date: null, renseigne: false }

  const taux = data.taux_risques_professionnels === null
    || data.taux_risques_professionnels === undefined
    ? null
    : Number(data.taux_risques_professionnels)

  return {
    taux,
    piece: data.taux_risques_piece || null,
    date: data.taux_risques_le || null,
    renseigne: taux !== null,
  }
}

/**
 * Enregistre le taux de risques.
 *
 * ⚠️ Refuse 0 et tout ce qui sort de 1-4 : une entreprise paie toujours au
 *    moins 1 % de risques professionnels. Accepter 0 reviendrait à laisser
 *    une entreprise se déclarer sans risque — ce qu'aucun texte ne permet.
 */
export async function enregistrerTauxRisques(enterpriseId, taux, { piece = null, date = null } = {}) {
  const t = Number(taux)
  if (!Number.isFinite(t) || t < 1 || t > 4) {
    throw new Error(
      'Le taux de risques professionnels doit être compris entre 1 % et 4 %. '
      + 'Il figure sur votre notification d’affiliation CNSS.',
    )
  }

  // ⚠️ ON N'ÉCRIT QUE LES TROIS COLONNES DU TAUX DE RISQUES.
  //    Raison mesurée le 24/10/2026 : un déclencheur de la base,
  //    `trg_sync_payroll_settings_currency`, s'exécute sur tout INSERT ou tout
  //    UPDATE de `payroll_settings` et REFUSE l'écriture quand la devise des
  //    réglages diffère de celle de l'entreprise. Un `upsert` complet, qui
  //    réécrit la ligne entière, déclenchait ce contrôle et échouait avec :
  //      « Devise des réglages de paie (XAF) différente de celle de
  //        l'entreprise (XOF) »
  //    L'utilisateur voyait ce message technique en enregistrant un taux de
  //    risques, qui n'a aucun rapport avec une devise.
  //
  //    Ce service ne doit donc NI toucher à `currency`, NI réécrire la ligne
  //    entière : une mise à jour ciblée, et une insertion seulement si la
  //    ligne n'existe pas (auquel cas la devise vient de l'entreprise).
  const { data: existante, error: errLecture } = await supabase
    .from('payroll_settings')
    .select('enterprise_id')
    .eq('enterprise_id', enterpriseId)
    .maybeSingle()

  if (errLecture) {
    throw new Error(`Réglages de paie illisibles : ${errLecture.message}`)
  }

  const valeurs = {
    taux_risques_professionnels: t,
    taux_risques_piece: piece,
    taux_risques_le: date || new Date().toISOString().slice(0, 10),
  }

  const { error } = existante
    ? await supabase.from('payroll_settings').update(valeurs).eq('enterprise_id', enterpriseId)
    : await supabase.from('payroll_settings').insert({ enterprise_id: enterpriseId, ...valeurs })

  if (error) {
    // ── On traduit l'erreur technique en une phrase qui dit quoi faire.
    //    Un message de devise devant un champ « taux de risques » n'aide
    //    personne : il ne nomme ni la cause, ni le remède.
    const message = String(error.message || '')
    if (/devise/i.test(message) && /payroll_settings|r[ée]glages/i.test(message)) {
      throw new Error(
        'Les réglages de paie de cette entreprise sont enregistrés dans une autre '
        + 'devise que celle de l’entreprise, ce qui bloque toute modification. '
        + 'Corrigez d’abord la devise dans les réglages de paie : elle doit être '
        + 'identique à celle de l’entreprise. Message d’origine : ' + message,
      )
    }
    throw new Error(`Taux de risques non enregistré : ${message}`)
  }
  return { taux: t }
}

/** Les choix actifs d'une entreprise, complétés par les recommandations. */
export async function lireChoix(enterpriseId) {
  const { data, error } = await supabase
    .from('payroll_rule_choices')
    .select('*')
    .eq('enterprise_id', enterpriseId)
    .eq('actif', true)

  if (error) throw new Error(`Choix illisibles : ${error.message}`)

  const choix = choixParDefaut()
  for (const ligne of data || []) {
    if (choix[ligne.rule_key]) {
      choix[ligne.rule_key] = {
        valeur: ligne.valeur,
        etat: ligne.etat,
        source: ligne.source_texte || choix[ligne.rule_key].source,
        choisi: true,
        choisi_le: ligne.choisi_le,
        choisi_par: ligne.choisi_par,
        ecart_impot: ligne.ecart_impot,
        ecart_net: ligne.ecart_net,
        ecart_cout: ligne.ecart_cout,
        salaire_reference: ligne.salaire_reference,
      }
    }
  }
  return choix
}

/**
 * Enregistre un choix.
 *
 * ⚠️ On DÉSACTIVE l'ancien avant d'insérer le nouveau : l'index unique ne
 *    tolère qu'un choix actif par règle. On ne supprime jamais — un choix
 *    passé reste la preuve de ce qui a été décidé.
 */
export async function enregistrerChoix(enterpriseId, ruleKey, valeur, ecart = {}, adminId = null) {
  if (!VARIANTES_BENIN[ruleKey]) {
    throw new Error(`Règle inconnue : ${ruleKey}`)
  }
  const variante = VARIANTES_BENIN[ruleKey].find(v => v.valeur === String(valeur))
  if (!variante) {
    throw new Error(`Valeur « ${valeur} » inconnue pour la règle ${ruleKey}`)
  }

  const { data: anciens, error: errLecture } = await supabase
    .from('payroll_rule_choices')
    .select('id')
    .eq('enterprise_id', enterpriseId)
    .eq('rule_key', ruleKey)
    .eq('actif', true)

  if (errLecture) throw new Error(`Choix illisible : ${errLecture.message}`)

  if (anciens?.length) {
    const { error: errOff } = await supabase
      .from('payroll_rule_choices')
      .update({ actif: false })
      .in('id', anciens.map(a => a.id))
    if (errOff) throw new Error(`Ancien choix non désactivé : ${errOff.message}`)
  }

  const { error } = await supabase
    .from('payroll_rule_choices')
    .insert({
      enterprise_id: enterpriseId,
      rule_key: ruleKey,
      valeur: String(valeur),
      etat: variante.etat,
      source_texte: variante.source,
      ecart_impot: ecart.ecartIts ?? null,
      ecart_net: ecart.ecartNet ?? null,
      ecart_cout: ecart.ecartCout ?? null,
      salaire_reference: ecart.brutReference ?? null,
      mois_reference: ecart.moisReference ?? null,
      choisi_par: adminId,
    })

  if (error) throw new Error(`Choix non enregistré : ${error.message}`)
  return { rule_key: ruleKey, valeur: String(valeur), etat: variante.etat }
}

/** La prime AMO d'un salarié, ou null. */
export async function lireAmo(employeeId) {
  const { data, error } = await supabase
    .from('employee_amo')
    .select('*')
    .eq('employee_id', employeeId)
    .maybeSingle()

  if (error) throw new Error(`AMO illisible : ${error.message}`)
  if (!data) return null

  return {
    organisme: data.organisme,
    prime_annuelle: data.prime_annuelle === null ? null : Number(data.prime_annuelle),
    part_employeur_pct: Number(data.part_employeur_pct ?? 80),
    nb_ayants_droit: Number(data.nb_ayants_droit ?? 0),
    police_reference: data.police_reference,
    date_effet: data.date_effet,
  }
}

/**
 * Enregistre la couverture AMO d'un salarié.
 *
 * ⚠️ `prime_annuelle` peut rester NULL : c'est le prix du contrat réel, et
 *    on ne l'invente pas. Le simulateur dira « prime inconnue » au lieu
 *    d'appliquer le tarif de référence comme s'il était dû.
 * ⚠️ `part_employeur_pct` ne peut pas descendre sous 80 % : c'est le
 *    plancher de l'article 10.
 */
export async function enregistrerAmo(employeeId, amo) {
  const pct = Number(amo.part_employeur_pct ?? 80)
  if (!Number.isFinite(pct) || pct < 80 || pct > 100) {
    throw new Error(
      'La part employeur de la prime AMO ne peut pas être inférieure à 80 % '
      + '(décret 2025-672, art. 10).',
    )
  }
  const prime = amo.prime_annuelle === null || amo.prime_annuelle === undefined || amo.prime_annuelle === ''
    ? null
    : Number(amo.prime_annuelle)
  if (prime !== null && (!Number.isFinite(prime) || prime < 0)) {
    throw new Error('La prime AMO doit être un montant positif ou vide.')
  }

  const { error } = await supabase
    .from('employee_amo')
    .upsert({
      employee_id: employeeId,
      organisme: amo.organisme || null,
      prime_annuelle: prime,
      part_employeur_pct: pct,
      nb_ayants_droit: Number(amo.nb_ayants_droit ?? 0),
      police_reference: amo.police_reference || null,
      date_effet: amo.date_effet || null,
    }, { onConflict: 'employee_id' })

  if (error) throw new Error(`AMO non enregistrée : ${error.message}`)
  return { employee_id: employeeId, prime_annuelle: prime, part_employeur_pct: pct }
}

/**
 * Combien de salariés n'ont PAS de couverture AMO ?
 *
 * Sert à chiffrer l'exposition : 200 000 F par salarié non affilié.
 */
export async function compterSalariesSansAmo(enterpriseId) {
  const { data: employes, error: errEmp } = await supabase
    .from('employees')
    .select('id')
    .eq('enterprise_id', enterpriseId)
    .eq('is_active', true)

  if (errEmp) throw new Error(`Salariés illisibles : ${errEmp.message}`)

  const { data: couverts, error: errAmo } = await supabase
    .from('employee_amo')
    .select('employee_id')

  if (errAmo) throw new Error(`AMO illisible : ${errAmo.message}`)

  const couvertsSet = new Set((couverts || []).map(c => c.employee_id))
  const total = (employes || []).length
  const sans = (employes || []).filter(e => !couvertsSet.has(e.id)).length

  return {
    total,
    couverts: total - sans,
    sans,
    amende_exposition: sans * 200000,
  }
}

/**
 * Applique les choix à la configuration réelle de l'entreprise.
 *
 * ⚠️ C'est la SEULE fonction de ce fichier qui touche à la paie. Elle doit
 *    être appelée sur un geste explicite de l'utilisateur, jamais par le
 *    seul affichage du simulateur.
 * ⚠️ Elle n'écrit AUCUN bulletin. Le passé ne se recalcule pas.
 */
export async function appliquerChoix(enterpriseId, choix, adminId = null) {
  const resultat = { enregistres: [], erreurs: [] }

  for (const cle of Object.keys(VARIANTES_BENIN)) {
    const c = choix?.[cle]
    if (!c) continue
    const recommandee = varianteRecommandee(cle)
    if (String(c.valeur) === String(recommandee) && !c.choisi) continue

    try {
      const r = await enregistrerChoix(enterpriseId, cle, c.valeur, c.ecart || {}, adminId)
      resultat.enregistres.push(r)
    } catch (e) {
      resultat.erreurs.push({ rule_key: cle, message: e.message })
    }
  }

  return resultat
}
