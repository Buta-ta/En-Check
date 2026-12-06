// src/pages/Abonnements.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 💳 ABONNEMENTS — là où un super-admin active une option payante
//
// POURQUOI CET ÉCRAN EXISTE
// ────────────────────────────────────────────────────────────────────────────
//   Une fonctionnalité payante exige DEUX choses (règle du 24/10) :
//     1. le module activé sur la fiche entreprise  → écran « Entreprises »
//     2. l'option présente dans l'abonnement       → ÉCRAN QUI N'EXISTAIT PAS
//
//   `FeatureService.toggleFeature()` et `changePlan()` existaient déjà dans le
//   service… mais AUCUN écran ne les appelait. Résultat mesuré : deux
//   entreprises avaient leur module activé et se retrouvaient devant un écran
//   fermé, sans qu'aucun bouton ne permette de corriger.
//
//   ⚠️ C'est exactement le défaut relevé : « où un superadmin peut activer
//   l'abonnement ? ». Réponse honnête : nulle part.
//
// CE QUE CET ÉCRAN FAIT
// ────────────────────────────────────────────────────────────────────────────
//   Pour chaque entreprise : le plan, les options souscrites, les modules
//   réellement activés sur la fiche, et un interrupteur par option.
//
//   Il montre AUSSI la conséquence : une option cochée sans module actif ne
//   donne aucun accès (et inversement). Le super-admin voit donc les DEUX
//   colonnes côte à côte au lieu de deviner.
//
// ⚠️ CE QU'IL NE FAIT PAS
//   Il ne modifie PAS les modules de l'entreprise : cette décision se prend
//   dans « Entreprises ». Deux écrans qui écrivent la même chose finiraient
//   par se contredire.
// ═══════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, Check, CreditCard, Loader2, RefreshCw, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { FEATURES } from '../services/featureService'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import PageHeader from '../components/PageHeader'
import PageCulturalBand from '../components/PageCulturalBand'
import './Abonnements.css'

//  Les options qu'un super-admin peut vendre, avec leur nom lisible et le
//  module qui doit être activé EN FACE. Si le module est absent, cocher
//  l'option ne donnera rien : l'écran le montre au lieu de le taire.
const OPTIONS_VENDABLES = [
  { code: FEATURES.HEURES_SUPPLEMENTAIRES, label: 'Heures supplémentaires', module: 'module_heures_supplementaires' },
  { code: FEATURES.FICHES_PAIE, label: 'Fiches de paie', module: 'module_fiches_paie' },
  { code: FEATURES.GESTION_CONGES, label: 'Gestion des congés', module: 'module_conges' },
  { code: FEATURES.ESPACE_EMPLOYE, label: 'Espace employé', module: 'module_espace_employe' },
  { code: FEATURES.GESTION_TACHES, label: 'Tâches et équipes', module: 'module_taches' },
  { code: FEATURES.PHOTO_POINTAGE, label: 'Photo au pointage', module: 'module_photo_pointage' },
  { code: FEATURES.MODIFICATION_POINTAGES, label: 'Modification des pointages', module: 'module_modification_pointages' },
  { code: FEATURES.PREDICTIONS, label: 'Prédictions', module: 'module_predictions' },
]

const PLANS = [
  { code: 'gratuit', label: 'Gratuit' },
  { code: 'pro', label: 'Pro' },
  { code: 'entreprise', label: 'Entreprise' },
]

//  Les plans qui incluent une option SANS qu'elle soit dans `features_actives`.
//  ⚠️ Doit rester aligné sur PLANS_CONFIG de featureService.js : si les deux
//  divergent, l'écran ment sur ce qui est réellement accordé.
const FEATURES_DU_PLAN = {
  gratuit: [],
  pro: [
    FEATURES.MODIFICATION_POINTAGES,
    FEATURES.MULTI_ENTREPRISES,
    FEATURES.HEURES_SUPPLEMENTAIRES,
  ],
  //  ⚠️ Copie EXACTE de PLANS_CONFIG.entreprise de featureService.js.
  //  Le test `abonnementsEcran` compare les deux et tombe s'ils divergent :
  //  il a trouvé 3 options inventées ici (GESTION_TACHES, GESTION_EQUIPES,
  //  PREDICTIONS) que le plan « entreprise » n'accorde PAS dans le service.
  //  Un écran qui affiche « inclus » pour une option refusée par le service
  //  est exactement le mensonge qu'on corrige dans cette série.
  entreprise: [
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
}

export default function Abonnements() {
  const navigate = useNavigate()
  const [admin, setAdmin] = useState(null)
  const [entreprises, setEntreprises] = useState([])
  const [abonnements, setAbonnements] = useState({})
  const [chargement, setChargement] = useState(true)
  const [enCours, setEnCours] = useState(null) // `${entrepriseId}:${code}`
  const [erreur, setErreur] = useState('')
  const [avis, setAvis] = useState('')

  useEffect(() => {
    const brut = localStorage.getItem('admin')
    if (!brut) {
      navigate('/login')
      return
    }
    setAdmin(JSON.parse(brut))
  }, [navigate])

  const charger = useCallback(async () => {
    setChargement(true)
    setErreur('')
    try {
      const { data: ents, error: e1 } = await supabase
        .from('enterprises')
        .select('id, name, module_heures_supplementaires, module_fiches_paie, '
          + 'module_conges, module_espace_employe, module_taches, '
          + 'module_photo_pointage, module_modification_pointages, module_predictions')
        .order('name')
      if (e1) throw e1

      const { data: abs, error: e2 } = await supabase
        .from('abonnements')
        .select('enterprise_id, plan, features_actives, date_activation, date_expiration')
      if (e2) throw e2

      const parEntreprise = {}
      ;(abs || []).forEach((a) => {
        if (a.enterprise_id) parEntreprise[a.enterprise_id] = a
      })

      setEntreprises(ents || [])
      setAbonnements(parEntreprise)
    } catch (e) {
      setErreur(e.message || 'Le chargement a échoué.')
    } finally {
      setChargement(false)
    }
  }, [])

  useEffect(() => {
    if (admin) charger()
  }, [admin, charger])

  //  Une option est-elle réellement accordée ? Il faut l'option ET le module.
  function etatOption(entreprise, abonnement, option) {
    const features = abonnement?.features_actives || []
    const dansOption = features.includes(option.code)
    const dansPlan = (FEATURES_DU_PLAN[abonnement?.plan] || []).includes(option.code)
    const moduleActif = entreprise[option.module] === true
    const dansAbonnement = dansOption || dansPlan
    return {
      dansOption,
      dansPlan,
      moduleActif,
      accordee: dansAbonnement && moduleActif,
    }
  }

  async function basculer(entreprise, option, actuelle) {
    const cle = `${entreprise.id}:${option.code}`
    setEnCours(cle)
    setErreur('')
    try {
      const abonnement = abonnements[entreprise.id]
      const features = [...(abonnement?.features_actives || [])]
      const index = features.indexOf(option.code)

      if (actuelle && index >= 0) features.splice(index, 1)
      if (!actuelle && index === -1) features.push(option.code)

      if (abonnement) {
        const { error } = await supabase
          .from('abonnements')
          .update({ features_actives: features, updated_at: new Date().toISOString() })
          .eq('enterprise_id', entreprise.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('abonnements').insert({
          enterprise_id: entreprise.id,
          plan: 'gratuit',
          features_actives: features,
          date_activation: new Date().toISOString().split('T')[0],
        })
        if (error) throw error
      }

      setAvis(
        `${option.label} ${actuelle ? 'retirée de' : 'ajoutée à'} ${entreprise.name}.`
      )
      await charger()
    } catch (e) {
      setErreur(e.message || 'L’enregistrement a échoué.')
    } finally {
      setEnCours(null)
    }
  }

  async function changerPlan(entreprise, plan) {
    setEnCours(`${entreprise.id}:plan`)
    setErreur('')
    try {
      const existant = abonnements[entreprise.id]
      const charge = {
        enterprise_id: entreprise.id,
        plan,
        date_activation:
          existant?.date_activation || new Date().toISOString().split('T')[0],
        updated_at: new Date().toISOString(),
      }
      if (existant) {
        const { error } = await supabase
          .from('abonnements')
          .update(charge)
          .eq('enterprise_id', entreprise.id)
        if (error) throw error
      } else {
        const { error } = await supabase.from('abonnements').insert({
          ...charge,
          features_actives: [],
        })
        if (error) throw error
      }
      setAvis(`Plan de ${entreprise.name} : « ${plan} ».`)
      await charger()
    } catch (e) {
      setErreur(e.message || 'Le changement de plan a échoué.')
    } finally {
      setEnCours(null)
    }
  }

  const sectionsNav = useMemo(
    () => (admin ? sectionsNavAdmin({ admin, moduleActif: () => true }) : []),
    [admin]
  )

  return (
    <CoqueAdmin
      sidebar={
        <SidebarUnique
          sections={sectionsNav}
          nomAdmin={admin?.first_name || 'Admin'}
          initialeAdmin={(admin?.first_name || 'A').charAt(0).toUpperCase()}
          surDeconnexion={() => {
            localStorage.removeItem('admin')
            navigate('/login')
          }}
        />
      }
    >
      <div className="ab-page">
        <PageHeader title="Abonnements" />
        <PageCulturalBand pathname="/abonnements" />
        <main className="ab-main">
          <p className="ab-intro">
            Une fonctionnalité payante exige <strong>deux</strong> choses : le
            module activé sur la fiche de l’entreprise, <strong>et</strong>{' '}
            l’option dans son abonnement. Cet écran gère le second.
          </p>

          {erreur && (
            <p className="ab-erreur" role="alert">
              {erreur}
            </p>
          )}
          {avis && (
            <p className="ab-avis" role="status">
              {avis}
            </p>
          )}

          {chargement ? (
            <p className="ab-chargement">
              <Loader2 size={16} className="ab-tourne" /> Chargement…
            </p>
          ) : (
            <>
              <div className="ab-barre">
                <span>{entreprises.length} entreprise(s)</span>
                <button onClick={charger} className="ab-recharger" type="button">
                  <RefreshCw size={14} /> Recharger
                </button>
              </div>

              {entreprises.map((entreprise) => {
                const abonnement = abonnements[entreprise.id]
                return (
                  <section key={entreprise.id} className="ab-carte">
                    <header className="ab-entete">
                      <Building2 size={18} aria-hidden="true" />
                      <h2>{entreprise.name}</h2>
                      {!abonnement && (
                        <span className="ab-badge ab-badge-alerte">
                          aucun abonnement
                        </span>
                      )}
                    </header>

                    <div className="ab-plan">
                      <label htmlFor={`plan-${entreprise.id}`}>
                        <CreditCard size={14} aria-hidden="true" /> Plan
                      </label>
                      <select
                        id={`plan-${entreprise.id}`}
                        value={abonnement?.plan || 'gratuit'}
                        disabled={enCours === `${entreprise.id}:plan`}
                        onChange={(e) => changerPlan(entreprise, e.target.value)}
                      >
                        {PLANS.map((p) => (
                          <option key={p.code} value={p.code}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <table className="ab-options">
                      <thead>
                        <tr>
                          <th>Option</th>
                          <th>Abonnement</th>
                          <th>Module</th>
                          <th>Accès</th>
                        </tr>
                      </thead>
                      <tbody>
                        {OPTIONS_VENDABLES.map((option) => {
                          const etat = etatOption(entreprise, abonnement, option)
                          const occupe = enCours === `${entreprise.id}:${option.code}`
                          return (
                            <tr key={option.code}>
                              <td>{option.label}</td>
                              <td>
                                <button
                                  type="button"
                                  className={`ab-bascule ${etat.dansOption ? 'ab-on' : ''}`}
                                  disabled={occupe || etat.dansPlan}
                                  title={
                                    etat.dansPlan
                                      ? 'Inclus dans le plan : il faut changer de plan pour le retirer.'
                                      : etat.dansOption
                                        ? 'Retirer cette option'
                                        : 'Ajouter cette option'
                                  }
                                  onClick={() => basculer(entreprise, option, etat.dansOption)}
                                >
                                  {occupe ? (
                                    <Loader2 size={12} className="ab-tourne" />
                                  ) : etat.dansOption ? (
                                    <Check size={12} />
                                  ) : (
                                    <X size={12} />
                                  )}
                                  {etat.dansPlan ? 'inclus' : etat.dansOption ? 'oui' : 'non'}
                                </button>
                              </td>
                              <td>
                                {etat.moduleActif ? (
                                  <span className="ab-oui">activé</span>
                                ) : (
                                  <span className="ab-non">absent</span>
                                )}
                              </td>
                              <td>
                                {etat.accordee ? (
                                  <span className="ab-oui">ouvert</span>
                                ) : (
                                  <span className="ab-non">fermé</span>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>

                    {/*  Le cas qui a coûté deux entreprises : l'option ET le
                        module, mais un seul des deux. On le dit ici plutôt que
                        de laisser l'utilisateur découvrir un écran fermé. */}
                    {OPTIONS_VENDABLES.some((o) => {
                      const e = etatOption(entreprise, abonnement, o)
                      return (e.dansOption || e.dansPlan) !== e.moduleActif
                    }) && (
                      <p className="ab-desaccord">
                        <strong>Attention :</strong> une option et son module ne
                        sont pas accordés pareil. Seul un accès « ouvert » dans
                        la dernière colonne donne réellement la fonctionnalité.
                      </p>
                    )}
                  </section>
                )
              })}
            </>
          )}
        </main>
      </div>
    </CoqueAdmin>
  )
}
