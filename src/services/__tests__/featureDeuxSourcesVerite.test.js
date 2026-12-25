// src/services/__tests__/featureDeuxSourcesVerite.test.js
// ═══════════════════════════════════════════════════════════════════════════
// 🔐 DEUX SOURCES DE VÉRITÉ POUR UNE MÊME OPTION — laquelle gagne ?
//
// LE PROBLÈME, MESURÉ EN PRODUCTION
// ────────────────────────────────────────────────────────────────────────────
//   Une fonctionnalité payante peut être déclarée à DEUX endroits :
//     • `enterprises.module_heures_supplementaires`  (fiche entreprise)
//     • `abonnements.features_actives`               (abonnement)
//
//   Le code s'arrêtait à la PREMIÈRE qui dit « oui » :
//
//       if (moduleMapping[featureCode] === true) return true   // ← stop
//       const { data: abonnement } = ...                       // jamais atteint
//
//   Résultat mesuré sur les trois entreprises qui pointent :
//
//     entreprise    module_heures_sup    abonnement        écran ouvert ?
//     ff74f1bd      false               aucun             non
//     586d6be9      TRUE                aucun             OUI  ← non payé
//     69d9f838      TRUE                gratuit, []       OUI  ← non payé
//
//   Deux entreprises sur trois utilisaient une option payante sans l'avoir.
//
// LA RÈGLE RETENUE : IL FAUT LES DEUX
// ────────────────────────────────────────────────────────────────────────────
//   Un module activé ne suffit pas ; un abonnement souscrit ne suffit pas non
//   plus. Les deux doivent être vrais. C'est la seule règle sans zone grise.
//
// ⚠️ UNE EXCEPTION QUI COMPTE : LE PASSÉ
//   Couper l'accès ne détruit aucune donnée, mais ça ferme un écran que deux
//   entreprises utilisent aujourd'hui. On ne le fait donc pas en silence :
//   `diagnosticFeature()` dit exactement POURQUOI une fonctionnalité est
//   refusée, pour que l'écran puisse afficher un message utile au lieu d'un
//   écran vide.
// ═══════════════════════════════════════════════════════════════════════════

import { describe, it, expect, vi, beforeEach } from 'vitest'

//  Le décor : on pilote `db()` pour rendre ce que rendrait Supabase.
const etat = {
  enterprise: null,
  abonnement: null,
  erreurEnterprise: null,
  erreurAbonnement: null,
}

const chaine = (resultat) => {
  const objet = {
    select: () => objet,
    eq: () => objet,
    single: () => Promise.resolve(resultat),
  }
  return objet
}

vi.mock('../../lib/db', () => ({
  db: () => ({
    from: (table) => {
      if (table === 'enterprises') {
        if (etat.erreurEnterprise) return chaine({ data: null, error: etat.erreurEnterprise })
        return chaine({ data: etat.enterprise, error: null })
      }
      if (table === 'abonnements') {
        if (etat.erreurAbonnement) return chaine({ data: null, error: etat.erreurAbonnement })
        return chaine({ data: etat.abonnement, error: null })
      }
      return chaine({ data: null, error: null })
    },
  }),
}))
vi.mock('../../lib/supabase', () => ({ supabase: {}, supabaseEmployee: {} }))

//  ⚠️ NÉCESSAIRE : `hasFeature` lit `localStorage.getItem('admin')` pour savoir
//  si l'appelant est super_admin. Sans ce décor, l'appel LÈVE, le `catch`
//  renvoie false, et TOUS les tests de refus passent — pour la mauvaise raison.
//  Un test vert par exception est un test qui ne prouve rien.
globalThis.localStorage = {
  _d: {},
  getItem(k) { return this._d[k] ?? null },
  setItem(k, v) { this._d[k] = String(v) },
  removeItem(k) { delete this._d[k] },
  clear() { this._d = {} },
}

const { default: FeatureService, FEATURES } = await import('../featureService.js')

const FEATURE = FEATURES.HEURES_SUPPLEMENTAIRES

/** Fiche entreprise minimale : tous les modules à false sauf ceux demandés. */
const entreprise = (modules = {}) => ({
  module_modification_pointages: false,
  module_planning: false,
  module_retards: false,
  module_heures_supplementaires: false,
  module_photo_pointage: false,
  module_conges: false,
  module_rapports_avances: false,
  module_espace_employe: false,
  module_geolocalisation: false,
  module_reconnaissance_faciale: false,
  module_carte_temps_reel: false,
  module_fiches_paie: false,
  module_taches: false,
  module_predictions: false,
  ...modules,
})

const abonnement = (plan, features = [], expiration = null) => ({
  plan,
  features_actives: features,
  date_expiration: expiration,
})

beforeEach(() => {
  //  Rôle d'entreprise, pas super_admin : sinon hasFeature court-circuite tout.
  globalThis.localStorage.setItem('admin', JSON.stringify({ role: 'admin' }))
  etat.enterprise = null
  etat.abonnement = null
  etat.erreurEnterprise = null
  etat.erreurAbonnement = null
})

// ═══════════════════════════════════════════════════════════════════════════
// 1. LA RÈGLE « LES DEUX »
// ═══════════════════════════════════════════════════════════════════════════
describe('la règle « les deux doivent être vrais »', () => {
  it('REFUSE quand seul le module est activé (entreprise 586d6be9)', async () => {
    //  Cas réel : module à true, AUCUN abonnement.
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.abonnement = null
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(false)
  })

  it('REFUSE quand seul l’abonnement est souscrit', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: false })
    etat.abonnement = abonnement('pro', ['heures_supplementaires'])
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(false)
  })

  it('REFUSE quand l’abonnement est « gratuit » avec zéro option (entreprise 69d9f838)', async () => {
    //  Cas réel : module à true, plan gratuit, features_actives vide.
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.abonnement = abonnement('gratuit', [])
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(false)
  })

  it('ACCORDE quand les deux sont vrais', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.abonnement = abonnement('pro', ['heures_supplementaires'])
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(true)
  })

  it('ACCORDE quand le module est vrai et le plan inclut l’option', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.abonnement = abonnement('entreprise', ['heures_supplementaires'])
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(true)
  })

  it('REFUSE quand aucun des deux ne dit oui (entreprise ff74f1bd)', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: false })
    etat.abonnement = abonnement('gratuit', [])
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(false)
  })

  it('s’applique aussi à hasFeatureForEmployee', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.abonnement = null
    expect(await FeatureService.hasFeatureForEmployee('e1', FEATURE)).toBe(false)

    etat.abonnement = abonnement('pro', ['heures_supplementaires'])
    expect(await FeatureService.hasFeatureForEmployee('e1', FEATURE)).toBe(true)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 2. LES CAS LIMITES QUI POURRAIENT OUVRIR UNE PORTE
// ═══════════════════════════════════════════════════════════════════════════
describe('les cas limites refusent tous', () => {
  it('refuse un abonnement expiré', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.abonnement = abonnement('pro', ['heures_supplementaires'], '2020-01-01')
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(false)
  })

  it('accepte un abonnement non expiré', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.abonnement = abonnement('pro', ['heures_supplementaires'], '2099-01-01')
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(true)
  })

  it('refuse quand la fiche entreprise est introuvable', async () => {
    etat.enterprise = null
    etat.abonnement = abonnement('pro', ['heures_supplementaires'])
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(false)
  })

  it('refuse quand la lecture de l’entreprise échoue', async () => {
    etat.erreurEnterprise = { message: 'panne' }
    etat.abonnement = abonnement('pro', ['heures_supplementaires'])
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(false)
  })

  it('refuse quand la lecture de l’abonnement échoue', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.erreurAbonnement = { message: 'panne' }
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(false)
  })

  it('refuse une valeur de module non booléenne', async () => {
    //  `moduleMapping[x] === true` exige un vrai booléen : ni "true" ni 1.
    etat.enterprise = entreprise({ module_heures_supplementaires: 'true' })
    etat.abonnement = abonnement('pro', ['heures_supplementaires'])
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(false)
  })

  it('refuse une fonctionnalité inconnue', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.abonnement = abonnement('pro', ['heures_supplementaires'])
    expect(await FeatureService.hasFeature('e1', 'fonctionnalite_inexistante')).toBe(false)
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 3. LE DIAGNOSTIC — pour ne pas casser un écran en silence
// ═══════════════════════════════════════════════════════════════════════════
describe('le diagnostic explique le refus', () => {
  it('dit que seul le module est activé', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.abonnement = null
    const d = await FeatureService.diagnosticFeature('e1', FEATURE)
    expect(d.accordee).toBe(false)
    expect(d.raison).toBe('module_seul')
    expect(d.message).toContain('abonnement')
  })

  it('dit que seul l’abonnement est souscrit', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: false })
    etat.abonnement = abonnement('pro', ['heures_supplementaires'])
    const d = await FeatureService.diagnosticFeature('e1', FEATURE)
    expect(d.raison).toBe('abonnement_seul')
    expect(d.message).toContain('module')
  })

  it('dit que rien n’est activé', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: false })
    etat.abonnement = abonnement('gratuit', [])
    const d = await FeatureService.diagnosticFeature('e1', FEATURE)
    expect(d.raison).toBe('aucune_source')
  })

  it('dit que l’abonnement est expiré', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.abonnement = abonnement('pro', ['heures_supplementaires'], '2020-01-01')
    const d = await FeatureService.diagnosticFeature('e1', FEATURE)
    expect(d.raison).toBe('abonnement_expire')
  })

  it('dit que tout est en ordre', async () => {
    etat.enterprise = entreprise({ module_heures_supplementaires: true })
    etat.abonnement = abonnement('pro', ['heures_supplementaires'])
    const d = await FeatureService.diagnosticFeature('e1', FEATURE)
    expect(d.accordee).toBe(true)
    expect(d.raison).toBe('accordee')
  })
})

// ═══════════════════════════════════════════════════════════════════════════
// 4. NON-RÉGRESSION — les fonctionnalités qui marchaient marchent encore
// ═══════════════════════════════════════════════════════════════════════════
describe('non-régression', () => {
  it('le super_admin garde un accès total (comportement voulu)', async () => {
    globalThis.localStorage.setItem('admin', JSON.stringify({ role: 'super_admin' }))
    etat.enterprise = null
    etat.abonnement = null
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(true)
  })

  it('une autre fonctionnalité n’est pas affectée', async () => {
    etat.enterprise = entreprise({ module_modification_pointages: true })
    etat.abonnement = abonnement('pro', ['modification_pointages'])
    expect(await FeatureService.hasFeature('e1', FEATURES.MODIFICATION_POINTAGES)).toBe(true)
  })

  it('sépare l’option Équipes de Tâches tout en partageant module_taches', async () => {
    etat.enterprise = entreprise({ module_taches: true })
    etat.abonnement = abonnement('gratuit', ['gestion_equipes'])
    expect(await FeatureService.hasFeature('e1', FEATURES.GESTION_EQUIPES)).toBe(true)
    expect(await FeatureService.hasFeature('e1', FEATURES.GESTION_TACHES)).toBe(false)

    etat.abonnement = abonnement('gratuit', ['gestion_taches'])
    expect(await FeatureService.hasFeature('e1', FEATURES.GESTION_EQUIPES)).toBe(false)
    expect(await FeatureService.hasFeature('e1', FEATURES.GESTION_TACHES)).toBe(true)

    etat.enterprise = entreprise({ module_taches: false })
    expect(await FeatureService.hasFeature('e1', FEATURES.GESTION_EQUIPES)).toBe(false)
    expect(await FeatureService.hasFeature('e1', FEATURES.GESTION_TACHES)).toBe(false)
  })

  it('chaque fonctionnalité a son propre module (pas de fuite entre elles)', async () => {
    etat.enterprise = entreprise({ module_fiches_paie: true })
    etat.abonnement = abonnement('pro', ['fiches_paie'])
    expect(await FeatureService.hasFeature('e1', FEATURES.FICHES_PAIE)).toBe(true)
    expect(await FeatureService.hasFeature('e1', FEATURE)).toBe(false)
  })
})
