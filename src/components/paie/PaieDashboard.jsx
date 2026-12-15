import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, FileText, Users } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Balance } from '../MarqueurDroit'
import { Horloge } from '../MarqueurCalcul'
import FicheEmployeModal from '../FicheEmployeModal'
import './PaieDashboard.css'

// Même décompte que l'onglet Complétude de la fiche salarié.
const champs = ['first_name', 'last_name', 'date_of_birth', 'nationality', 'hire_date', 'contract_type', 'cnps_number', 'iban', 'mobile_money_number', 'salaire_base']
function completudePaie(emp) {
  const paiement = Boolean(emp.iban || emp.mobile_money_number)
  return Math.round(champs.filter(c => c === 'iban' || c === 'mobile_money_number'
    ? paiement : Boolean(emp[c] && String(emp[c]).trim())).length / champs.length * 100)
}

const reglesBenin = [
  ['IRPP', 'Impôt sur les revenus des personnes physiques : impôt sur les revenus du salarié.'],
  ['CNSS', 'Cotisations sociales du salarié et de l’employeur.'],
  ['VPS', 'Versement patronal sur les salaires : contribution à la charge de l’employeur.'],
  ['ORTB', 'Redevance audiovisuelle : son application dépend notamment du mois de paie.'],
]

export default function PaieDashboard({ enterpriseId, enterprise, onNavigate, onFiscalNavigate }) {
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [indisponibles, setIndisponibles] = useState([])
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState(null)
  const codePays = enterprise?.country_code?.toUpperCase() || ''

  useEffect(() => {
    let actif = true
    // Le chargement reflète une requête réseau et est réinitialisé lors d’un changement d’entreprise.
    /* eslint-disable react-hooks/set-state-in-effect */
    if (!enterpriseId) { setEmployees([]); setLoading(false); return () => { actif = false } }
    setLoading(true)
    setError('')
    /* eslint-enable react-hooks/set-state-in-effect */
    // Ne pas charger les données sensibles de la fiche. Les colonnes de paiement
    // ne sont pas encore présentes sur toutes les installations : on les lit
    // séparément et on bloque prudemment si elles ne sont pas accessibles.
    const lire = selection => supabase.from('employees').select(selection)
      .eq('enterprise_id', enterpriseId).eq('is_active', true).order('last_name')
    Promise.all([
      lire('id, first_name, last_name, matricule, position, photo_url, date_of_birth, nationality, hire_date, contract_type, contract_end_date, cnps_number'),
      ...['iban', 'mobile_money_number', 'salaire_base'].map(c => lire(`id, ${c}`)),
    ]).then(([base, ...options]) => {
      if (!actif) return
      if (base.error) {
        setError('Impossible de charger les dossiers salariés. Vérifiez votre connexion puis réessayez.')
      } else {
        const noms = ['iban', 'mobile_money_number', 'salaire_base']
        setIndisponibles(noms.filter((_, i) => options[i].error))
        const valeurs = options.map(resultat => new Map((resultat.data || []).map(row => [row.id, row])))
        setEmployees((base.data || []).map(emp => ({ ...emp, ...Object.fromEntries(noms.map((nom, i) => [nom, valeurs[i].get(emp.id)?.[nom]])) })))
      }
      setLoading(false)
    }).catch(() => {
      if (actif) { setError('Impossible de charger les dossiers salariés. Vérifiez votre connexion puis réessayez.'); setLoading(false) }
    })
    return () => { actif = false }
  }, [enterpriseId, revision])

  const profils = useMemo(() => employees.map(emp => {
    const alertes = []
    if (codePays === 'BJ' && !emp.cnps_number) alertes.push({ label: 'N° CNPS manquant', type: 'droit' })
    if (!emp.iban && !emp.mobile_money_number && !indisponibles.some(c => c === 'iban' || c === 'mobile_money_number')) alertes.push({ label: 'Aucun moyen de paiement', type: 'calcul' })
    if (!emp.salaire_base && !indisponibles.includes('salaire_base')) alertes.push({ label: 'Salaire de base manquant', type: 'calcul' })
    if (emp.contract_end_date && emp.contract_end_date < new Date().toISOString().slice(0, 10)) alertes.push({ label: 'Contrat arrivé à échéance', type: 'droit' })
    return { ...emp, completude: completudePaie(emp), alertes }
  }), [employees, codePays, indisponibles])
  const incomplets = profils.filter(p => p.completude < 100).length
  const taux = profils.length ? Math.round(profils.reduce((sum, p) => sum + p.completude, 0) / profils.length) : 0
  const tousComplets = profils.length > 0 && incomplets === 0 && indisponibles.length === 0

  if (loading) return <div className="paie-dashboard paie-dashboard-etat" role="status">Chargement des dossiers salariés…</div>
  if (error) return <div className="paie-dashboard paie-dashboard-etat" role="alert"><Balance taille={22} /><p>{error}</p><button type="button" onClick={() => setRevision(n => n + 1)}>Réessayer</button></div>

  return (
    <div className="paie-dashboard">
      <header className="pd-intro">
        <h1>Préparation de la paie</h1>
        <p>Rassurez-vous, toutes les informations sont centralisées ici pour préparer la paie.</p>
      </header>
      {indisponibles.length > 0 && <div className="pd-information" role="status"><Horloge taille={17} /><span>Certaines informations de paiement ne sont pas accessibles. La complétude ne peut pas être confirmée : contactez votre administrateur avant de préparer la paie.</span></div>}
      <div className="pd-grille">
        <section className="pd-carte pd-score" aria-labelledby="pd-score-titre">
          <h2 id="pd-score-titre"><span className="pd-icone"><Balance taille={19} /></span> Score de complétude</h2>
          <p className="pd-score-ligne"><strong>{taux}%</strong> <span>{indisponibles.length ? 'complétude partielle' : 'complétude moyenne'}</span></p>
          <div className="pd-jauge" role="progressbar" aria-label="Complétude moyenne" aria-valuemin={0} aria-valuemax={100} aria-valuenow={taux}><span style={{ width: `${taux}%` }} /></div>
          {profils.length === 0 ? <p className="pd-note">Aucun salarié actif dans cette entreprise.</p> : incomplets > 0 ?
            <div className="pd-alerte"><Balance taille={16} /><div><strong>{indisponibles.length ? 'Dossiers à vérifier' : `${incomplets} dossier${incomplets > 1 ? 's' : ''} incomplet${incomplets > 1 ? 's' : ''}`}</strong><p>{indisponibles.length ? 'Certaines informations ne sont pas accessibles.' : 'Complétez les fiches salariés avant la paie.'}</p><a href="#pd-salaries">Voir les salariés concernés <ChevronRight size={14} /></a></div></div> :
            <p className="pd-note">Tous les dossiers sont complets.</p>}
        </section>
        <section className="pd-carte pd-fiscal" aria-labelledby="pd-fiscal-titre">
          <h2 id="pd-fiscal-titre"><span className="pd-icone pd-icone--argile"><Balance taille={19} /></span> Règles fiscales applicables {codePays ? `(${codePays})` : ''}</h2>
          {codePays === 'BJ' ? <div className="pd-regles">{reglesBenin.map(([nom, description]) => <div className="pd-regle" key={nom}><strong>{nom}</strong><p>{description}</p></div>)}</div> : <p className="pd-note">{codePays ? 'Consultez les règles configurées pour ce pays dans la rubrique Fiscalité.' : 'Renseignez le pays dans la fiche employeur pour identifier les règles applicables.'}</p>}
          {onFiscalNavigate && <button type="button" className="pd-lien" onClick={() => onFiscalNavigate('rules')}>Voir les règles fiscales <ChevronRight size={14} /></button>}
        </section>
        <aside className="pd-carte pd-conseil">
          <h2><span className="pd-icone"><Horloge taille={19} /></span> Bon à savoir</h2>
          <p>{codePays === 'BJ' ? 'La paie au Bénin tient compte notamment de l’impôt sur les salaires et des cotisations sociales. Vérifiez les informations de chaque salarié avant de calculer.' : 'Les règles à appliquer dépendent du pays de votre entreprise. Vérifiez la configuration fiscale avant le calcul.'}</p>
        </aside>
      </div>
      <section className="pd-salaries" id="pd-salaries" aria-labelledby="pd-salaries-titre">
        <div className="pd-section-tete"><h2 id="pd-salaries-titre"><Users size={19} aria-hidden="true" /> Dossiers salariés</h2><span>{profils.length} salarié{profils.length > 1 ? 's' : ''}</span></div>
        {profils.length === 0 ? <p className="pd-note">Aucun dossier salarié à afficher.</p> : <div className="pd-liste">{profils.map(emp => <article className="pd-employe" key={emp.id}>
          <div className="pd-identite">{emp.photo_url ? <img src={emp.photo_url} alt="" /> : <span className="pd-avatar" aria-hidden="true">{`${emp.first_name?.[0] || ''}${emp.last_name?.[0] || ''}`.toUpperCase() || '—'}</span>}<div><h3>{emp.first_name} {emp.last_name}</h3><p>Matricule : {emp.matricule || '—'} · {emp.position || 'Poste non renseigné'}</p></div></div>
          <div className="pd-progression"><span>Complétude</span><div className="pd-jauge" role="progressbar" aria-label={`Complétude de ${emp.first_name || ''} ${emp.last_name || ''}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={emp.completude}><span style={{ width: `${emp.completude}%` }} /></div><strong>{emp.completude}%</strong></div>
          <div className="pd-puces">{emp.alertes.map(a => <span className="pd-puce" key={a.label}>{a.type === 'droit' ? <Balance taille={14} /> : <Horloge taille={14} />}{a.label}</span>)}{emp.completude < 100 && !emp.alertes.length && <span className="pd-puce"><Horloge taille={14} />Informations à compléter</span>}</div>
          <button type="button" className="pd-lien pd-fiche" onClick={() => setSelected(emp)}>{emp.completude === 100 ? 'Voir la fiche' : 'Compléter la fiche'} <ChevronRight size={14} /></button>
        </article>)}</div>}
      </section>
      <section className="pd-carte pd-action">
        <span className="pd-icone pd-icone--grande"><FileText size={22} aria-hidden="true" /></span>
        <div className="pd-action-texte"><h2>Génération des bulletins de paie</h2><p>{!profils.length ? 'Ajoutez un salarié actif pour préparer les bulletins.' : tousComplets ? 'Les dossiers sont complets. Vérifiez les éléments de paie avant le calcul.' : 'Complétez les dossiers salariés avant de passer au calcul.'}</p></div>
        <div className="pd-action-bouton"><button type="button" disabled={!tousComplets || !onNavigate} onClick={() => onNavigate?.('preview')}>Accéder au calcul des bulletins</button>{!tousComplets && <span>Profils incomplets — accès au calcul bloqué ici</span>}</div>
      </section>
      {selected && <FicheEmployeModal employee={selected} mode="edit" entreprises={enterprise ? [enterprise] : []} defaultEnterpriseId={enterpriseId} onClose={() => setSelected(null)} onSaved={() => setRevision(n => n + 1)} />}
    </div>
  )
}
