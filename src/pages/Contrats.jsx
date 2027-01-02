import { afficherRemuneration } from '../lib/afficherRemuneration'
// src/pages/Contrats.jsx
// ═══════════════════════════════════════════════════════════════════════════════
// 📄 CONTRATS — LA LISTE DES CONTRATS DE L'ENTREPRISE
// ═══════════════════════════════════════════════════════════════════════════════
//
// Page de LISTE (pluriel), distincte de la page Contrat (singulier, `/contrat/:id`)
// qui reste inchangée. Cette page affiche UNIQUEMENT les contrats des employés
// de l'entreprise du compte connecté (`employees.enterprise_id = entreprise_id`).
//
// Style : carte post-it brut adouci (D-016) — contour 2 px encre, ombre dure
// décalée 3 px sans flou, bande de colle, rabat, voile espresso, jetons de la
// charte uniquement, aucune couleur en dur (C1).
//
// Création / édition : le modal dédié est supprimé. On réutilise
// `FicheEmployeModal` (les mêmes infos que dans la fiche employé) pour créer ou
// modifier un employé/contrat. La suppression passe par une modale de
// confirmation (plus de `window.alert`/`confirm`).
//
// ═══════════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Edit3, Eye, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { useEntrepriseActiveOptionnel } from '../contexts/EntrepriseActiveContext'
import PageCulturalBand from '../components/PageCulturalBand'
import EmployeeProfilePhoto from '../components/EmployeeProfilePhoto'
import FicheEmployeModal from '../components/FicheEmployeModal'
import FicheEmployeurModal from '../components/FicheEmployeurModal'
import ContratModal from '../components/ContratModal'
import ContratsLoadingScreen from '../components/ContratsLoadingScreen'
import './Contrats.css'

/** « 2026-03-16 » → « 16 mars 2026 ». Pas de dépendance de formatage. */
const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]
function jourLisible(valeur) {
  if (!valeur) return null
  const d = new Date(`${String(valeur).slice(0, 10)}T12:00:00Z`)
  if (!Number.isFinite(d.getTime())) return null
  return `${d.getUTCDate()} ${MOIS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

/** Déduit le statut lisible d'un contrat (le mot porte le statut, D-009). */
function statutDuContrat(employe) {
  const type = employe.contract_type
  const fin = employe.contract_end_date
    ? new Date(`${String(employe.contract_end_date).slice(0, 10)}T12:00:00Z`)
    : null
  const aujourdhui = new Date()
  aujourdhui.setHours(0, 0, 0, 0)

  if (!type) return { libelle: 'Non renseigné', ton: 'neutre' }
  if (type === 'CDI') return { libelle: 'Actif', ton: 'succes' }
  if (type === 'CDD') {
    if (fin && fin.getTime() < aujourdhui.getTime()) return { libelle: 'Expiré', ton: 'erreur' }
    return { libelle: 'En cours', ton: 'alerte' }
  }
  return { libelle: type, ton: 'neutre' }
}

/** Ton du badge type de contrat (CDI / CDD). */
function tonTypeContrat(type) {
  if (type === 'CDI') return 'succes'
  if (type === 'CDD') return 'alerte'
  return 'neutre'
}

function lireAdminLocal() {
  try {
    return JSON.parse(localStorage.getItem('admin') || 'null')
  } catch {
    return null
  }
}

/* ═══ MODALE DE CONFIRMATION DE SUPPRESSION (remplace window.confirm) ══════════ */

function ConfirmationSuppression({  nom, onConfirmer, onAnnuler, enCours }) {
  return (
    <div className="contrats-confirm-voile" onClick={onAnnuler}>
      <article className="contrats-confirm-modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="contrats-confirm-titre">Supprimer ce contrat ?</h2>
        <p className="contrats-confirm-message">
          L’employé <strong>{nom}</strong> sera désactivé. Son historique est
          conservé, son contrat n’apparaîtra plus dans cette liste.
        </p>
        <div className="contrats-confirm-actions">
          <button
            type="button"
            className="contrats-bouton contrats-bouton--discret"
            onClick={onAnnuler}
            disabled={enCours}
          >
            Annuler
          </button>
          <button
            type="button"
            className="contrats-bouton contrats-bouton--plein"
            onClick={onConfirmer}
            disabled={enCours}
          >
            {enCours ? 'Suppression…' : 'Oui, supprimer'}
          </button>
        </div>
      </article>
    </div>
  )
}

export default function Contrats() {
  const { entrepriseId: entrepriseIdCtx } = useEntrepriseActiveOptionnel()
  const [adminLocal] = useState(lireAdminLocal)
  const [entrepriseId, setEntrepriseIdEtat] = useState(
    entrepriseIdCtx || localStorage.getItem('last_enterprise_id') || null
  )
  const [entreprise, setEntreprise] = useState(null)
  const [employes, setEmployes] = useState([])
  const [chargement, setChargement] = useState(true)
  const [minLoadingDone, setMinLoadingDone] = useState(false)
  const [etapeChargement, setEtapeChargement] = useState(1)
  const [progressionChargement, setProgressionChargement] = useState(22)
  const [erreur, setErreur] = useState('')

  // Filtre statut
  const [filtreStatut, setFiltreStatut] = useState('tous')

  // FicheEmployeModal — réutilisée (pas de modal dédié création/édition)
  const [modalOuverte, setModalOuverte] = useState(false)
  const [modeEdition, setModeEdition] = useState('create') // 'create' | 'edit'
  const [employeEdite, setEmployeEdite] = useState(null)
  const [ficheDepuisContrat, setFicheDepuisContrat] = useState(null)

  // Modale de confirmation de suppression
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [confirmDeleteNom, setConfirmDeleteNom] = useState('')
  const [saving, setSaving] = useState(false)

  // Modal contrat (remplace la page /contrat/:id supprimée)
  const [contratEmployee, setContratEmployee] = useState(null)
  const [contratOuvert, setContratOuvert] = useState(false)

  /*  ⚠️ LE LIEN PROFOND, PARCE QUE LE BANDEAU DES ÉCHÉANCES EN A BESOIN (13/12/2026).
      Le bandeau ouvrait `/contrat/:id`, supprimée en #615. Il vise désormais
      `/contrats?salarie=…` : sans cette lecture, le modal ne s'ouvrirait pas et
      le lien ne mènerait qu'à une liste — mieux que l'accueil, pas la fiche.
      ⚠️ On lit le paramètre, puis on le retire de l'URL : sans ce nettoyage, un
      retour en arrière rouvrirait le modal, et une fermeture ne tiendrait pas.
      ⚠️ Et si l'identifiant ne donne rien, le modal reste fermé : on ne
      fabrique pas une fiche vide pour honorer un lien. */
  const [paramsUrl, setParamsUrl] = useSearchParams()
  const salarieDemande = paramsUrl.get('salarie')

  useEffect(() => {
    if (!salarieDemande) return
    let annule = false
    ;(async () => {
      const { data } = await supabase
        .from('employees')
        .select('*')
        .eq('id', salarieDemande)
        .maybeSingle()
      if (annule) return
      if (data) {
        setContratEmployee(data)
        setContratOuvert(true)
      }
      setParamsUrl({}, { replace: true })
    })()
    return () => { annule = true }
  }, [salarieDemande, setParamsUrl])

  // Rechargement déclenché par les mutations
  const [version, setVersion] = useState(0)

  // L'entreprise du compte connecté est la source de vérité du filtre.
  useEffect(() => {
    const id = entrepriseIdCtx || localStorage.getItem('last_enterprise_id') || null
    setEntrepriseIdEtat(id)
  }, [entrepriseIdCtx])

  // ───────── Chargement ─────────
  const charger = useCallback(async () => {
    if (!entrepriseId) {
      setErreur('Aucune entreprise n’est rattachée à ce compte.')
      setChargement(false)
      return
    }
    setChargement(true)
    setErreur('')
    setEtapeChargement(1)
    setProgressionChargement(25)
    let vivant = true
    try {
      const [resEnt, resEmp] = await Promise.all([
        supabase.from('enterprises').select('id, name, devise, country_code, forme_juridique, adresse_postale, capital_social, rcs, ifu, convention_collective, ville, code_postal').eq('id', entrepriseId).maybeSingle(),
        supabase
          .from('employees')
          .select('id, matricule, first_name, last_name, photo_url, email, phone, department, position, contract_type, contract_end_date, hire_date, is_active, salaire_base, salary_type, hourly_rate, daily_rate')
          .eq('enterprise_id', entrepriseId)
          .eq('is_active', true)
          .order('last_name', { ascending: true })
          .order('first_name', { ascending: true }),
      ])
      if (!vivant) return
      if (resEnt.error) throw resEnt.error
      if (resEmp.error) throw resEmp.error

      setEtapeChargement(2)
      setProgressionChargement(55)

      setEntreprise(resEnt.data || null)
      setEmployes(resEmp.data || [])

      setEtapeChargement(3)
      setProgressionChargement(80)
    } catch (e) {
      setErreur(e?.message || 'Les contrats n’ont pas pu être chargés.')
    } finally {
      setEtapeChargement(4)
      setProgressionChargement(95)
      if (vivant) setChargement(false)
    }
  }, [entrepriseId])

  useEffect(() => {
    charger()
  }, [charger, version])

  // ───────── Libellés de l’entreprise (déclarés avant le useMemo des lignes
  //          car ce dernier référence `devise` : éviter la zone morte temporelle) ──
  const nomEntreprise = entreprise?.name || 'cette entreprise'
  const devise = entreprise?.devise || 'XOF'

  // ───────── Lignes du tableau (données + rendu JSX) ─────────
  const lignes = useMemo(() => {
    const transformes = employes
      .map((e) => {
        const statut = statutDuContrat(e)
        return { ...e, _statut: statut }
      })
      .filter((e) => {
        if (filtreStatut === 'tous') return true
        if (filtreStatut === 'actif') return e._statut.libelle === 'Actif'
        if (filtreStatut === 'encours') return e._statut.libelle === 'En cours'
        if (filtreStatut === 'expire') return e._statut.libelle === 'Expiré'
        if (filtreStatut === 'nonrenseigne') return e._statut.libelle === 'Non renseigné'
        return true
      })
      .sort((a, b) => {
        const ta = [a.last_name, a.first_name].join(' ')
        const tb = [b.last_name, b.first_name].join(' ')
        return ta.localeCompare(tb, 'fr')
      })

    return transformes.map((e) => {
      const statut = e._statut
      const typeTon = tonTypeContrat(e.contract_type)
      const nom = [e.first_name, e.last_name].filter(Boolean).join(' ') || 'Salarié sans nom'
      return (
        <tr key={e.id} className="contrats-ligne">
          <td className="contrats-td-employe">
            <EmployeeProfilePhoto employee={e} className="contrats-photo" />
            <span className="contrats-nom">{nom}</span>
            {e.matricule && (
              <span className="contrats-matricule">· {e.matricule}</span>
            )}
          </td>
          <td className="contrats-td-type">
            <span
              className={`contrats-badge contrats-badge--type contrats-badge--${typeTon}`}
            >
              {e.contract_type || '—'}
            </span>
          </td>
          <td className="contrats-td-date">
            {jourLisible(e.hire_date) || '—'}
          </td>
          <td className="contrats-td-date">
            {e.contract_type === 'CDD' && e.contract_end_date
              ? jourLisible(e.contract_end_date)
              : '—'}
          </td>
          <td className="contrats-td-salaire">
            {afficherRemuneration(e, devise, '—')}
          </td>
          <td className="contrats-td-statut">
            <span
              className={`contrats-badge contrats-badge--statut contrats-badge--${statut.ton}`}
            >
              {statut.libelle}
            </span>
          </td>
          <td className="contrats-td-actions">
            <div className="contrats-actions">
              <button
                type="button"
                className="contrats-actionbouton"
                onClick={() => voirContrat(e.id)}
                title="Voir le contrat"
                aria-label={`Voir le contrat de ${nom}`}
              >
                <Eye size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="contrats-actionbouton"
                onClick={() => ouvrirEdition(e)}
                title="Modifier le contrat"
                aria-label={`Modifier le contrat de ${nom}`}
                disabled={saving}
              >
                <Edit3 size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="contrats-actionbouton contrats-actionbouton--supprimer"
                onClick={() => demanderSuppression(e.id, nom)}
                title="Supprimer le contrat"
                aria-label={`Supprimer le contrat de ${nom}`}
                disabled={saving}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          </td>
        </tr>
      )
    })
  }, [employes, filtreStatut, devise, saving])

  // ───────── Actions ─────────
  const ouvrirCreation = () => {
    setModeEdition('create')
    setEmployeEdite(null)
    setModalOuverte(true)
  }

  const ouvrirEdition = (employe) => {
    setModeEdition('edit')
    setEmployeEdite(employe)
    setModalOuverte(true)
  }

  const demanderSuppression = (id, nom) => {
    setConfirmDeleteId(id)
    setConfirmDeleteNom(nom || '')
  }

  const confirmerSuppression = async () => {
    if (!confirmDeleteId) return
    setSaving(true)
    try {
      const { error } = await supabase
        .from('employees')
        .update({ is_active: false })
        .eq('id', confirmDeleteId)
      if (error) throw error
      await supabase
        .from('employee_payroll_profiles')
        .update({ is_active: false })
        .eq('employee_id', confirmDeleteId)
      setVersion((v) => v + 1)
    } catch (e) {
      setErreur(e?.message || 'La suppression a échoué.')
    } finally {
      setSaving(false)
      setConfirmDeleteId(null)
      setConfirmDeleteNom('')
    }
  }

  const annulerSuppression = () => {
    setConfirmDeleteId(null)
    setConfirmDeleteNom('')
  }

  const voirContrat = (id) => {
    const employe = employes.find((e) => e.id === id)
    setContratEmployee(employe || null)
    setContratOuvert(true)
  }

  const ouvrirFicheDepuisContrat = (source, champInitial = null) => {
    const champsEmploye = { salarie: 'first_name', poste: 'position', dateDebut: 'hire_date', dateNaissance: 'date_of_birth', lieuNaissance: 'place_of_birth', nationalite: 'nationality', adresseSalarie: 'adresse_postale', heures: 'contract_type', termeCdd: 'contract_type', remuneration: 'remuneration' }
    const champsEmployeur = { employeur: 'identite', formeEmployeur: 'forme_juridique', adresseEmployeur: 'adresse_postale', rccm: 'rcs', capitalEmployeur: 'identite' }
    const champFiche = source === 'employee' ? (champsEmploye[champInitial] || champInitial) : (champsEmployeur[champInitial] || champInitial)
    if (source === 'employee' && contratEmployee) {
      setFicheDepuisContrat({ source, champInitial: champFiche })
    } else if (source === 'employer' && entreprise) {
      setFicheDepuisContrat({ source, champInitial: champFiche })
    }
  }

  const handleSaved = () => {
    setModalOuverte(false)
    /* employeEdite est conservé : quand la fiche est rouverte pour le même
       salarié, FicheEmployeModal recharge les données à jour depuis Supabase
       (son useEffect sur employee?.id). On ne le remet pas à null, sinon
       l'utilisateur doit tout retaper à chaque réouverture. */
    setVersion((v) => v + 1)
  }

  // État d'erreur bloquant sans données
  if (erreur && !employes.length) {
    return (
      <CoqueAdmin
        sidebar={
          <SidebarUnique
            admin={adminLocal || {}}
            sections={sectionsNavAdmin({ admin: adminLocal || {}, moduleActif: () => true })}
            entreprises={entreprise ? [entreprise] : []}
            entrepriseActive={entreprise}
          />
        }
      >
        <main className="contrats-page">
          <div className="contrats-feuille">
            <span className="contrats-bande-colle" aria-hidden="true" />
            <PageCulturalBand pathname="/contrat" placement="top" />
            <div className="contrats-vide" role="alert">
              {erreur}
            </div>
          </div>
        </main>
      </CoqueAdmin>
    )
  }

  // ───────── Écran de chargement (même moteur que la page Employés) ─────────
  if (chargement || !minLoadingDone) {
    return (
      <>
        <ContratsLoadingScreen
          darkMode={false}
          carteGeographique
          dataReady={!chargement}
          etape={etapeChargement}
          progression={progressionChargement}
          nomEntreprise={entreprise?.name || ''}
          onIntroDone={() => setMinLoadingDone(true)}
          onSkip={() => setMinLoadingDone(true)}
        />
      </>
    )
  }

  const sections = sectionsNavAdmin({
    admin: adminLocal || {},
    moduleActif: () => true,
  })

  return (
    <CoqueAdmin
      sidebar={(
        <SidebarUnique
          admin={adminLocal || {}}
          sections={sections}
          entreprises={entreprise ? [entreprise] : []}
          entrepriseActive={entreprise}
        />
      )}
    >
      <main className="contrats-page">
        <div className="contrats-feuille">
          {/* bande de colle en haut à gauche */}
          <span className="contrats-bande-colle" aria-hidden="true" />

          {/* bandeau motif en haut (pas de texte dessus — D-004) */}
          <PageCulturalBand pathname="/contrat" placement="top" />

          <header className="contrats-tete">
            <div className="contrats-tete-texte">
              <h1 className="contrats-titre">Contrats<span>.</span></h1>
              <p className="contrats-sous-titre">
                Tous les contrats de travail de <strong>{nomEntreprise}</strong>.
              </p>
            </div>

            <div className="contrats-tete-outils">
              <label className="contrats-label-filtre">Statut</label>
              <select
                className="contrats-select"
                value={filtreStatut}
                onChange={(e) => setFiltreStatut(e.target.value)}
                aria-label="Filtrer les contrats par statut"
              >
                <option value="tous">Tous les statuts</option>
                <option value="actif">Actif (CDI)</option>
                <option value="encours">En cours (CDD)</option>
                <option value="expire">Expiré (CDD)</option>
                <option value="nonrenseigne">Non renseigné</option>
              </select>

              <button
                type="button"
                className="contrats-bouton contrats-bouton--plein"
                onClick={ouvrirCreation}
                aria-label="Créer un nouveau contrat"
              >
                <Plus size={15} aria-hidden="true" /> Nouveau contrat
              </button>
            </div>
          </header>

          {/* ───────── Tableau des contrats ───────── */}
          <div className="contrats-tableau-wrap">
            <table className="contrats-tableau" aria-label="Liste des contrats">
              <caption className="contrats-tableau-legende">
                {lignes.length} contrat{lignes.length > 1 ? 's' : ''}
              </caption>
              <thead>
                <tr>
                  <th scope="col">Employé</th>
                  <th scope="col">Type de contrat</th>
                  <th scope="col">Date d’embauche</th>
                  <th scope="col">Date de fin (si CDD)</th>
                  <th scope="col">Salaire de base</th>
                  <th scope="col">Statut</th>
                  <th scope="col" className="contrats-th-actions">Actions</th>
                </tr>
              </thead>
              <tbody>
                {lignes.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="contrats-td-vide">
                      Aucun contrat ne correspond au filtre actuel.
                    </td>
                  </tr>
                ) : lignes}
              </tbody>
            </table>
          </div>

          {/* rabat du coin bas-droit — pseudo-élément géré en CSS sur .contrats-feuille */}
        </div>

        {/* ───────── FicheEmployeModal — création / édition (réutilisée) ───────── */}
        {modalOuverte && (
          <FicheEmployeModal
            mode={modeEdition}
            employee={employeEdite}
            defaultEnterpriseId={entrepriseId}
            entreprises={entreprise ? [entreprise] : []}
            employes={[]}
            canEdit={true}
            onClose={() => setModalOuverte(false)}
            onSaved={handleSaved}
          />
        )}

        {ficheDepuisContrat?.source === 'employee' && contratEmployee && (
          <FicheEmployeModal
            mode="edit"
            employee={contratEmployee}
            defaultEnterpriseId={entrepriseId}
            entreprises={entreprise ? [entreprise] : []}
            employes={[]}
            canEdit={true}
            champInitial={ficheDepuisContrat.champInitial}
            onClose={() => setFicheDepuisContrat(null)}
            onSaved={() => { setFicheDepuisContrat(null); setVersion((v) => v + 1) }}
          />
        )}
        {ficheDepuisContrat?.source === 'employer' && entreprise && (
          <FicheEmployeurModal
            entreprise={entreprise}
            champInitial={ficheDepuisContrat.champInitial}
            onClose={() => setFicheDepuisContrat(null)}
            onSaved={() => { setFicheDepuisContrat(null); setVersion((v) => v + 1) }}
          />
        )}

        {/* ───────── Modale de confirmation de suppression ───────── */}
        {confirmDeleteId && (
          <ConfirmationSuppression
            id={confirmDeleteId}
            nom={confirmDeleteNom}
            onConfirmer={confirmerSuppression}
            onAnnuler={annulerSuppression}
            enCours={saving}
          />
        )}

        {/* ───────── Modal Contrat — remplace la page /contrat/:id supprimée ───────── */}
        {contratOuvert && contratEmployee && (
          <ContratModal
            employee={contratEmployee}
            entreprise={entreprise}
            onClose={() => {
              setContratOuvert(false)
              setContratEmployee(null)
            }}
            onOpenEmployeeFiche={(champ) => ouvrirFicheDepuisContrat('employee', champ)}
            onOpenEmployerFiche={(champ) => ouvrirFicheDepuisContrat('employer', champ)}
          />
        )}
      </main>
    </CoqueAdmin>
  )
}
