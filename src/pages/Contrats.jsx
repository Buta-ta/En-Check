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
// ═══════════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Edit3, Eye, Plus, Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { useEntrepriseActiveOptionnel } from '../contexts/EntrepriseActiveContext'
import PageCulturalBand from '../components/PageCulturalBand'
import EmployeeProfilePhoto from '../components/EmployeeProfilePhoto'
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

/** Formate un salaire avec la devise de l'entreprise (ex: 12 000 XOF). */
function formaterSalaire(valeur, devise) {
  if (valeur == null || !Number.isFinite(Number(valeur))) return '—'
  const entier = Math.round(Number(valeur))
  const deviseAffiche = (devise || 'XOF').toUpperCase()
  return `${entier.toLocaleString('fr-FR')} ${deviseAffiche}`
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

export default function Contrats() {
  const navigate = useNavigate()
  const { entrepriseId: entrepriseIdCtx } = useEntrepriseActiveOptionnel()

  const [adminLocal] = useState(lireAdminLocal)
  const [entrepriseId, setEntrepriseIdEtat] = useState(
    entrepriseIdCtx || localStorage.getItem('last_enterprise_id') || null
  )
  const [entreprise, setEntreprise] = useState(null)
  const [employes, setEmployes] = useState([])
  const [profils, setProfils] = useState(new Map())
  const [chargement, setChargement] = useState(true)
  const [erreur, setErreur] = useState('')

  // Filtre statut
  const [filtreStatut, setFiltreStatut] = useState('tous')

  // Modal création / édition
  const [modalOuverte, setModalOuverte] = useState(false)
  const [employeEdite, setEmployeEdite] = useState(null)
  const [saving, setSaving] = useState(false)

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
    let vivant = true
    try {
      const [resEnt, resEmp, resProf] = await Promise.all([
        supabase.from('enterprises').select('id, name, devise').eq('id', entrepriseId).maybeSingle(),
        supabase
          .from('employees')
          .select('id, matricule, first_name, last_name, photo_url, email, phone, department, position, contract_type, contract_end_date, hire_date, is_active')
          .eq('enterprise_id', entrepriseId)
          .eq('is_active', true)
          .order('last_name', { ascending: true })
          .order('first_name', { ascending: true }),
        supabase
          .from('employee_payroll_profiles')
          .select('employee_id, enterprise_id, base_salary, is_active')
          .eq('enterprise_id', entrepriseId),
      ])
      if (!vivant) return
      if (resEnt.error) throw resEnt.error
      if (resEmp.error) throw resEmp.error
      if (resProf.error) throw resProf.error

      setEntreprise(resEnt.data || null)
      setEmployes(resEmp.data || [])

      const map = new Map()
      for (const p of resProf.data || []) {
        if (p.is_active !== false) map.set(p.employee_id, p)
      }
      setProfils(map)
    } catch (e) {
      setErreur(e?.message || 'Les contrats n’ont pas pu être chargés.')
    } finally {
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
        const profil = profils.get(e.id)
        const baseSalary = profil ? profil.base_salary : null
        const statut = statutDuContrat(e)
        return { ...e, base_salary: baseSalary, _statut: statut }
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
            {formaterSalaire(e.base_salary, devise)}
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
                onClick={() => voirEmploye(e.id)}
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
                onClick={() => supprimerEmploye(e.id)}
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
  }, [employes, profils, filtreStatut, devise, saving])

  // ───────── Actions ─────────
  const ouvrirCreation = () => {
    setEmployeEdite(null)
    setModalOuverte(true)
  }

  const ouvrirEdition = (employe) => {
    setEmployeEdite(employe)
    setModalOuverte(true)
  }

  const supprimerEmploye = async (id) => {
    if (!window.confirm('Supprimer ce contrat ? L’employé sera désactivé (son historique est conservé).')) return
    setSaving(true)
    try {
      const { error } = await supabase.from('employees').update({ is_active: false }).eq('id', id)
      if (error) throw error
      await supabase.from('employee_payroll_profiles').update({ is_active: false }).eq('employee_id', id)
      setVersion((v) => v + 1)
    } catch (e) {
      setErreur(e?.message || 'La suppression a échoué.')
    } finally {
      setSaving(false)
    }
  }

  const voirEmploye = (id) => {
    navigate(`/contrat/${id}`)
  }

  // ───────── Sauvegarde modal (création / édition) ─────────
  const sauvegarderContrat = async (form) => {
    setSaving(true)
    try {
      const baseSalary = form.base_salary ? Number(form.base_salary) : null
      const contractEnd =
        form.contract_type === 'CDD' && form.contract_end_date ? form.contract_end_date : null

      if (employeEdite) {
        const { error } = await supabase
          .from('employees')
          .update({
            first_name: form.first_name,
            last_name: form.last_name,
            email: form.email || null,
            phone: form.phone || null,
            matricule: form.matricule || null,
            department: form.department || null,
            position: form.position || null,
            contract_type: form.contract_type || null,
            contract_end_date: contractEnd,
            hire_date: form.hire_date || null,
            photo_url: form.photo_url || null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', employeEdite.id)
        if (error) throw error

        await supabase
          .from('employee_payroll_profiles')
          .upsert(
            {
              employee_id: employeEdite.id,
              enterprise_id: employeEdite.enterprise_id || entrepriseId,
              base_salary: baseSalary,
              contract_hours_per_month: 160,
              contract_days_per_month: 22,
              payment_frequency: 'monthly',
              is_active: true,
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'employee_id' }
          )
      } else {
        const { data: created, error: insertErr } = await supabase
          .from('employees')
          .insert({
            enterprise_id: entrepriseId,
            matricule: form.matricule || null,
            first_name: form.first_name,
            last_name: form.last_name,
            email: form.email || null,
            phone: form.phone || null,
            department: form.department || null,
            position: form.position || null,
            contract_type: form.contract_type || null,
            contract_end_date: contractEnd,
            hire_date: form.hire_date || null,
            photo_url: form.photo_url || null,
            is_active: true,
          })
          .select('id')
          .single()
        if (insertErr) throw insertErr
        const newId = created?.id
        if (newId) {
          await supabase.from('employee_payroll_profiles').insert({
            employee_id: newId,
            enterprise_id: entrepriseId,
            base_salary: baseSalary,
            contract_hours_per_month: 160,
            contract_days_per_month: 22,
            payment_frequency: 'monthly',
            is_active: true,
          })
        }
      }
      setModalOuverte(false)
      setEmployeEdite(null)
      setVersion((v) => v + 1)
    } catch (e) {
      setErreur(e?.message || 'Le contrat n’a pas pu être enregistré.')
    } finally {
      setSaving(false)
    }
  }

  // État d'erreur bloquant sans données
  if (erreur && !employes.length) {
    return (
      <CoqueAdmin
        sidebar={
          <SidebarUnique
            admin={adminLocal || {}}
            sections={sectionsNavAdmin({ admin: adminLocal || {}, moduleActif: () => true })}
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

  const sections = sectionsNavAdmin({
    admin: adminLocal || {},
    moduleActif: () => true,
  })

  return (
    <CoqueAdmin sidebar={<SidebarUnique admin={adminLocal || {}} sections={sections} />}>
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
              <span className="contrats-badge-entreprise">
                Employés de cette entreprise uniquement
              </span>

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

        {/* ───────── Modal création / édition ───────── */}
        {modalOuverte && (
          <div className="contrats-modal-voile" onClick={() => setModalOuverte(false)}>
            <article className="contrats-modal" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="contrats-modal-fermer"
                onClick={() => setModalOuverte(false)}
                aria-label="Fermer"
              >
                ✕
              </button>
              <h2 className="contrats-modal-titre">
                {employeEdite ? 'Modifier le contrat' : 'Nouveau contrat'}
              </h2>
              <form className="contrats-formulaire" onSubmit={(e) => {
                e.preventDefault()
                const formData = new FormData(e.currentTarget)
                const form = Object.fromEntries(formData.entries())
                sauvegarderContrat(form)
              }}>
                <div className="contrats-grid">
                  <div className="contrats-champ">
                    <label>Prénom</label>
                    <input
                      type="text"
                      name="first_name"
                      required
                      defaultValue={employeEdite?.first_name || ''}
                    />
                  </div>
                  <div className="contrats-champ">
                    <label>Nom</label>
                    <input
                      type="text"
                      name="last_name"
                      required
                      defaultValue={employeEdite?.last_name || ''}
                    />
                  </div>
                  <div className="contrats-champ">
                    <label>Matricule</label>
                    <input type="text" name="matricule" defaultValue={employeEdite?.matricule || ''} />
                  </div>
                  <div className="contrats-champ">
                    <label>Email</label>
                    <input type="email" name="email" defaultValue={employeEdite?.email || ''} />
                  </div>
                  <div className="contrats-champ">
                    <label>Téléphone</label>
                    <input type="tel" name="phone" defaultValue={employeEdite?.phone || ''} />
                  </div>
                  <div className="contrats-champ">
                    <label>Département</label>
                    <input type="text" name="department" defaultValue={employeEdite?.department || ''} />
                  </div>
                  <div className="contrats-champ">
                    <label>Poste</label>
                    <input type="text" name="position" defaultValue={employeEdite?.position || ''} />
                  </div>
                  <div className="contrats-champ">
                    <label>Type de contrat</label>
                    <select name="contract_type" required>
                      <option value="CDI">CDI</option>
                      <option value="CDD">CDD</option>
                    </select>
                  </div>
                  <div className="contrats-champ">
                    <label>Date d’embauche</label>
                    <input type="date" name="hire_date" required defaultValue={employeEdite?.hire_date || ''} />
                  </div>
                  <div className="contrats-champ contrats-champ-cdd">
                    <label>Date de fin (CDD)</label>
                    <input
                      type="date"
                      name="contract_end_date"
                      defaultValue={
                        employeEdite?.contract_type === 'CDD' ? employeEdite?.contract_end_date || '' : ''
                      }
                    />
                  </div>
                  <div className="contrats-champ">
                    <label>Salaire de base</label>
                    <input
                      type="number"
                      name="base_salary"
                      step="any"
                      min="0"
                      defaultValue={employeEdite?.base_salary ?? ''}
                    />
                  </div>
                  <div className="contrats-champ">
                    <label>Photo (URL)</label>
                    <input type="url" name="photo_url" defaultValue={employeEdite?.photo_url || ''} />
                  </div>
                </div>

                <p className="contrats-conseil">
                  La date de fin n’est demandée que pour un CDD. L’employé est créé
                  rattaché à l’entreprise {nomEntreprise}.
                </p>

                <div className="contrats-modal-actions">
                  <button
                    type="button"
                    className="contrats-bouton contrats-bouton--discret"
                    onClick={() => setModalOuverte(false)}
                    disabled={saving}
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="contrats-bouton contrats-bouton--plein"
                    disabled={saving}
                  >
                    {saving ? 'Enregistrement…' : employeEdite ? 'Modifier' : 'Créer'}
                  </button>
                </div>
              </form>
            </article>
          </div>
        )}
      </main>
    </CoqueAdmin>
  )
}
