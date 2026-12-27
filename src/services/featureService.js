// ═══════════════════════════════════════════════════════════
// 🔐 SERVICE DE GESTION DES FEATURES PAYANTES
// ═══════════════════════════════════════════════════════════

import { db } from '../lib/db'
import {
  messageNonConformite,
  planchersDuPays,
  reglagesEffectifsPourPays,
  verifierConformiteMajorations,
} from '../lib/conformiteMajorations'
//  ⚖️ ROUND 185 — LE PLAFOND JOURNALIER VIENT DU PAYS (art. 146, 12 h au Bénin)
//  ⚠️ Il était absent du calcul : une journée de 16 h 53 était facturée en
//     « heures supplémentaires » sans jamais dire qu'elle dépassait un plafond
//     légal. Voir `services/plafondJournalierPays.js`.
import {
  resoudrePlafondJournalier,
  controlerPlafondJournee,
} from './plafondJournalierPays'

export const FEATURES = {
  MODIFICATION_POINTAGES: 'modification_pointages',
  MULTI_ENTREPRISES: 'multi_entreprises',
  NOTIFICATIONS_PUSH: 'notifications_push',
  GESTION_CONGES: 'gestion_conges',
  HEURES_SUPPLEMENTAIRES: 'heures_supplementaires',
  PHOTO_POINTAGE: 'photo_pointage',
  SUPPORT_IA: 'support_ia',
  ESPACE_EMPLOYE: 'espace_employe',

  // 🌍 NOUVELLES FEATURES GÉOFENCING & RECO FACIALE
  GEOFENCING: 'geofencing',
  RECONNAISSANCE_FACIALE: 'reconnaissance_faciale',
  CARTE_TEMPS_REEL: 'carte_temps_reel',

  // 💰 NOUVELLE FEATURE FICHES DE PAIE
  FICHES_PAIE: 'fiches_paie',
  // 📋 NOUVELLES FEATURES TÂCHES & ÉQUIPES
  GESTION_TACHES: 'gestion_taches',
  GESTION_EQUIPES: 'gestion_equipes',
  PREDICTIONS: 'predictions',
}

// ─── Les dates d'effet d'une grille horaire ──────────────────────────────────
//  Une grille porte la période pendant laquelle elle fait autorité. Ces trois
//  fonctions sont la seule définition de cette règle dans toute l'application :
//  une version sans date de début vaut depuis toujours, sans date de fin vaut
//  sans fin, et entre deux versions c'est la plus récemment déclarée qui gagne.
const DATE_SANS_DEBUT = '1900-01-01'

function jourISO(valeur) {
  if (valeur instanceof Date) {
    const a = valeur.getFullYear()
    const m = String(valeur.getMonth() + 1).padStart(2, '0')
    const j = String(valeur.getDate()).padStart(2, '0')
    return `${a}-${m}-${j}`
  }
  return String(valeur || '').slice(0, 10)
}

function grilleValableLe(grille, jour) {
  if (!grille) return false
  if (!jour) return true
  const debut = grille.valide_du ? String(grille.valide_du).slice(0, 10) : DATE_SANS_DEBUT
  const fin = grille.valide_au ? String(grille.valide_au).slice(0, 10) : null
  if (jour < debut) return false
  if (fin && jour > fin) return false
  return true
}

function cleVersion(grille) {
  const debut = grille && grille.valide_du ? String(grille.valide_du).slice(0, 10) : DATE_SANS_DEBUT
  //  À date d'effet égale, la dernière créée l'emporte : c'est celle que
  //  quelqu'un vient de déclarer.
  const creation = grille && grille.created_at ? String(grille.created_at) : ''
  return `${debut}|${creation}`
}

export const PLANS_CONFIG = {
  gratuit: {
    features: [],
    max_entreprises: 1,
    max_employes: 10,
  },
  pro: {
    features: [
      FEATURES.MODIFICATION_POINTAGES,
      FEATURES.MULTI_ENTREPRISES,
      FEATURES.HEURES_SUPPLEMENTAIRES,
    ],
    max_entreprises: 3,
    max_employes: 50,
  },
  entreprise: {
    features: [
      FEATURES.MODIFICATION_POINTAGES,
      FEATURES.MULTI_ENTREPRISES,
      FEATURES.NOTIFICATIONS_PUSH,
      FEATURES.GESTION_CONGES,
      FEATURES.HEURES_SUPPLEMENTAIRES,
      FEATURES.PHOTO_POINTAGE,
      FEATURES.SUPPORT_IA,
      FEATURES.ESPACE_EMPLOYE,
      FEATURES.FICHES_PAIE,
    ],
    max_entreprises: 999,
    max_employes: 999,
  },
}

class FeatureService {
  static async hasFeature(entrepriseId, featureCode) {
    let moduleActif = false
    try {
      const adminData = JSON.parse(localStorage.getItem('admin') || '{}')
      if (adminData.role === 'super_admin') {
        return true
      }

      const { data: enterprise } = await db()
        .from('enterprises')
        .select(`
          module_modification_pointages,
          module_planning,
          module_retards,
          module_heures_supplementaires,
          module_photo_pointage,
          module_conges,
          module_rapports_avances,
          module_espace_employe,
          module_geolocalisation,
          module_reconnaissance_faciale,
          module_carte_temps_reel,
          module_fiches_paie,
          module_taches,
          module_predictions
        `)
        .eq('id', entrepriseId)
        .single()

      if (enterprise) {
        const moduleMapping = {
          [FEATURES.MODIFICATION_POINTAGES]: enterprise.module_modification_pointages,
          [FEATURES.HEURES_SUPPLEMENTAIRES]: enterprise.module_heures_supplementaires,
          [FEATURES.PHOTO_POINTAGE]: enterprise.module_photo_pointage,
          [FEATURES.GESTION_CONGES]: enterprise.module_conges,
          [FEATURES.ESPACE_EMPLOYE]: enterprise.module_espace_employe,

          [FEATURES.GEOFENCING]: enterprise.module_geolocalisation,
          [FEATURES.RECONNAISSANCE_FACIALE]: enterprise.module_reconnaissance_faciale,
          [FEATURES.CARTE_TEMPS_REEL]: enterprise.module_carte_temps_reel,

          [FEATURES.FICHES_PAIE]: enterprise.module_fiches_paie,
                  // 📋 NOUVELLES FEATURES TÂCHES & ÉQUIPES
          [FEATURES.GESTION_TACHES]: enterprise.module_taches,
          [FEATURES.GESTION_EQUIPES]: enterprise.module_taches,
          [FEATURES.PREDICTIONS]: enterprise.module_predictions,


        }

        if (
          moduleMapping[featureCode] !== undefined &&
          moduleMapping[featureCode] === true
        ) {
          moduleActif = true
        }
      }

      //  🐛 DEUX SOURCES DE VÉRITÉ, UN SEUL JUGE — CORRIGÉ
      //  Avant : `return true` arrêtait TOUT. L'abonnement n'était jamais lu
      //  quand le module disait oui. Mesuré en production : 2 entreprises sur 3
      //  utilisaient une option payante sans l'avoir (module true, abonnement
      //  absent ou « gratuit » à zéro option).
      //
      //  Règle retenue : IL FAUT LES DEUX.
      if (!moduleActif) return false

      const { data: abonnement } = await db()
        .from('abonnements')
        .select('plan, features_actives, date_expiration')
        .eq('enterprise_id', entrepriseId)
        .single()

      if (!abonnement) return false

      if (abonnement.date_expiration) {
        const expirationDate = new Date(abonnement.date_expiration)
        if (expirationDate < new Date()) return false
      }

      const planFeatures = PLANS_CONFIG[abonnement.plan]?.features || []
      const featuresActives = abonnement.features_actives || []

      return planFeatures.includes(featureCode) || featuresActives.includes(featureCode)
    } catch (error) {
      console.error('Erreur vérification feature:', error)
      return false
    }
  }

  // === NOUVELLE MÉTHODE POUR L'ESPACE EMPLOYÉ ===
  static async hasFeatureForEmployee(entrepriseId, featureCode) {
    let moduleActif = false
    try {
      const { data: enterprise } = await db()
        .from('enterprises')
        .select(`
          module_modification_pointages,
          module_planning,
          module_retards,
          module_heures_supplementaires,
          module_photo_pointage,
          module_conges,
          module_rapports_avances,
          module_espace_employe,
          module_geolocalisation,
          module_reconnaissance_faciale,
          module_carte_temps_reel,
          module_fiches_paie
        `)
        .eq('id', entrepriseId)
        .single()

      if (enterprise) {
        const moduleMapping = {
          [FEATURES.MODIFICATION_POINTAGES]: enterprise.module_modification_pointages,
          [FEATURES.HEURES_SUPPLEMENTAIRES]: enterprise.module_heures_supplementaires,
          [FEATURES.PHOTO_POINTAGE]: enterprise.module_photo_pointage,
          [FEATURES.GESTION_CONGES]: enterprise.module_conges,
          [FEATURES.ESPACE_EMPLOYE]: enterprise.module_espace_employe,

          [FEATURES.GEOFENCING]: enterprise.module_geolocalisation,
          [FEATURES.RECONNAISSANCE_FACIALE]: enterprise.module_reconnaissance_faciale,
          [FEATURES.CARTE_TEMPS_REEL]: enterprise.module_carte_temps_reel,

          [FEATURES.FICHES_PAIE]: enterprise.module_fiches_paie,
                  // 📋 NOUVELLES FEATURES TÂCHES & ÉQUIPES
          [FEATURES.GESTION_TACHES]: enterprise.module_taches,
          [FEATURES.GESTION_EQUIPES]: enterprise.module_taches, // même module
          [FEATURES.PREDICTIONS]: enterprise.module_predictions,

        }

        if (moduleMapping[featureCode] === true) {
          moduleActif = true
        }
      }

      //  Même règle que hasFeature : les DEUX sources doivent dire oui.
      if (!moduleActif) return false

      const { data: abonnement } = await db()
        .from('abonnements')
        .select('plan, features_actives, date_expiration')
        .eq('enterprise_id', entrepriseId)
        .single()

      if (!abonnement) return false

      if (abonnement.date_expiration) {
        if (new Date(abonnement.date_expiration) < new Date()) return false
      }

      const planFeatures = PLANS_CONFIG[abonnement.plan]?.features || []
      const featuresActives = abonnement.features_actives || []

      return planFeatures.includes(featureCode) || featuresActives.includes(featureCode)
    } catch (error) {
      console.error('Erreur vérification feature employé:', error)
      return false
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // 🔎 POURQUOI CETTE FONCTIONNALITÉ EST-ELLE REFUSÉE ?
  //
  //   Depuis que la règle « les deux » est appliquée, une entreprise dont le
  //   module est activé mais l'abonnement absent PERD l'accès. Ce n'est pas un
  //   bug : c'est la bonne règle. Mais fermer la porte en silence est une
  //   faute — l'écran afficherait un vide sans explication.
  //
  //   Cette méthode ne décide rien : elle DÉCRIT. Elle rend une raison
  //   exploitable par l'écran, avec un message compréhensible par un humain.
  // ═════════════════════════════════════════════════════════════════════════
  static async diagnosticFeature(entrepriseId, featureCode) {
    const raison = (code, message) => ({ accordee: false, raison: code, message })

    try {
      const { data: enterprise } = await db()
        .from('enterprises')
        .select('module_modification_pointages, module_planning, module_retards, '
          + 'module_heures_supplementaires, module_photo_pointage, module_conges, '
          + 'module_rapports_avances, module_espace_employe, module_geolocalisation, '
          + 'module_reconnaissance_faciale, module_carte_temps_reel, module_fiches_paie, '
          + 'module_taches, module_predictions')
        .eq('id', entrepriseId)
        .single()

      if (!enterprise) {
        return raison('entreprise_introuvable',
          'La fiche de cette entreprise est introuvable.')
      }

      const moduleMapping = {
        [FEATURES.MODIFICATION_POINTAGES]: enterprise.module_modification_pointages,
        [FEATURES.HEURES_SUPPLEMENTAIRES]: enterprise.module_heures_supplementaires,
        [FEATURES.PHOTO_POINTAGE]: enterprise.module_photo_pointage,
        [FEATURES.GESTION_CONGES]: enterprise.module_conges,
        [FEATURES.ESPACE_EMPLOYE]: enterprise.module_espace_employe,
        [FEATURES.GEOFENCING]: enterprise.module_geolocalisation,
        [FEATURES.RECONNAISSANCE_FACIALE]: enterprise.module_reconnaissance_faciale,
        [FEATURES.CARTE_TEMPS_REEL]: enterprise.module_carte_temps_reel,
        [FEATURES.FICHES_PAIE]: enterprise.module_fiches_paie,
        [FEATURES.GESTION_TACHES]: enterprise.module_taches,
        [FEATURES.GESTION_EQUIPES]: enterprise.module_taches,
        [FEATURES.PREDICTIONS]: enterprise.module_predictions,
      }

      const moduleActif = moduleMapping[featureCode] === true

      const { data: abonnement } = await db()
        .from('abonnements')
        .select('plan, features_actives, date_expiration')
        .eq('enterprise_id', entrepriseId)
        .single()

      if (!abonnement) {
        return moduleActif
          ? raison('module_seul',
              'Le module est activé sur la fiche de l\'entreprise, mais aucun '
              + 'abonnement n\'enregistre cette option. Il faut les deux.')
          : raison('aucune_source',
              'Ni le module ni l\'abonnement n\'activent cette fonctionnalité.')
      }

      if (abonnement.date_expiration
          && new Date(abonnement.date_expiration) < new Date()) {
        return raison('abonnement_expire',
          `L'abonnement a expiré le ${abonnement.date_expiration}.`)
      }

      const planFeatures = PLANS_CONFIG[abonnement.plan]?.features || []
      const featuresActives = abonnement.features_actives || []
      const abonnementActif =
        planFeatures.includes(featureCode) || featuresActives.includes(featureCode)

      if (!moduleActif && !abonnementActif) {
        return raison('aucune_source',
          'Ni le module ni l\'abonnement n\'activent cette fonctionnalité.')
      }
      if (!moduleActif) {
        return raison('abonnement_seul',
          'L\'abonnement contient cette option, mais le module n\'est pas activé '
          + 'sur la fiche de l\'entreprise. Il faut les deux.')
      }
      if (!abonnementActif) {
        return raison('module_seul',
          'Le module est activé sur la fiche de l\'entreprise, mais l\'abonnement '
          + `(plan « ${abonnement.plan} ») ne contient pas cette option. Il faut les deux.`)
      }

      return { accordee: true, raison: 'accordee', message: 'Fonctionnalité accordée.' }
    } catch (error) {
      console.error('Erreur diagnostic feature:', error)
      return raison('erreur', 'La vérification a échoué : accès refusé par précaution.')
    }
  }

  static async getEntrepriseFeatures(enterpriseId) {
    try {
      const { data: abonnement } = await db()
        .from('abonnements')
        .select('plan, features_actives')
        .eq('enterprise_id', enterpriseId)
        .single()

      if (!abonnement) return PLANS_CONFIG.gratuit.features

      const planFeatures = PLANS_CONFIG[abonnement.plan]?.features || []
      const featuresActives = abonnement.features_actives || []

      return [...new Set([...planFeatures, ...featuresActives])]
    } catch (err) {
      console.error('Erreur récupération features:', err)
      return []
    }
  }

  static async getEntreprisePlan(enterpriseId) {
    try {
      const { data: abonnement } = await db()
        .from('abonnements')
        .select('*')
        .eq('enterprise_id', enterpriseId)
        .single()

      if (!abonnement) {
        return {
          plan: 'gratuit',
          features: PLANS_CONFIG.gratuit.features,
          expired: false,
        }
      }

      const expired = abonnement.date_expiration
        ? new Date(abonnement.date_expiration) < new Date()
        : false

      const planFeatures = PLANS_CONFIG[abonnement.plan]?.features || []
      const featuresActives = abonnement.features_actives || []

      return {
        plan: abonnement.plan,
        features: [...new Set([...planFeatures, ...featuresActives])],
        expired,
        date_expiration: abonnement.date_expiration,
      }
    } catch (err) {
      console.error('Erreur récupération plan:', err)
      return {
        plan: 'gratuit',
        features: [],
        expired: false,
      }
    }
  }

  static async toggleFeature(enterpriseId, featureCode, activate) {
    try {
      const { data: abonnement } = await db()
        .from('abonnements')
        .select('features_actives')
        .eq('enterprise_id', enterpriseId)
        .single()

      let featuresActives = abonnement?.features_actives || []

      if (activate) {
        if (!featuresActives.includes(featureCode)) {
          featuresActives.push(featureCode)
        }
      } else {
        featuresActives = featuresActives.filter(f => f !== featureCode)
      }

      if (abonnement) {
        await db()
          .from('abonnements')
          .update({ features_actives: featuresActives })
          .eq('enterprise_id', enterpriseId)
      } else {
        await db()
          .from('abonnements')
          .insert({
            enterprise_id: enterpriseId,
            plan: 'gratuit',
            features_actives: featuresActives,
            date_activation: new Date().toISOString().split('T')[0],
          })
      }

      return true
    } catch (err) {
      console.error('Erreur toggle feature:', err)
      return false
    }
  }

  static async changePlan(enterpriseId, newPlan, options = {}) {
    try {
      const adminData = JSON.parse(localStorage.getItem('admin') || '{}')

      const abonnementData = {
        enterprise_id: enterpriseId,
        plan: newPlan,
        date_activation: new Date().toISOString().split('T')[0],
        date_expiration: options.date_expiration || null,
        notes: options.notes || null,
        montant_mensuel: options.montant_mensuel || null,
        created_by: adminData.id,
        updated_at: new Date().toISOString(),
      }

      const { error } = await db()
        .from('abonnements')
        .upsert(abonnementData, { onConflict: 'enterprise_id' })

      if (error) throw error
      return true
    } catch (err) {
      console.error('Erreur changement plan:', err)
      return false
    }
  }

  // ═══════════════════════════════════════════════════════════
  // ⏱️ HEURES SUPPLÉMENTAIRES
  // ═══════════════════════════════════════════════════════════

  static getDefaultOvertimeSettings() {
    return {
      calculation_mode: 'daily',
      daily_threshold: 8,
      daily_threshold_major: 10,
      overtime_major_after_hours: 2,
      //  ⚠️ 48 h est une VALEUR PAR DÉFAUT DU PRODUIT, pas une obligation.
      //  Décision du fondateur (24/10/2026) : le seuil d'alerte hebdomadaire par
      //  défaut est 48 h, et il n'y a pas de second niveau tant que l'entreprise
      //  n'en choisit pas un. Aucun libellé ne doit présenter ce chiffre comme
      //  « légal » : aucune source pays n'est vérifiée (D5).
      weekly_threshold: 48,
      weekly_threshold_major: null,
      //  ⚠️ Une VALEUR n'est pas une CONSENTE : cette case suit la décision du
      //  24/10/2026. Le seuil peut servir à pré-remplir un contrat sans que
      //  personne ne veuille être prévenu. Aucune alerte n'est donc déduite de
      //  la présence d'un seuil — encore moins du défaut produit.
      alerte_hebdo_activee: false,
      rate_normal: 25,
      rate_major: 50,
      rate_sunday: 100,
      rate_holiday: 100,
      include_weekends: true,
      auto_calculate: true,
      require_approval: false,
    }
  }

  /**
   * D'où vient le seuil hebdomadaire ? Trois réponses honnêtes, pas deux.
   *
   * POURQUOI : `getOvertimeSettings` fusionne les défauts avec la ligne en base.
   * Le résultat ne dit donc plus si l'entreprise a CHOISI 48 h, si c'est le
   * défaut du produit, ou si c'est une ancienne valeur écrite par une
   * sauvegarde sans saisie. Les écrans affichaient « seuil d'entreprise » dans
   * les trois cas — c'est le mensonge de libellé corrigé ici (constat P5).
   *
   * Règle retenue, volontairement prudente : une valeur égale à un défaut connu
   * du produit (48 h aujourd'hui, 40 h avant) ne prouve pas un choix. On ne
   * reconstitue pas une intention : on l'étiquette « origine à confirmer ».
   */
  static qualifierOrigineSeuilHebdo(data) {
    const defauts = this.getDefaultOvertimeSettings()

    if (!data) {
      return { origine: 'defaut_produit', motif: 'aucune règle enregistrée' }
    }

    const brut = data.weekly_threshold
    if (brut === null || brut === undefined || brut === '') {
      return {
        origine: 'defaut_produit',
        motif: 'règle enregistrée sans seuil hebdomadaire',
      }
    }

    const valeur = Number(brut)
    if (!Number.isFinite(valeur) || valeur <= 0) {
      return { origine: 'inconnue', motif: 'valeur enregistrée illisible' }
    }

    //  Défauts connus : 48 h (actuel) et 40 h (hérité). Une valeur identique ne
    //  prouve rien — une sauvegarde ancienne a pu l'écrire sans que personne ne
    //  la choisisse.
    const defautsConnus = [defauts.weekly_threshold, 40].filter(
      (v) => v !== null && v !== undefined,
    )
    if (defautsConnus.includes(valeur)) {
      return {
        origine: 'historique_incertain',
        motif: `valeur (${valeur} h) identique à un défaut du produit : impossible de savoir si elle a été choisie`,
      }
    }

    return {
      origine: 'entreprise',
      motif: `valeur (${valeur} h) différente des défauts du produit`,
    }
  }

  /**
   * Les réglages ET leur provenance, en une seule lecture.
   * `provenance.origine` ∈ 'entreprise' | 'defaut_produit' | 'historique_incertain' | 'inconnue'.
   */
  static async getOvertimeSettingsAvecOrigine(enterpriseId, { strict = false, pays: paysFourni = null, date = null } = {}) {
    try {
      const { data, error } = await db()
        .from('overtime_settings')
        .select('*')
        .eq('enterprise_id', enterpriseId)
        .maybeSingle()

      if (error) throw error

      //  ⚠️ LE DÉFAUT EST CELUI DU PAYS, PAS CELUI DE L'USINE (round 168).
      //     Sans pays fourni, ou si sa lecture échoue, on retombe sur le
      //     défaut produit — et `plancher_applique: false` le dit.
      let defauts = { settings: this.getDefaultOvertimeSettings(), provenance: null }
      try {
        const pays = paysFourni || (await this.getPaysEntreprise(enterpriseId))
        defauts = this.getDefautsOvertimePourPays(pays, { date })
      } catch {
        //  Un pays illisible ne justifie pas de faire échouer la paie : le
        //  repli est le défaut produit, et il reste traçable comme tel.
      }

      return {
        settings: { ...defauts.settings, ...(data || {}) },
        provenance: this.qualifierOrigineSeuilHebdo(data),
        defauts: defauts.provenance,
      }
    } catch (err) {
      if (strict) throw err
      console.error('Erreur récupération overtime settings:', err)
      //  Une lecture qui échoue ne dit rien de l'origine : on ne prétend ni
      //  « entreprise », ni « défaut produit ».
      return {
        settings: this.getDefaultOvertimeSettings(),
        provenance: { origine: 'inconnue', motif: 'lecture impossible' },
        defauts: { origine: 'inconnue', plancher_applique: false },
      }
    }
  }

  static async getOvertimeSettings(enterpriseId, options = {}) {
    const { settings } = await this.getOvertimeSettingsAvecOrigine(enterpriseId, options)
    return settings
  }

  /**
   * Les réglages EFFECTIFS d'un lot d'entreprises, pour un calcul de paie.
   *
   * ⚠️ POURQUOI CETTE FONCTION EXISTE. Le calcul de paie ne connaît pas le
   *    pays — il reçoit des salariés, des pointages et des réglages. Faire
   *    lire le pays à l'intérieur de `calculateOvertimePay` rendrait la
   *    fonction synchrone asynchrone, et ferait une requête par bulletin.
   *
   *    On résout donc le pays UNE fois par entreprise, ici, et on rend des
   *    réglages complets. Une entreprise dont le pays est illisible garde le
   *    défaut produit : un calcul de paie ne s'arrête pas sur une lecture
   *    manquante, mais il ne prétend pas non plus appliquer une loi.
   *
   * @returns {Promise<Record<string, object>>} identifiant d'entreprise → réglages
   */
  static async getOvertimeSettingsParEntreprise(enterpriseIds = [], options = {}) {
    const ids = [...new Set((enterpriseIds || []).filter(Boolean))]
    const entrees = await Promise.all(ids.map(async (id) => {
      const { settings } = await this.getOvertimeSettingsAvecOrigine(id, options)
      return [id, settings]
    }))
    return Object.fromEntries(entrees)
  }

  /**
   * Le corps écrit en base. PUR, pour être testable sans base.
   *
   * POURQUOI : la version précédente terminait chaque seuil par `|| 40` / `|| 48`.
   * Un formulaire qui ne contient pas la clé écrivait donc un défaut que
   * personne n'avait choisi — et ce défaut devenait ensuite indiscernable d'une
   * décision, exactement ce que le rapport interdit de reconstituer (P3/P5).
   * Désormais, un seuil absent du formulaire n'est pas écrit du tout, et un
   * seuil explicitement `null` est écrit comme `null`.
   */
  static construirePayloadOvertimeSettings(enterpriseId, settings = {}, maintenant = new Date()) {
    const dataToSave = {
      enterprise_id: enterpriseId,
      calculation_mode: settings.calculation_mode || 'daily',
      overtime_major_after_hours: parseFloat(settings.overtime_major_after_hours) || 2,
      rate_normal: parseFloat(settings.rate_normal) || 25,
      rate_major: parseFloat(settings.rate_major) || 50,
      rate_sunday: parseFloat(settings.rate_sunday) || 100,
      rate_holiday: parseFloat(settings.rate_holiday) || 100,
      include_weekends: settings.include_weekends ?? true,
      auto_calculate: settings.auto_calculate ?? true,
      require_approval: settings.require_approval ?? false,
      updated_at: maintenant.toISOString(),
    }

    /*  🚧 ROUND 186 — LE `|| 8` EST PARTI.

        ⚠️ CE QU'IL FAISAIT. `parseFloat(settings.daily_threshold) || 8`
           écrivait 8 à CHAQUE sauvegarde, y compris quand le formulaire ne
           contenait pas le champ. Un seuil qu'on croit avoir choisi revenait à
           8 sans que personne ne l'ait touché, et il devenait impossible de
           distinguer une décision d'un défaut du produit.

        ⚠️ POURQUOI ON N'ÉCRIT PAS `null` NON PLUS. La colonne est
           `numeric NOT NULL DEFAULT 8.00` : y écrire `null` fait échouer la
           sauvegarde entière — donc perdre aussi les taux et le plafond
           enregistrés dans le même geste. Un nettoyage qui casse l'écran n'est
           pas un nettoyage.

        ⚠️ LA RÈGLE, MAINTENANT : `daily_threshold` et `daily_threshold_major`
           ne s'écrivent QUE si le formulaire les porte. Absents, la ligne en
           base garde sa valeur — celle qu'un humain a saisie ou que la
           migration a posée. L'écran, lui, n'affiche plus ces seuils pour un
           pays qui décompte à la semaine (voir HeuresSupplementaires.jsx) :
           le champ a quitté le formulaire, la valeur ne bouge plus.

        ⚠️ Un champ transmis VIDE (`''`) est une décision d'effacement, et elle
           ne peut pas aboutir sur une colonne NOT NULL : on refuse de l'écrire
           et on laisse la valeur. Le prochain écran qui voudra un vrai
           effacement devra d'abord rendre la colonne nullable, avec une
           migration — pas en douce depuis un formulaire. */
    for (const cle of ['daily_threshold', 'daily_threshold_major']) {
      if (settings[cle] === undefined || settings[cle] === null || settings[cle] === '') continue
      const valeur = Number(settings[cle])
      if (Number.isFinite(valeur) && valeur > 0) dataToSave[cle] = valeur
    }

    //  La case d'alerte suit la même règle : elle ne s'écrit que si l'écran
    //  l'a transmise comme un booléen. Absente du formulaire = non écrite.
    //  Aucun `|| false` déguisé : un `false` explicite est une décision.
    if (typeof settings.alerte_hebdo_activee === 'boolean') {
      dataToSave.alerte_hebdo_activee = settings.alerte_hebdo_activee
    }

    /*  🚧 ROUND 185 — LE PLAFOND JOURNALIER DE L'ENTREPRISE.
        ⚠️ Même règle que les seuils hebdomadaires : il ne s'écrit que sur
           décision EXPLICITE. `null` explicite = on efface (l'entreprise
           revient au plafond du pays) ; absent du formulaire = on n'écrit pas.
           C'est exactement ce qui manquait au `daily_threshold` : un champ
           jamais transmis, réécrit à 8 par un `|| 8` invisible. */
    if (settings.plafond_journalier_heures === null) {
      dataToSave.plafond_journalier_heures = null
    } else if (
      settings.plafond_journalier_heures !== undefined
      && settings.plafond_journalier_heures !== ''
      && Number.isFinite(Number(settings.plafond_journalier_heures))
      && Number(settings.plafond_journalier_heures) > 0
    ) {
      dataToSave.plafond_journalier_heures = Number(settings.plafond_journalier_heures)
    }

    //  Les seuils hebdomadaires ne s'écrivent que sur décision explicite.
    for (const cle of ['weekly_threshold', 'weekly_threshold_major']) {
      if (settings[cle] === null) {
        dataToSave[cle] = null
        continue
      }
      if (settings[cle] === undefined || settings[cle] === '') continue
      const valeur = Number(settings[cle])
      if (Number.isFinite(valeur) && valeur > 0) dataToSave[cle] = valeur
    }

    return dataToSave
  }

  /**
   * Le pays de l'entreprise — la racine de toutes les règles légales.
   * `null` si l'entreprise est introuvable : on ne devine pas.
   */
  static async getPaysEntreprise(enterpriseId) {
    if (!enterpriseId) return null
    const { data, error } = await db()
      .from('enterprises')
      .select('country_code')
      .eq('id', enterpriseId)
      .single()
    if (error || !data) return null
    return data.country_code || null
  }

  /**
   * Sauvegarde des réglages d'heures supplémentaires — AVEC le plancher légal.
   *
   * ⚠️ CE QUI CHANGEAIT (round 149) : rien n'empêchait d'enregistrer 20 % là
   *    où le pays exige 35 %. Mesuré en production : EN-NOUS et Pharmacie
   *    Blanche Gomes paient effectivement 15 points sous le plancher béninois.
   *
   * Deux modes, et un seul par défaut :
   *   · défaut — on REFUSE si un taux passe sous le plancher du pays ;
   *   · `{ acceptezSousePlancher: true }` — réservé à la correction d'un
   *     réglage historique déjà enregistré, avec le motif. Réservé, explicite,
   *     jamais le comportement par défaut.
   *
   * Le refus n'est PAS silencieux : la fonction renvoie `{ ok, motif, manquements }`
   * pour que l'écran dise le chiffre saisi, le plancher, et la source.
   */
  static async saveOvertimeSettings(enterpriseId, settings, options = {}) {
    try {
      const pays = options.pays || (await this.getPaysEntreprise(enterpriseId))

      //  Un pays inconnu n'autorise RIEN : sans pays, pas de plancher, donc
      //  pas de preuve de conformité. On refuse plutôt que de supposer.
      if (!pays) {
        return {
          ok: false,
          motif: 'pays_absent',
          message:
            'Le pays de l’entreprise est introuvable : les taux ne peuvent pas être comparés au plancher légal. Renseignez le pays avant d’enregistrer.',
          manquements: [],
        }
      }

      const controle = verifierConformiteMajorations({
        pays,
        date: options.date || null,
        champ: options.champ || 'temps_plein_non_agricole',
        reglages: settings,
      })

      //  Pays non tranché : on n'invente pas de plancher, mais on n'empêche
      //  pas non plus de préparer un réglage. L'écran doit le dire.
      const bloquant =
        controle.disponible &&
        !controle.conforme &&
        !options.acceptezSousePlancher

      if (bloquant) {
        return {
          ok: false,
          motif: 'sous_plancher_legal',
          message: controle.manquements.map(messageNonConformite).join(' '),
          manquements: controle.manquements,
          source: controle.source,
        }
      }

      const { data: existing } = await db()
        .from('overtime_settings')
        .select('id')
        .eq('enterprise_id', enterpriseId)
        .single()

      const dataToSave = this.construirePayloadOvertimeSettings(enterpriseId, settings)

      if (existing) {
        const { error } = await db()
          .from('overtime_settings')
          .update(dataToSave)
          .eq('enterprise_id', enterpriseId)
        if (error) throw error
      } else {
        const { error } = await db()
          .from('overtime_settings')
          .insert({ ...dataToSave, created_at: new Date().toISOString() })
        if (error) throw error
      }

      return { ok: true, motif: null, releve: Boolean(options.acceptezSousePlancher) }
    } catch (err) {
      console.error('Erreur sauvegarde overtime settings:', err)
      return { ok: false, motif: 'erreur', message: 'Erreur lors de la sauvegarde.', manquements: [] }
    }
  }

  /**
   * Les valeurs par défaut des heures supplémentaires POUR UN PAYS.
   *
   * ⚠️ DÉCISION DU FONDATEUR (24/10/2026) : « le défaut est le plancher du
   *    pays auquel est affiliée l'entreprise ».
   *
   *    Avant, une entreprise béninoise qui n'avait rien enregistré recevait
   *    25 % / 50 % — des chiffres qu'AUCUN texte béninois ne prévoit. Le
   *    plancher du pays n'était qu'un CONTRÔLE au moment d'enregistrer un
   *    réglage, jamais une valeur appliquée. Une paie pouvait donc tourner
   *    sur un taux inventé, sans que rien ne le dise.
   *
   *    ⚠️ CE QUE CETTE FONCTION NE FAIT PAS : elle n'écrase aucun réglage
   *       enregistré. Une entreprise qui a CHOISI 25 % garde 25 %. Seul le
   *       défaut change — celui qui s'applique quand personne n'a rien dit.
   *
   * @returns {{ settings: object, provenance: object }}
   *   `provenance.origine` vaut 'plancher_pays' ou 'defaut_produit'. La
   *   distinction doit rester visible : un taux légal et un taux d'usine ne
   *   s'affichent pas de la même façon sur un bulletin.
   */
  static getDefautsOvertimePourPays(pays, options = {}) {
    const base = this.getDefaultOvertimeSettings()
    const date = options.date || null

    const planchers = planchersDuPays({ pays, date })
    if (!planchers.disponible || !planchers.planchers) {
      return {
        settings: base,
        provenance: {
          origine: 'defaut_produit',
          pays: pays || null,
          plancher_applique: false,
          motif: planchers.motif
            || 'Le pays ne permet pas de trancher : le repli est le défaut du produit.',
        },
      }
    }

    const p = planchers.planchers
    //  ⚠️ Un plancher ABSENT n'est pas un plancher à 0. On garde alors le
    //     défaut du produit : écrire 0 % reviendrait à supprimer la majoration
    //     pour cause de silence du texte.
    const ou = (valeur, repli) => (valeur === null || valeur === undefined ? repli : valeur)

    return {
      settings: {
        ...base,
        rate_normal: ou(p.palier1, base.rate_normal),
        rate_major: ou(p.palier2, base.rate_major),
        rate_sunday: ou(p.dimanche, base.rate_sunday),
        rate_holiday: ou(p.ferie, base.rate_holiday),
      },
      provenance: {
        origine: 'plancher_pays',
        pays: pays || null,
        plancher_applique: true,
        source: planchers.source || null,
        etat: planchers.etat || null,
        motif: null,
      },
    }
  }

  static calculateContractualSeconds(schedule) {
    if (!schedule || !schedule.start_time || !schedule.end_time) return null

    const parseTime = (timeStr) => {
      if (!timeStr) return 0
      const parts = timeStr.split(':').map(Number)
      return (parts[0] || 0) * 60 + (parts[1] || 0)
    }

    const startMinutes = parseTime(schedule.start_time)
    const endMinutes = parseTime(schedule.end_time)
    if (endMinutes <= startMinutes) return null

    let contractMinutes = endMinutes - startMinutes

    if (schedule.has_break && schedule.break_start && schedule.break_end) {
      const breakStartMinutes = parseTime(schedule.break_start)
      const breakEndMinutes = parseTime(schedule.break_end)
      if (breakEndMinutes > breakStartMinutes) {
        contractMinutes -= (breakEndMinutes - breakStartMinutes)
      }
    }

    if (contractMinutes <= 0) return null
    return contractMinutes * 60
  }

  static calculateOvertimeWithSchedule(totalWorkedSeconds, schedule, overtimeSettings, date = new Date()) {
    const config = { ...this.getDefaultOvertimeSettings(), ...(overtimeSettings || {}) }

    const emptyResult = {
      overtimeSeconds: 0,
      overtimeMajorSeconds: 0,
      totalOvertimeSeconds: 0,
      rateApplied: 0,
      rateMajorApplied: 0,
      hasOvertime: false,
      contractualSeconds: 0,
      thresholdSource: 'none',
    }

    if (!totalWorkedSeconds || totalWorkedSeconds <= 0) return emptyResult

    const dateObj = date instanceof Date ? date : new Date(date)
    const jsDay = dateObj.getDay()
    const planningDay = jsDay === 0 ? 7 : jsDay
    const isSunday = jsDay === 0
    const isSaturday = jsDay === 6

    if (schedule) {
      const contractualSeconds = this.calculateContractualSeconds(schedule)
      const isWorkDay = schedule.work_days && Array.isArray(schedule.work_days) && schedule.work_days.includes(planningDay)

      if (!isWorkDay) {
        if (!config.include_weekends && (isSaturday || isSunday)) {
          //  🐛 FAILLE 3 CORRIGÉE : le moteur renvoyait 0 SANS RIEN DIRE.
          //  Une journée entière de travail disparaissait du calcul, et
          //  personne — ni l'écran, ni le bulletin — ne le signalait.
          //  Le comportement de calcul reste identique (0 heure sup.) : on ne
          //  change pas la paie sans décision explicite. Mais on AVOUE.
          return {
            ...emptyResult,
            thresholdSource: 'weekend_excluded',
            avertissement:
              'Jour de week-end travaillé : les heures supplémentaires ne sont pas '
              + 'comptées car « inclure les week-ends » est désactivé pour cette entreprise.',
            heures_non_comptees: totalWorkedSeconds,
          }
        }
        const rate = isSunday ? (parseFloat(config.rate_sunday) || 100) : (parseFloat(config.rate_normal) || 25)
        return {
          overtimeSeconds: totalWorkedSeconds,
          overtimeMajorSeconds: 0,
          totalOvertimeSeconds: totalWorkedSeconds,
          rateApplied: rate,
          rateMajorApplied: parseFloat(config.rate_major) || 50,
          hasOvertime: true,
          contractualSeconds: 0,
          thresholdSource: 'non_work_day',
        }
      }

      if (contractualSeconds && contractualSeconds > 0) {
        return this._computeOvertime(totalWorkedSeconds, contractualSeconds, config, isSunday, 'planning')
      }
    }

    const fallbackThreshold = (parseFloat(config.daily_threshold) || 8) * 3600
    return this._computeOvertime(totalWorkedSeconds, fallbackThreshold, config, isSunday, 'settings')
  }

  static _computeOvertime(totalWorkedSeconds, thresholdSeconds, config, isSunday, thresholdSource) {
    const majorAfterSeconds = (parseFloat(config.overtime_major_after_hours) || 2) * 3600
    const thresholdMajorSeconds = thresholdSeconds + majorAfterSeconds

    let overtimeSeconds = 0
    let overtimeMajorSeconds = 0
    let rateApplied = parseFloat(config.rate_normal) || 25
    let rateMajorApplied = parseFloat(config.rate_major) || 50

    if (totalWorkedSeconds > thresholdSeconds) {
      if (totalWorkedSeconds > thresholdMajorSeconds) {
        overtimeSeconds = majorAfterSeconds
        overtimeMajorSeconds = totalWorkedSeconds - thresholdMajorSeconds
      } else {
        overtimeSeconds = totalWorkedSeconds - thresholdSeconds
        overtimeMajorSeconds = 0
      }

      if (isSunday) {
        rateApplied = parseFloat(config.rate_sunday) || 100
        rateMajorApplied = parseFloat(config.rate_sunday) || 100
      }
    }

    const totalOvertimeSeconds = overtimeSeconds + overtimeMajorSeconds

    return {
      overtimeSeconds,
      overtimeMajorSeconds,
      totalOvertimeSeconds,
      rateApplied,
      rateMajorApplied,
      hasOvertime: totalOvertimeSeconds > 0,
      contractualSeconds: thresholdSeconds,
      thresholdSource,
    }
  }

  //  Une grille horaire est-elle en vigueur à cette date ?
  //  Sans date de début, elle vaut depuis toujours ; sans date de fin, elle vaut
  //  sans fin. C'est ce qui rend les changements d'horaires inoffensifs pour le
  //  passé : une version déclarée aujourd'hui ne s'applique jamais avant sa date.
  static grilleValableLe(grille, jour) {
    return grilleValableLe(grille, jour)
  }

  static getApplicableSchedule(enterpriseId, date, allSchedules = []) {
    if (!allSchedules || allSchedules.length === 0) return null

    const dateObj = new Date(date)
    const jsDay = dateObj.getDay()
    const planningDay = jsDay === 0 ? 7 : jsDay

    const enterpriseSchedules = allSchedules.filter(
      s => s.enterprise_id === enterpriseId && s.is_active !== false
    )
    if (enterpriseSchedules.length === 0) return null

    // ── LA DATE D'ABORD ────────────────────────────────────────────────────
    //  Parmi les grilles valables ce jour-là, c'est la DERNIÈRE VERSION
    //  DÉCLARÉE qui l'emporte — celle dont la date de début est la plus
    //  récente. Sans cette règle, une nouvelle grille marquée « par défaut »
    //  changerait aussi l'horaire des mois déjà passés.
    const jour = jourISO(date)
    const valables = enterpriseSchedules.filter(s => grilleValableLe(s, jour))
    if (valables.length === 0) return null

    const cle = valables.reduce((max, s) => (cleVersion(s) > max ? cleVersion(s) : max), cleVersion(valables[0]))
    const actives = valables.filter(s => cleVersion(s) === cle)

    // 1. Priorité absolue : planning par défaut compatible avec ce jour
    const defaultScheduleForDay = actives.find(
      s =>
        s.is_default === true &&
        s.work_days &&
        Array.isArray(s.work_days) &&
        s.work_days.includes(planningDay)
    )
    if (defaultScheduleForDay) return defaultScheduleForDay

    // 2. Sinon autre planning compatible avec ce jour
    const byDay = actives.find(
      s =>
        s.work_days &&
        Array.isArray(s.work_days) &&
        s.work_days.includes(planningDay)
    )
    if (byDay) return byDay

    // 3. Sinon planning par défaut même si le jour n'est pas listé
    const defaultSchedule = actives.find(s => s.is_default === true)
    if (defaultSchedule) return defaultSchedule

    // 4. Fallback
    return actives[0] || null
  }

  static async loadSchedules(enterpriseIds, { strict = false, verifierComplet = false } = {}) {
    try {
      const ids = Array.isArray(enterpriseIds) ? enterpriseIds : [enterpriseIds]
      const validIds = ids.filter(id => id && id !== 'all')
      if (validIds.length === 0) return []

      const table = db().from('work_schedules')
      const selection = verifierComplet
        ? table.select('*', { count: 'exact' })
        : table.select('*')
      const { data, error, count } = await selection
        .in('enterprise_id', validIds)
        .eq('is_active', true)
        .order('is_default', { ascending: false })

      if (error) throw error
      // Le compte porte uniquement sur les lignes visibles par cet utilisateur :
      // il détecte une réponse tronquée, pas une éventuelle ligne masquée par RLS.
      if (verifierComplet && (!Array.isArray(data) || count !== data.length)) {
        throw new Error('Horaires généraux indisponibles ou incomplets')
      }
      return data || []
    } catch (err) {
      if (strict || verifierComplet) throw err
      console.error('Erreur chargement plannings:', err)
      return []
    }
  }

  static formatOvertimeDisplay(seconds) {
    if (!seconds || seconds <= 0) return ''
    const hours = Math.floor(seconds / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)
    if (hours > 0 && minutes > 0) return `+${hours}h${minutes.toString().padStart(2, '0')}`
    if (hours > 0) return `+${hours}h`
    return `+${minutes}min`
  }

  static formatContractualDisplay(seconds) {
    if (!seconds || seconds <= 0) return '—'
    const hours = Math.floor(seconds / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)
    return `${hours}h${minutes.toString().padStart(2, '0')}`
  }




    // ═══════════════════════════════════════════════════════════
  // ⏱️ HELPERS CENTRALISÉS HEURES SUP / PLANNINGS EMPLOYÉ
  // ═══════════════════════════════════════════════════════════

  static getPlanningDayFromDate(dateStr) {
    const jsDay = new Date(dateStr + 'T12:00:00Z').getUTCDay()
    return jsDay === 0 ? 7 : jsDay
  }

  static parseTimeToMinutes(timeStr) {
    if (!timeStr) return 0
    const parts = timeStr.split(':').map(Number)
    return (parts[0] || 0) * 60 + (parts[1] || 0)
  }

  static calculateEmployeeScheduleContractualSeconds(employeeSchedule, dateStr, options = {}) {
    if (!employeeSchedule) return null

    const planningDay = this.getPlanningDayFromDate(dateStr)

    // Horaires personnalisés employé
    if (employeeSchedule.use_custom_hours) {
      //  ═══════════════════════════════════════════════════════════════════
      //  ⚖️ « HORAIRES PERSONNALISÉS » SANS HEURES : ON RÉSOUT, ON NE BLOQUE PLUS
      //  ═══════════════════════════════════════════════════════════════════
      //
      //  ⚠️ HISTOIRE DU DÉFAUT (round 183, puis 184).
      //
      //     ROUND 183 — le seuil valait ZÉRO, en silence. Les deux salariés
      //     d'En-Nous avaient `use_custom_hours = true` avec début et fin
      //     vides : `fin − début = 0`. Or `heures sup = travaillé − seuil`,
      //     donc TOUTE heure travaillée devenait supplémentaire. L'écran
      //     affichait 25 h 34 travaillées ET 25 h 34 d'heures sup.
      //
      //     ROUND 183 (correctif) — on a REFUSÉ de calculer. Juste pour le
      //     seuil, mais trop brutal pour l'utilisateur : le 10/12, Hippo
      //     avait 16 h 53 réellement pointées, et l'écran lui répondait
      //     « calcul refusé » alors que ses heures étaient connues et justes.
      //
      //     ROUND 184 — DÉCISION DU FONDATEUR : on ne bloque plus. On RÉSOUT.
      //
      //  ⚠️ POURQUOI LE REFUS ÉTAIT FAUX. Ce que l'absence des heures de
      //     planning empêche de calculer, c'est la MARGE entre le travaillé et
      //     le contrat — pas les heures travaillées elles-mêmes. Or ce sont
      //     elles qu'on refusait de traiter. Un pointage complet n'a pas
      //     besoin d'un planning pour être vrai.
      //
      //  ⚠️ LA RÉSOLUTION, DANS L'ORDRE — aucune ne devine.
      //
      //     a) Une fin AVANT le début = saisie impossible → repli sur le seuil
      //        de l'entreprise (`daily_threshold`, 8 h ici), MARQUÉ.
      //     b) Début présent, fin absente → on ne peut pas connaître la durée
      //        prévue, mais on sait QUAND la personne devait commencer. Si son
      //        pointage dépasse 6 h, elle a travaillé une journée entière : on
      //        retient le seuil de l'entreprise, MARQUÉ.
      //     c) Ni début ni fin → seuil de l'entreprise, MARQUÉ.
      //
      //     Dans les trois cas, `resolution` porte la provenance. L'écran
      //     affiche le seuil utilisé ET son origine : l'utilisateur voit
      //     « 8 h (seuil de l'entreprise, planning incomplet) » et peut
      //     corriger. Rien n'est inventé en silence.
      //
      //     ⚠️ 6 h n'est pas un seuil légal : c'est la durée au-delà de
      //        laquelle une présence ne peut plus être une demi-journée. Le
      //        Bénin impose 20 min de pause après 6 h consécutives
      //        (art. 157) — en deçà, on reste dans l'épisodique.
      const debutCustom = employeeSchedule.custom_start_time
      const finCustom = employeeSchedule.custom_end_time

      //  ⚠️ DEUX CAUSES DIFFÉRENTES, ET ELLES NE SE CORRIGENT PAS PAREIL :
      //     - il MANQUE une borne (rien à saisir d'existant) ;
      //     - les bornes existent mais la plage est IMPOSSIBLE (fin ≤ début).
      //     Les traiter ensemble faisait dire « incomplets » à un planning
      //     complet mais incohérent — et Masquer la vraie erreur.
      const plageInvalide = Boolean(
        debutCustom && finCustom
        && this.parseTimeToMinutes(finCustom) <= this.parseTimeToMinutes(debutCustom),
      )

      if (!debutCustom || !finCustom || plageInvalide) {
        //  ⚠️ SECONDES, pas minutes. `dailyThreshold` est en heures (8) ;
        //     `contractualSeconds` doit être en secondes. Passer par un
        //     parseur de « HH:MM » ici donnerait 1152 s au lieu de 28800 s —
        //     un seuil de 19 minutes, et des heures sup sur toute la journée.
        const seuilEntreprise = Math.max(
          0,
          (Number(options?.dailyThreshold) || 8) * 3600,
        )
        const heuresTravaillees = (Number(options?.totalWorkedSeconds) || 0) / 3600
        const journéeEntière = heuresTravaillees >= 6

        return {
          contractualSeconds: seuilEntreprise,
          isWorkDay: true,
          scheduleSource: 'employee_custom_resolu',
          schedule: employeeSchedule,
          resolution: {
            code: plageInvalide
              ? 'plage_invalide'
              : journéeEntière
                ? 'seuil_entreprise_journee_entiere'
                : 'seuil_entreprise_planning_incomplet',
            //  Le seuil de l'entreprise est un CHOIX de l'employeur, pas une
            //  invention : il est légitime. Ce qui manque, c'est le planning
            //  individuel — et c'est ce que le message demande de corriger.
            motif: plageInvalide
              ? 'Horaires personnalisés incohérents (la fin précède le début) : '
                + 'le seuil de l’entreprise est appliqué à la place.'
              : 'Horaires personnalisés incomplets : le seuil de l’entreprise '
                + 'est appliqué à la place. Renseignez le début et la fin de '
                + 'journée pour que le calcul suive le planning.',
            champs: [
              ...(!debutCustom ? ['custom_start_time'] : []),
              ...(!finCustom ? ['custom_end_time'] : []),
            ],
            seuilAppliqueHeures: seuilEntreprise / 3600,
          },
        }
      }

      const workDays = employeeSchedule.custom_work_days || []
      if (!workDays.includes(planningDay)) {
        return {
          contractualSeconds: 0,
          isWorkDay: false,
          scheduleSource: 'employee_custom',
          schedule: employeeSchedule,
        }
      }

      const startMinutes = this.parseTimeToMinutes(debutCustom)
      const endMinutes = this.parseTimeToMinutes(finCustom)

      if (endMinutes <= startMinutes) {
        //  ⚠️ Une fin AVANT le début (ou égale) n'est pas « zéro minute de
        //     travail » : c'est une saisie qui ne veut rien dire. Même refus.
        return {
          contractualSeconds: 0,
          isWorkDay: true,
          scheduleSource: 'employee_custom_invalide',
          schedule: employeeSchedule,
          refus: {
            code: 'horaires_invalides',
            motif:
              'Horaires personnalisés incohérents : l’heure de fin précède '
              + 'l’heure de début. Aucune heure supplémentaire n’est calculée '
              + 'tant que la plage n’est pas corrigée.',
            champs: ['custom_start_time', 'custom_end_time'],
          },
        }
      }

      let contractMinutes = endMinutes - startMinutes

      if (
        employeeSchedule.custom_has_break &&
        employeeSchedule.custom_break_start &&
        employeeSchedule.custom_break_end
      ) {
        const breakStart = this.parseTimeToMinutes(employeeSchedule.custom_break_start)
        const breakEnd = this.parseTimeToMinutes(employeeSchedule.custom_break_end)
        if (breakEnd > breakStart) {
          contractMinutes -= (breakEnd - breakStart)
        }
      }

      return {
        contractualSeconds: Math.max(0, contractMinutes * 60),
        isWorkDay: true,
        scheduleSource: 'employee_custom',
        schedule: employeeSchedule,
      }
    }

    // Planning entreprise lié à l'employé
    if (employeeSchedule.schedule_id && employeeSchedule.work_schedules) {
      const ws = employeeSchedule.work_schedules
      const workDays = ws.work_days || []

      if (!workDays.includes(planningDay)) {
        return {
          contractualSeconds: 0,
          isWorkDay: false,
          scheduleSource: 'employee_linked_schedule',
          schedule: ws,
        }
      }

      const contractualSeconds = this.calculateContractualSeconds(ws) || 0

      return {
        contractualSeconds,
        isWorkDay: true,
        scheduleSource: 'employee_linked_schedule',
        schedule: ws,
      }
    }

    return null
  }

  static calculateOvertimeFromThreshold(totalWorkedSeconds, thresholdSeconds, config, dateStr, thresholdSource = 'manual') {
    const safeConfig = { ...this.getDefaultOvertimeSettings(), ...(config || {}) }

    const emptyResult = {
      overtimeSeconds: 0,
      overtimeMajorSeconds: 0,
      totalOvertimeSeconds: 0,
      rateApplied: 0,
      rateMajorApplied: 0,
      hasOvertime: false,
      contractualSeconds: thresholdSeconds || 0,
      thresholdSource,
    }

    if (!totalWorkedSeconds || totalWorkedSeconds <= 0) return emptyResult

    const jsDay = new Date(dateStr + 'T12:00:00Z').getUTCDay()
    const isSunday = jsDay === 0
    const isSaturday = jsDay === 6

    // Jour sans temps contractuel (jour non ouvré)
    if ((isSaturday || isSunday) && (!thresholdSeconds || thresholdSeconds === 0)) {
      if (!safeConfig.include_weekends) {
        return {
          ...emptyResult,
          thresholdSource: 'weekend_excluded',
        }
      }

      const rate = isSunday
        ? (parseFloat(safeConfig.rate_sunday) || 100)
        : (parseFloat(safeConfig.rate_normal) || 25)

      return {
        overtimeSeconds: totalWorkedSeconds,
        overtimeMajorSeconds: 0,
        totalOvertimeSeconds: totalWorkedSeconds,
        rateApplied: rate,
        rateMajorApplied: parseFloat(safeConfig.rate_major) || 50,
        hasOvertime: totalWorkedSeconds > 0,
        contractualSeconds: 0,
        thresholdSource,
      }
    }

    const majorAfterSeconds = (parseFloat(safeConfig.overtime_major_after_hours) || 2) * 3600
    const thresholdMajorSeconds = (thresholdSeconds || 0) + majorAfterSeconds

    let overtimeSeconds = 0
    let overtimeMajorSeconds = 0
    let rateApplied = parseFloat(safeConfig.rate_normal) || 25
    let rateMajorApplied = parseFloat(safeConfig.rate_major) || 50

    if (totalWorkedSeconds > (thresholdSeconds || 0)) {
      if (totalWorkedSeconds > thresholdMajorSeconds) {
        overtimeSeconds = majorAfterSeconds
        overtimeMajorSeconds = totalWorkedSeconds - thresholdMajorSeconds
      } else {
        overtimeSeconds = totalWorkedSeconds - (thresholdSeconds || 0)
        overtimeMajorSeconds = 0
      }

      if (isSunday) {
        rateApplied = parseFloat(safeConfig.rate_sunday) || 100
        rateMajorApplied = parseFloat(safeConfig.rate_sunday) || 100
      }
    }

    const totalOvertimeSeconds = overtimeSeconds + overtimeMajorSeconds

    return {
      overtimeSeconds,
      overtimeMajorSeconds,
      totalOvertimeSeconds,
      rateApplied,
      rateMajorApplied,
      hasOvertime: totalOvertimeSeconds > 0,
      contractualSeconds: thresholdSeconds || 0,
      thresholdSource,
    }
  }

  static calculateOvertimeForEmployeeDay({
    totalWorkedSeconds,
    employeeSchedule = null,
    enterpriseId,
    dateStr,
    allSchedules = [],
    overtimeSettings = null,
    holiday = null,
    countryCode = null,
    // Réservé à l'adaptateur de recette : seuil issu d'un horaire daté validé.
    // Aucun appel historique ne le fournit ; il ne remplace pas les réglages.
    seuilVersionne = null,
    //  ⚖️ ROUND 185 — le plafond journalier de l'ENTREPRISE, s'il en a fixé
    //  un. Il ne peut que BAISSER celui du pays (voir plafondJournalierPays.js).
    plafondJourEntreprise = null,
  }) {
    const config = { ...this.getDefaultOvertimeSettings(), ...(overtimeSettings || {}) }
    const isHoliday = !!holiday
    // Les fériés globaux embarquent souvent 100 % comme valeur de catalogue,
    // pas comme choix de l'entreprise. Ne pas laisser ce défaut masquer son
    // réglage `rate_holiday`; seule une surcharge réellement personnalisée
    // du calendrier férié prime ce réglage.
    const rateHoliday = holiday && (holiday.has_custom_rate === true || holiday.is_global === false)
      ? Math.max(parseFloat(holiday.overtime_rate ?? config.rate_holiday) || 0, config.rate_holiday ?? 0)
      : (config.rate_holiday ?? 100)
    if (seuilVersionne !== null && (!Number.isSafeInteger(seuilVersionne.secondes) ||
        seuilVersionne.secondes < 0 || typeof seuilVersionne.jourTravaille !== 'boolean' ||
        (seuilVersionne.jourTravaille ? seuilVersionne.secondes === 0 : seuilVersionne.secondes !== 0) ||
        !Number.isSafeInteger(totalWorkedSeconds) || totalWorkedSeconds < 0 ||
        typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr) ||
        !Number.isFinite(Date.parse(`${dateStr}T00:00:00Z`)) || new Date(`${dateStr}T00:00:00Z`).toISOString().slice(0, 10) !== dateStr ||
        typeof countryCode !== 'string' || !countryCode.trim() || !overtimeSettings || typeof overtimeSettings !== 'object' || Array.isArray(overtimeSettings))) {
      throw new Error('Seuil versionné indisponible')
    }

    /*  ⚖️ LE PLANCHER LÉGAL S'APPLIQUE AU CALCUL, PAS SEULEMENT À LA SAISIE
        (13/12/2026).

        ⚠️ LE DÉFAUT, TEL QU'IL A ÉTÉ SIGNALÉ : « tu dis rien n'a été
           enregistré en dessous de 12 %, mais tu l'enregistres quand même et
           tu l'appliques quand même. » La deuxième moitié de la phrase était
           vraie. `saveOvertimeSettings` refuse bien d'ÉCRIRE un taux sous le
           plancher — mais une valeur illégale déjà présente en base (écrite
           avant que ce contrôle existe, ou posée par une migration) était
           relue puis APPLIQUÉE telle quelle : `parseFloat(config.rate_normal)`
           ici, `overtimeSettings?.rate_normal ?? 25` dans la paie. Le refus de
           saisie ne protégeait donc que les réglages à venir.

        ⚠️ POURQUOI ICI, ET PAS DANS CHAQUE ÉCRAN : cette fonction est le
           passage obligé de quatre consommateurs (heures sup, pointages, paie,
           rapports). Borner les taux à l'entrée du moteur borne les quatre
           d'un coup — et un correctif écrit quatre fois finit par diverger.

        ⚠️ LE PAYS EST CELUI DE L'ENTREPRISE DE L'EMPLOYÉ, pas celui de
           l'écran : il est déjà transmis (`countryCode`), et c'est la même
           variable que celle qui porte le plafond journalier. Un pays dont la
           fiche n'est pas validée ne reçoit AUCUN plancher inventé — ses taux
           restent les siens, et `plancherApplique: false` le dit.
        ⚠️ ET SI LA FICHE DU PAYS N'A PAS PU ÊTRE LUE, `plancherLisible`
           vaut `false` : l'écran peut alors écrire « taux de l'entreprise,
           non confronté à la loi » plutôt que de laisser croire à une
           conformité qu'on n'a pas vérifiée. */
    const borne = countryCode
      ? reglagesEffectifsPourPays(countryCode, config, seuilVersionne !== null ? { date: dateStr } : undefined)
      : { effectifs: config, disponible: false, releves: [], motif: null, source: null }
    const effectif = borne.disponible ? borne.effectifs : config
    const calculConfig = { ...config, ...effectif }
    const plancherTaux = {
      applique: borne.disponible,
      source: borne.source,
      releves: borne.releves,
      motif: borne.motif,
    }

    /*  🚧 LE CONTRÔLE DU PLAFOND JOURNALIER — AVANT TOUT CALCUL DE MAJORATION.
        ⚠️ Pourquoi ici, et pas dans chaque écran : quatre endroits appellent
           cette fonction (heures sup salarié, page Pointages, paie, rapports).
           Un contrôle écrit quatre fois est un contrôle qui divergera — c'est
           exactement ce qui vient d'arriver avec le seuil de 8 h.

        ⚠️ Ce contrôle n'AMPUTE RIEN. Une journée réellement pointée reste
           réellement pointée : on ajoute le constat, on ne retire pas d'heures.
           Le temps est un fait ; le plafond est une limite, et c'est à
           l'employeur de traiter le dépassement. */
    const plafond = resoudrePlafondJournalier(countryCode, plafondJourEntreprise)
    const depassementPlafond = controlerPlafondJournee(totalWorkedSeconds, plafond)

    // Jour férié non travaillé : tout temps travaillé = heures sup
    if (isHoliday && holiday && !holiday.is_worked) {
      /*  ⚠️ LE TAUX DU JOUR FÉRIÉ VIENT DE L'AGENDA (`holiday.overtime_rate`),
          pas du réglage : il peut donc, lui aussi, passer sous le plancher du
          pays. On le borne comme les quatre autres — un jour férié payé
          100 % là où la loi dit 50 % reste au-dessus, mais l'inverse se
          corrige ici. */
      const rate = Math.max(rateHoliday, effectif.rate_holiday ?? 0)
      return {
        overtimeSeconds: totalWorkedSeconds,
        overtimeMajorSeconds: 0,
        totalOvertimeSeconds: totalWorkedSeconds,
        rateApplied: rate,
        rateMajorApplied: rate,
        plancherTaux,
        hasOvertime: totalWorkedSeconds > 0,
        contractualSeconds: 0,
        thresholdSource: 'holiday',
        appliedSchedule: null,
        plafondJournalier: plafond,
        depassementPlafond,
      }
    }

    // Le seuil daté est fourni explicitement après validation par l'adaptateur
    // expérimental. On garde les taux, plafonds et jours fériés de ce moteur,
    // sans appeler sa lecture d'horaires historiques ni son seuil de secours.
    if (seuilVersionne !== null) {
      const settingsWithHolidayRate = isHoliday && holiday?.is_worked
        ? { ...calculConfig, rate_holiday: Math.max(rateHoliday, effectif.rate_holiday ?? 0) }
        : calculConfig
      return {
        ...this.calculateOvertimeFromThreshold(totalWorkedSeconds, seuilVersionne.secondes, settingsWithHolidayRate, dateStr, 'planning_versionne'),
        plancherTaux,
        appliedSchedule: null,
        plafondJournalier: plafond,
        depassementPlafond,
      }
    }

    // 1. Priorité planning employé
    const employeeScheduleResult = this.calculateEmployeeScheduleContractualSeconds(
      employeeSchedule,
      dateStr,
      { dailyThreshold: config.daily_threshold, totalWorkedSeconds },
    )
    if (employeeScheduleResult) {
      //  ⚖️ UN PLANNING INCOMPLET NE BLOQUE PLUS : IL EST RÉSOLU ET MARQUÉ.
      //     (Round 184 — décision du fondateur.) On calcule avec le seuil de
      //     l'entreprise, et on garde `resolution` pour que l'écran dise D'OÙ
      //     vient le seuil appliqué. Le calcul continue normalement plus bas.
      const resolution = employeeScheduleResult.resolution || null
      if (!employeeScheduleResult.isWorkDay) {
        return {
          ...this.calculateOvertimeFromThreshold(
            totalWorkedSeconds,
            0,
            calculConfig,
            dateStr,
            'employee_non_work_day'
          ),
          appliedSchedule: employeeScheduleResult.schedule,
          plafondJournalier: plafond,
          depassementPlafond,
          plancherTaux,
        }
      }

      const settingsWithHolidayRate = isHoliday && holiday?.is_worked
        ? { ...calculConfig, rate_holiday: Math.max(rateHoliday, effectif.rate_holiday ?? 0) }
        : calculConfig

      return {
        ...this.calculateOvertimeFromThreshold(
          totalWorkedSeconds,
          employeeScheduleResult.contractualSeconds,
          settingsWithHolidayRate,
          dateStr,
          employeeScheduleResult.scheduleSource
        ),
        plancherTaux,
        appliedSchedule: employeeScheduleResult.schedule,
        //  ⚠️ `resolution` voyage jusqu'à l'écran. `null` quand le planning
        //     était complet : il n'y a alors rien à signaler.
        resolution,
        plafondJournalier: plafond,
        depassementPlafond,
      }
    }

    // 2. Planning entreprise
    const enterpriseSchedule = this.getApplicableSchedule(enterpriseId, dateStr, allSchedules)
    if (enterpriseSchedule) {
      const settingsWithHolidayRate = isHoliday && holiday?.is_worked
        ? { ...calculConfig, rate_holiday: Math.max(rateHoliday, effectif.rate_holiday ?? 0) }
        : calculConfig

      return {
        ...this.calculateOvertimeWithSchedule(
          totalWorkedSeconds,
          enterpriseSchedule,
          settingsWithHolidayRate,
          new Date(dateStr + 'T12:00:00Z')
        ),
        plancherTaux,
        appliedSchedule: enterpriseSchedule,
        plafondJournalier: plafond,
        depassementPlafond,
      }
    }

    // 3. Fallback sur seuil journalier par défaut
    const fallbackThresholdSeconds = (parseFloat(config.daily_threshold) || 8) * 3600
    return {
      ...this.calculateOvertimeFromThreshold(
        totalWorkedSeconds,
        fallbackThresholdSeconds,
        calculConfig,
        dateStr,
        'settings_default'
      ),
      plancherTaux,
      appliedSchedule: null,
      plafondJournalier: plafond,
      depassementPlafond,
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // 📅 CALCUL HEBDOMADAIRE — la faille n°1
  //
  //   MESURE EN PRODUCTION AVANT ÉCRITURE :
  //     273 semaines · 99 dépassent le seuil · 416,9 h au-delà
  //     dont 159,2 h déjà payées au journalier
  //     → 355,5 h JAMAIS payées · 6 employés sur 12 concernés
  //
  //   ⚠️ LE PIÈGE EST LE DOUBLE COMPTAGE.
  //   Une heure au-delà de 8 h dans la journée est DÉJÀ une heure
  //   supplémentaire. Si elle tombe en plus dans une semaine de 50 h, elle ne
  //   doit pas être payée une seconde fois. D'où :
  //
  //       ajout = max(0,  dépassement hebdo  −  heures sup. déjà comptées)
  //
  //   Sans cette soustraction, une semaine de 5 × 12 h (60 h) serait payée
  //   40 h de heures sup au lieu de 20 — le double de ce qui est dû.
  // ═════════════════════════════════════════════════════════════════════════
  static calculateOvertimeForEmployeeWeek({
    jours = [],
    overtimeSettings = null,
    schedule = null,
  } = {}) {
    const config = { ...this.getDefaultOvertimeSettings(), ...(overtimeSettings || {}) }

    const resultatVide = {
      heuresTravaillees: 0,
      heuresSuppJournalieres: 0,
      heuresSuppHebdo: 0,
      heuresSuppTotales: 0,
      seuilHebdoSecondes: 0,
      depassementHebdoSecondes: 0,
      joursDetail: [],
      seuilSource: 'settings',
    }

    if (!Array.isArray(jours) || jours.length === 0) return resultatVide

    let totalTravaille = 0
    let totalJournalier = 0
    const detail = []

    for (const jour of jours) {
      const secondes = Math.max(0, Number(jour?.totalWorkedSeconds) || 0)
      const dateObj = jour?.dateStr ? new Date(`${jour.dateStr}T12:00:00`) : new Date()
      const calcJour = this.calculateOvertimeWithSchedule(
        secondes,
        jour?.schedule !== undefined ? jour.schedule : schedule,
        config,
        dateObj,
      )
      totalTravaille += secondes
      totalJournalier += calcJour.totalOvertimeSeconds
      detail.push({
        dateStr: jour?.dateStr ?? null,
        totalWorkedSeconds: secondes,
        heuresSuppJour: calcJour.totalOvertimeSeconds,
        avertissement: calcJour.avertissement ?? null,
      })
    }

    //  Le seuil hebdomadaire est une valeur en HEURES, pas en secondes.
    const seuilHeures = Number.parseFloat(config.weekly_threshold)
    const seuilSecondes = Number.isFinite(seuilHeures) && seuilHeures > 0
      ? seuilHeures * 3600
      : (Number.parseFloat(config.daily_threshold) || 8) * 3600
        * (jours.length || 5)

    const depassementBrut = Math.max(0, totalTravaille - seuilSecondes)
    //  🛡️ ANTI-DOUBLE-COMPTAGE — la ligne qui compte le plus.
    const complementHebdo = Math.max(0, depassementBrut - totalJournalier)

    return {
      heuresTravaillees: totalTravaille,
      heuresSuppJournalieres: totalJournalier,
      heuresSuppHebdo: complementHebdo,
      heuresSuppTotales: totalJournalier + complementHebdo,
      seuilHebdoSecondes: seuilSecondes,
      depassementHebdoSecondes: depassementBrut,
      joursDetail: detail,
      seuilSource: 'weekly_threshold',
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // ⚖️ COHÉRENCE DES RÉGLAGES — la faille n°2
  //
  //   DEUX champs décrivent le même seuil :
  //     daily_threshold_major      = « les heures majorées commencent à 10 h »
  //     overtime_major_after_hours = « 2 h APRÈS le seuil » → 8 + 2 = 10 h
  //
  //   Ils sont d'accord par coïncidence. Seul le SECOND est lu. Modifier le
  //   premier ne change RIEN — et rien ne le disait.
  //
  //   Cette fonction ne modifie aucun réglage : elle REND la liste des
  //   incohérences, pour que l'écran puisse les afficher.
  // ═════════════════════════════════════════════════════════════════════════
  static verifierCoherenceSeuils(overtimeSettings) {
    if (!overtimeSettings) {
      return [{
        code: 'aucun_reglage',
        message:
          'Aucun réglage d\'heures supplémentaires pour cette entreprise : le calcul '
          + 'utilise des valeurs par défaut que personne n\'a choisies.',
      }]
    }

    const config = { ...this.getDefaultOvertimeSettings(), ...overtimeSettings }
    const ecarts = []

    const seuilJour = Number.parseFloat(config.daily_threshold) || 8
    const seuilMajeurDeclare = Number.parseFloat(config.daily_threshold_major)
    const majeurApres = Number.parseFloat(config.overtime_major_after_hours) || 2
    const seuilMajeurApplique = seuilJour + majeurApres

    if (Number.isFinite(seuilMajeurDeclare)
        && Math.abs(seuilMajeurDeclare - seuilMajeurApplique) > 0.01) {
      ecarts.push({
        code: 'seuil_majore_contradictoire',
        message:
          `Le seuil majoré déclaré est ${seuilMajeurDeclare} h, mais le calcul `
          + `applique ${seuilMajeurApplique} h (${seuilJour} h + ${majeurApres} h). `
          + `Modifier le premier ne change rien : c'est le second qui agit.`,
        declare: seuilMajeurDeclare,
        applique: seuilMajeurApplique,
      })
    }

    const tauxNormal = Number.parseFloat(config.rate_normal)
    const tauxMajore = Number.parseFloat(config.rate_major)
    if (Number.isFinite(tauxNormal) && Number.isFinite(tauxMajore)
        && tauxMajore <= tauxNormal) {
      ecarts.push({
        code: 'taux_majore_non_majore',
        message:
          `Le taux majoré (${tauxMajore} %) n'est pas supérieur au taux normal `
          + `(${tauxNormal} %) : une heure au-delà de ${seuilMajeurApplique} h est `
          + `payée comme une heure au-delà de ${seuilJour} h.`,
        taux_normal: tauxNormal,
        taux_majore: tauxMajore,
      })
    }

    return ecarts
  }
}

export default FeatureService