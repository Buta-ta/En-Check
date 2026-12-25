// Vue commerciale intégrée au registre Entreprises. Aucun module n'est écrit ici.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Building2, Check, ChevronDown, ChevronUp, CreditCard, Loader2, RefreshCw, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { FEATURES, PLANS_CONFIG } from '../services/featureService'
import './Abonnements.css'

const OPTIONS_VENDABLES = [
  { code: FEATURES.HEURES_SUPPLEMENTAIRES, label: 'Heures supplémentaires', module: 'module_heures_supplementaires' },
  { code: FEATURES.FICHES_PAIE, label: 'Fiches de paie', module: 'module_fiches_paie' },
  { code: FEATURES.GESTION_CONGES, label: 'Gestion des congés', module: 'module_conges' },
  { code: FEATURES.ESPACE_EMPLOYE, label: 'Espace employé', module: 'module_espace_employe' },
  // Une même case module entreprise, deux droits d’abonnement indépendants.
  { code: FEATURES.GESTION_EQUIPES, label: 'Équipes', module: 'module_taches' },
  { code: FEATURES.GESTION_TACHES, label: 'Tâches', module: 'module_taches' },
  { code: FEATURES.PHOTO_POINTAGE, label: 'Photo au pointage', module: 'module_photo_pointage' },
  { code: FEATURES.MODIFICATION_POINTAGES, label: 'Modification des pointages', module: 'module_modification_pointages' },
  { code: FEATURES.PREDICTIONS, label: 'Prédictions', module: 'module_predictions' },
]
const PLANS = [
  { code: 'gratuit', label: 'Gratuit' },
  { code: 'pro', label: 'Pro' },
  { code: 'entreprise', label: 'Entreprise' },
]

// Mêmes règles que FeatureService : une option, son module et une date valide.
export function etatOption(entreprise, abonnement, option, maintenant = new Date()) {
  const dansOption = Array.isArray(abonnement?.features_actives) && abonnement.features_actives.includes(option.code)
  const dansPlan = (PLANS_CONFIG[abonnement?.plan]?.features || []).includes(option.code)
  const moduleActif = entreprise[option.module] === true
  const expire = Boolean(abonnement?.date_expiration && new Date(abonnement.date_expiration) < maintenant)
  return { dansOption, dansPlan, moduleActif, expire, accordee: Boolean(abonnement) && !expire && (dansOption || dansPlan) && moduleActif }
}

const cleReplis = (adminId) => `encheck.abonnements.replis.${adminId || 'local'}`
function lireReplis(adminId) {
  try {
    const valeur = JSON.parse(localStorage.getItem(cleReplis(adminId)) || '{}')
    if (!valeur || typeof valeur !== 'object' || Array.isArray(valeur)) return {}
    return Object.fromEntries(Object.entries(valeur).filter(([, ouvert]) => typeof ouvert === 'boolean'))
  } catch { return {} }
}

export default function Abonnements({ entrepriseInitiale = '', onBusyChange, adminId }) {
  const [entreprises, setEntreprises] = useState([])
  const [abonnements, setAbonnements] = useState({})
  const [selection, setSelection] = useState(entrepriseInitiale)
  const [chargement, setChargement] = useState(true)
  const [enCours, setEnCours] = useState(null)
  const [erreur, setErreur] = useState('')
  const [avis, setAvis] = useState('')
  const [replis, setReplis] = useState(() => lireReplis(adminId))
  const verrou = useRef(false)

  const charger = useCallback(async () => {
    setChargement(true)
    setErreur('')
    try {
      const { data: ents, error: e1 } = await supabase
        .from('enterprises')
        .select('id, name, is_active, module_heures_supplementaires, module_fiches_paie, '
          + 'module_conges, module_espace_employe, module_taches, '
          + 'module_photo_pointage, module_modification_pointages, module_predictions')
        .order('name')
      if (e1) throw e1
      const { data: abs, error: e2 } = await supabase
        .from('abonnements')
        .select('enterprise_id, plan, features_actives, date_activation, date_expiration')
      if (e2) throw e2
      const parEntreprise = {}
      ;(abs || []).forEach((a) => { if (a.enterprise_id) parEntreprise[a.enterprise_id] = a })
      setEntreprises(ents || [])
      setAbonnements(parEntreprise)
      return true
    } catch (e) {
      setErreur(e.message || 'Le chargement a échoué.')
      return false
    } finally {
      setChargement(false)
    }
  }, [])

  useEffect(() => { charger() }, [charger])
  useEffect(() => {
    try { localStorage.setItem(cleReplis(adminId), JSON.stringify(replis)) } catch { /* La page reste utilisable sans stockage. */ }
  }, [adminId, replis])
  useEffect(() => { setSelection(entrepriseInitiale) }, [entrepriseInitiale])
  const visibles = useMemo(() => selection ? entreprises.filter((e) => e.id === selection) : entreprises, [entreprises, selection])

  async function enregistrer(entreprise, cle, preparation, succes) {
    if (verrou.current) return
    verrou.current = true
    onBusyChange?.(true)
    setEnCours(`${entreprise.id}:${cle}`)
    setErreur('')
    setAvis('')
    try {
      const existant = abonnements[entreprise.id]
      const charge = preparation(existant)
      const requete = existant
        ? supabase.from('abonnements').update({ ...charge, updated_at: new Date().toISOString() }).eq('enterprise_id', entreprise.id)
        : supabase.from('abonnements').insert({
          enterprise_id: entreprise.id, plan: 'gratuit', features_actives: [],
          date_activation: new Date().toISOString().split('T')[0], ...charge,
        })
      const { data, error } = await requete.select('enterprise_id').maybeSingle()
      if (error) throw error
      if (!data) throw new Error('L’abonnement n’a pas été enregistré. Vérifiez les droits puis réessayez.')
      if (await charger()) setAvis(succes)
    } catch (e) {
      setErreur(e.message || 'L’enregistrement a échoué.')
    } finally {
      verrou.current = false
      onBusyChange?.(false)
      setEnCours(null)
    }
  }

  function basculer(entreprise, option, actuelle) {
    return enregistrer(entreprise, option.code, (existant) => {
      if (existant?.features_actives != null && !Array.isArray(existant.features_actives)) {
        throw new Error('Les options enregistrées ont un format inattendu. Aucune modification n’a été faite.')
      }
      const features = [...(existant?.features_actives || [])]
      const index = features.indexOf(option.code)
      if (actuelle && index >= 0) features.splice(index, 1)
      if (!actuelle && index === -1) features.push(option.code)
      return { features_actives: features }
    }, `${option.label} ${actuelle ? 'retirée de' : 'ajoutée à'} ${entreprise.name}.${actuelle && etatOption(entreprise, abonnements[entreprise.id], option).dansPlan ? ' Elle reste incluse dans le plan.' : ''}`)
  }

  function changerPlan(entreprise, plan) {
    return enregistrer(entreprise, 'plan', () => ({ plan }), `Plan de ${entreprise.name} : « ${plan} ».`)
  }

  return (
    <section className="ab-main" aria-labelledby="ab-titre">
      <header className="ab-intro">
        <div><h2 id="ab-titre">Abonnements et accès</h2>
          <p>Une option payante est accessible si elle figure dans l’abonnement et si son module est activé dans la fiche entreprise. Un abonnement expiré ferme l’accès.</p>
          <p>La licence de la fiche et le plan d’abonnement sont deux informations distinctes.</p>
          <p>Les contrats restent dans le socle RH. Équipes et Tâches ont des droits d’abonnement distincts, mais partagent le module de l’entreprise.</p>
        </div>
      </header>
      {erreur && <p className="ab-erreur" role="alert">{erreur}</p>}
      {avis && <p className="ab-avis" role="status">{avis}</p>}
      <div className="ab-barre">
        <label htmlFor="ab-entreprise">Entreprise
          <select id="ab-entreprise" value={selection} onChange={(e) => setSelection(e.target.value)} disabled={Boolean(enCours) || chargement}>
            <option value="">Toutes les entreprises</option>
            {entreprises.map((e) => <option key={e.id} value={e.id}>{e.name}{e.is_active === false ? ' (inactive)' : ''}</option>)}
          </select>
        </label>
        <button onClick={charger} className="ab-recharger" type="button" disabled={Boolean(enCours) || chargement}><RefreshCw size={14} /> Actualiser</button>
      </div>
      {chargement ? <p className="ab-chargement" role="status"><Loader2 size={16} className="ab-tourne" /> Chargement des abonnements…</p>
        : erreur ? <button className="ab-recharger" type="button" onClick={charger} disabled={Boolean(enCours)}>Réessayer</button>
          : visibles.length === 0 ? <p className="ab-vide">Aucune entreprise à afficher.</p>
            : visibles.map((entreprise) => {
              const abonnement = abonnements[entreprise.id]
              const expire = Boolean(abonnement?.date_expiration && new Date(abonnement.date_expiration) < new Date())
              const ouvert = Object.hasOwn(replis, entreprise.id) ? replis[entreprise.id] : selection === entreprise.id
              const libellePlan = PLANS.find((plan) => plan.code === abonnement?.plan)?.label || abonnement?.plan
              return (
                <section key={entreprise.id} className="ab-carte" aria-labelledby={`ab-entreprise-${entreprise.id}`}>
                  <header className="ab-entete"><Building2 size={18} aria-hidden="true" />
                    <h3 id={`ab-entreprise-${entreprise.id}`}>{entreprise.name}</h3>
                    {entreprise.is_active === false && <span className="ab-badge">Entreprise inactive</span>}
                    {!abonnement && <span className="ab-badge">Aucun abonnement</span>}
                    {expire && <span className="ab-badge">Abonnement expiré</span>}
                    {abonnement && <span className="ab-badge">Plan : {libellePlan || 'Non renseigné'}</span>}
                    <button type="button" className="ab-deplier" aria-expanded={ouvert}
                      aria-controls={`ab-contenu-${entreprise.id}`} disabled={Boolean(enCours)}
                      aria-label={`${ouvert ? 'Replier' : 'Déplier'} l’abonnement de ${entreprise.name}`}
                      onClick={() => setReplis((etat) => ({ ...etat, [entreprise.id]: !ouvert }))}>
                      {ouvert ? <ChevronUp size={16} aria-hidden="true" /> : <ChevronDown size={16} aria-hidden="true" />}
                      {ouvert ? 'Replier' : 'Déplier'}
                    </button>
                  </header>
                  <div id={`ab-contenu-${entreprise.id}`} className="ab-contenu" hidden={!ouvert}>
                  <div className="ab-plan">
                    <label htmlFor={`plan-${entreprise.id}`}><CreditCard size={14} aria-hidden="true" /> Plan d’abonnement</label>
                    <select id={`plan-${entreprise.id}`} value={abonnement?.plan || 'gratuit'} disabled={Boolean(enCours)} onChange={(e) => changerPlan(entreprise, e.target.value)}>
                      {abonnement?.plan && !PLANS.some((p) => p.code === abonnement.plan) && <option value={abonnement.plan}>Plan inconnu : {abonnement.plan}</option>}
                      {PLANS.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
                    </select>
                    {abonnement?.date_expiration && <span>Expiration : {new Date(abonnement.date_expiration).toLocaleDateString('fr-FR', { timeZone: 'UTC' })}</span>}
                  </div>
                  <p className="ab-defile">Faites défiler le tableau pour voir toutes les colonnes.</p>
                  <div className="ab-table-scroll" role="region" aria-label={`Options de ${entreprise.name}`} tabIndex="0">
                    <table className="ab-options"><thead><tr><th scope="col">Option</th><th scope="col">Abonnement</th><th scope="col">Module</th><th scope="col">Accès</th></tr></thead>
                      <tbody>{OPTIONS_VENDABLES.map((option) => {
                        const etat = etatOption(entreprise, abonnement, option)
                        const occupe = enCours === `${entreprise.id}:${option.code}`
                        return <tr key={option.code}><th scope="row">{option.label}</th><td>
                          <button type="button" className={`ab-bascule ${etat.dansOption ? 'ab-on' : ''}`} disabled={Boolean(enCours) || (etat.dansPlan && !etat.dansOption)}
                            aria-label={`${option.label} : ${etat.dansOption ? 'retirer de l’abonnement' : etat.dansPlan ? 'incluse dans le plan' : 'ajouter à l’abonnement'}`}
                            title={etat.dansOption && etat.dansPlan ? 'Retirer l’option ajoutée : elle restera incluse dans le plan.' : etat.dansPlan ? 'Inclus dans le plan : il faut changer de plan pour le retirer.' : etat.dansOption ? 'Retirer cette option' : 'Ajouter cette option'}
                            onClick={() => basculer(entreprise, option, etat.dansOption)}>
                            {occupe ? <Loader2 size={12} className="ab-tourne" /> : etat.dansOption || etat.dansPlan ? <Check size={12} /> : <X size={12} />}
                            {etat.dansOption && etat.dansPlan ? 'Inclus + ajouté' : etat.dansPlan ? 'Inclus' : etat.dansOption ? 'Oui' : 'Non'}
                          </button></td><td>{etat.moduleActif ? 'Activé' : 'Absent'}</td><td>{etat.accordee ? 'Ouvert' : 'Fermé'}</td></tr>
                      })}</tbody>
                    </table>
                  </div>
                  {OPTIONS_VENDABLES.some((o) => { const e = etatOption(entreprise, abonnement, o); return (e.dansOption || e.dansPlan) !== e.moduleActif }) &&
                    <p className="ab-desaccord"><strong>Attention :</strong> une option et son module ne sont pas accordés pareil. Seul un accès « ouvert » donne la fonctionnalité.</p>}
                  </div>
                </section>
              )
            })}
    </section>
  )
}
