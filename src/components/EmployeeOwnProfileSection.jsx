import { useCallback, useEffect, useState } from 'react'
import { RefreshCw, UserRound } from 'lucide-react'
import { monDossierEmploye } from '../services/employeeOwnProfile'
import EmployeeProfileCorrectionForm from './EmployeeProfileCorrectionForm'

const GROUPES = [
  {
    titre: 'Identité',
    champs: [
      ['first_name', 'Prénom'], ['last_name', 'Nom'], ['matricule', 'Matricule'],
      ['date_of_birth', 'Date de naissance', 'date'], ['place_of_birth', 'Lieu de naissance'],
      ['nationality', 'Nationalité'], ['gender', 'Genre', 'gender'],
      ['marital_status', 'Situation familiale', 'marital'], ['dependents_count', 'Personnes à charge', 'number'],
      ['national_id_number', 'N° de pièce d’identité'],
    ],
  },
  {
    titre: 'Coordonnées',
    champs: [['email', 'Adresse e-mail'], ['phone', 'Téléphone']],
  },
  {
    titre: 'Emploi et contrat',
    champs: [
      ['department', 'Service'], ['position', 'Fonction'], ['manager_name', 'Responsable hiérarchique'],
      ['hire_date', 'Date d’embauche', 'date'], ['contract_type', 'Type de contrat'],
      ['contract_end_date', 'Fin de contrat', 'date'], ['professional_category', 'Catégorie professionnelle'],
      ['classification', 'Classification', 'classification'], ['echelon', 'Échelon'],
    ],
  },
  {
    titre: 'Informations sociales et fiscales',
    champs: [['cnps_number', 'N° CNPS / sécurité sociale'], ['tax_id_number', 'N° d’identifiant fiscal']],
  },
]

const LIBELLES = {
  gender: { M: 'Masculin', F: 'Féminin' },
  marital: { celibataire: 'Célibataire', marie: 'Marié(e)', divorce: 'Divorcé(e)', veuf: 'Veuf / Veuve' },
  classification: { cadre: 'Cadre', agent_maitrise: 'Agent de maîtrise', employe: 'Employé(e)', ouvrier: 'Ouvrier(ère)', stagiaire: 'Stagiaire' },
}

function afficherValeur(value, format) {
  if (value === null || value === undefined || value === '') return 'Non renseigné'
  if (format === 'date') {
    const date = new Date(`${value}T00:00:00Z`)
    return Number.isNaN(date.getTime()) ? 'Non renseigné' : new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(date)
  }
  if (format === 'number') return String(value)
  return LIBELLES[format]?.[value] || String(value)
}

export default function EmployeeOwnProfileSection({ employee }) {
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (employee?.method === 'legacy') {
      setProfile(null)
      setError('Pour protéger vos données, connectez-vous avec votre accès employé sécurisé. Contactez votre administration si nécessaire.')
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    try {
      setProfile(await monDossierEmploye())
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [employee?.method])

  useEffect(() => { load() }, [load])

  return (
    <section className="einfo-dossier" aria-labelledby="einfo-dossier-title">
      <header className="einfo-dossier-head">
        <div className="einfo-dossier-title-wrap">
          <UserRound size={19} aria-hidden="true" />
          <div>
            <h2 id="einfo-dossier-title">Mon dossier salarié</h2>
            <p>Les informations actuellement renseignées dans votre fiche.</p>
          </div>
        </div>
        <button type="button" className="einfo-recharger" onClick={load} disabled={loading} aria-label="Actualiser mon dossier">
          <RefreshCw size={14} /> <span>Actualiser le dossier</span>
        </button>
      </header>

      {loading && <p className="einfo-dossier-state" role="status">Chargement de votre dossier…</p>}
      {!loading && error && <div className="einfo-dossier-error" role="alert"><p>{error}</p><button type="button" className="einfo-recharger" onClick={load}>Réessayer</button></div>}
      {!loading && !error && profile && <>
        <div className="einfo-dossier-groups">
          {GROUPES.map((group) => (
            <section className="einfo-dossier-group" key={group.titre} aria-label={group.titre}>
              <h3>{group.titre}</h3>
              <dl>
                {group.champs.map(([key, label, format]) => (
                  <div className="einfo-dossier-field" key={key}>
                    <dt>{label}</dt>
                    <dd>{afficherValeur(profile[key], format)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <EmployeeProfileCorrectionForm profile={profile} />
      </>}
    </section>
  )
}
