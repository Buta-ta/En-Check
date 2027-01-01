import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, FileText, Users } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { Balance } from '../MarqueurDroit'
import { Horloge } from '../MarqueurCalcul'
import FicheEmployeModal from '../FicheEmployeModal'
import ModaleVariablesPaie from './ModaleVariablesPaie'
import ModaleDureePeriode from '../ModaleDureePeriode'
import ControleReposHebdomadaire from '../ControleReposHebdomadaire'
import RetirementAlertBadge from '../RetirementAlertBadge'
import { useRetirementAlerts } from '../../services/retirementAlerts'
import { chargerDureeTravailPeriode } from '../../services/chargerDureeTravailPeriode'
import './PaieDashboard.css'
import { controlesPaie, verifierCompletudePaie } from '../../lib/completudePaie'
import NomEmployeFiche from '../NomEmployeFiche'

function dateLocaleEntreprise(timezone) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
    return `${values.year}-${values.month}-${values.day}`
  } catch {
    return new Date().toISOString().slice(0, 10)
  }
}
function lundiIso(date) {
  const lundi = new Date(`${date}T00:00:00Z`)
  lundi.setUTCDate(lundi.getUTCDate() - ((lundi.getUTCDay() + 6) % 7))
  return lundi.toISOString().slice(0, 10)
}

const reglesBenin = [
  ['IRPP', 'Impôt sur les revenus des personnes physiques : impôt sur les revenus du salarié.'],
  ['CNSS', 'Cotisations sociales du salarié et de l’employeur.'],
  ['VPS', 'Versement patronal sur les salaires : contribution à la charge de l’employeur.'],
  ['ORTB', 'Redevance audiovisuelle : son application dépend notamment du mois de paie.'],
]

export default function PaieDashboard({ enterpriseId, enterprise, onNavigate, onFiscalNavigate, ouvrirVariablesInitialement = false, onFermerLienVariables }) {
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [indisponibles, setIndisponibles] = useState([])
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState(null)
  const [variablesOuvertes, setVariablesOuvertes] = useState(ouvrirVariablesInitialement)
  const [selectedAmo, setSelectedAmo] = useState(false)
  const [amoVisible, setAmoVisible] = useState(null)
  const [amoErreur, setAmoErreur] = useState(false)
  const [dureesPeriodes, setDureesPeriodes] = useState(null)
  const [dureeOuverte, setDureeOuverte] = useState(null)
  const [erreurDurees, setErreurDurees] = useState(false)
  const codePays = enterprise?.country_code?.toUpperCase() || ''
  const { alertesRetraite } = useRetirementAlerts(employees.map(emp => ({ ...emp, enterprise_id: emp.enterprise_id || enterpriseId, enterprises: { country_code: codePays } })))

  useEffect(() => {
    let actif = true
    // Le chargement reflète une requête réseau et est réinitialisé lors d’un changement d’entreprise.
    if (!enterpriseId) { setEmployees([]); setLoading(false); return () => { actif = false } }
    setLoading(true)
    setError('')
    setDureesPeriodes(null)
    setErreurDurees(false)
    // Les montants viennent de la fiche ; le paiement du profil de paie.
    const lire = selection => supabase.from('employees').select(selection)
      .eq('enterprise_id', enterpriseId).eq('is_active', true).order('last_name')
    Promise.all([
      lire('id, first_name, last_name, matricule, position, photo_url, date_of_birth, nationality, hire_date, contract_type, contract_end_date, cnps_number'),
      lire('id, salaire_base, salary_type, hourly_rate, daily_rate'),
      supabase.from('employee_payroll_profiles').select('employee_id, payment_method, iban, bank_account, mobile_money_provider, mobile_money_number').eq('enterprise_id', enterpriseId).eq('is_active', true),
    ]).then(([base, remuneration, profils]) => {
      if (!actif) return
      if (base.error) {
        setError('Impossible de charger les dossiers salariés. Vérifiez votre connexion puis réessayez.')
      } else {
        setIndisponibles([...(remuneration.error ? ['rémunération'] : []), ...(profils.error ? ['paiement'] : [])])
        const valeurs = new Map((remuneration.data || []).map(row => [row.id, row]))
        const profilsParSalarie = new Map((profils.data || []).map(row => [row.employee_id, row]))
        setEmployees((base.data || []).map(emp => ({ ...emp, ...(valeurs.get(emp.id) || {}), profilPaie: profilsParSalarie.get(emp.id) || null })))
      }
      setLoading(false)
    }).catch(() => {
      if (actif) { setError('Impossible de charger les dossiers salariés. Vérifiez votre connexion puis réessayez.'); setLoading(false) }
    })
    return () => { actif = false }
  }, [enterpriseId, revision])

  useEffect(() => {
    let actif = true
    if (loading || !enterpriseId || enterprise?.module_heures_supplementaires !== true || employees.length === 0) {
      return () => { actif = false }
    }
    const date = dateLocaleEntreprise(enterprise?.timezone)
    const employes = employees.map(emp => ({
      ...emp,
      enterprise_id: enterpriseId,
      enterprises: {
        id: enterpriseId,
        country_code: enterprise?.country_code || null,
        timezone: enterprise?.timezone || 'UTC',
        module_heures_supplementaires: enterprise.module_heures_supplementaires,
      },
    }))
    chargerDureeTravailPeriode({ supabase, employes, date, entrepriseId: enterpriseId })
      .then((resultat) => {
        if (!actif) return
        setDureesPeriodes(resultat)
        setErreurDurees(false)
      })
      .catch(() => {
        if (!actif) return
        setDureesPeriodes(null)
        setErreurDurees(true)
      })
    return () => { actif = false }
  }, [enterpriseId, enterprise?.country_code, enterprise?.timezone, enterprise?.module_heures_supplementaires, employees, loading])

  useEffect(() => {
    let actif = true
    async function lireAmo() {
      if (actif) { setAmoVisible(null); setAmoErreur(false) }
      if (codePays !== 'BJ' || loading || !employees.length) return
      try {
        const { data, error: erreurAmo } = await supabase.from('employee_amo').select('employee_id, prime_annuelle').in('employee_id', employees.map(e => e.id))
        if (erreurAmo) throw erreurAmo
        if (actif) setAmoVisible(new Map((data || []).map(a => [a.employee_id, a])))
      } catch { if (actif) { setAmoVisible(null); setAmoErreur(true) } }
    }
    lireAmo()
    return () => { actif = false }
  }, [employees, loading, codePays, revision])

  const datePeriode = dateLocaleEntreprise(enterprise?.timezone)
  const lundiPeriode = lundiIso(datePeriode)
  const profils = useMemo(() => employees.map(emp => {
    const alertes = []
    if (codePays === 'BJ' && !emp.cnps_number) alertes.push({ label: 'N° CNPS manquant', type: 'droit' })
    const controles = controlesPaie(emp)
    if (!indisponibles.includes('paiement') && !controles.profil) alertes.push({ label: 'Profil de paie manquant', type: 'calcul' })
    else if (!indisponibles.includes('paiement') && !controles.paiement) alertes.push({ label: 'Paiement à renseigner', type: 'calcul' })
    if (!indisponibles.includes('rémunération') && !controles.remuneration) alertes.push({ label: 'Rémunération à renseigner', type: 'calcul' })
    if (emp.contract_end_date && emp.contract_end_date < new Date().toISOString().slice(0, 10)) alertes.push({ label: 'Contrat arrivé à échéance', type: 'droit' })
    const dureePeriode = enterprise?.module_heures_supplementaires === true ? (dureesPeriodes?.[emp.id] || null) : null
    const jour = dureePeriode?.jours?.find((ligne) => ligne.date === datePeriode)
    const semaine = dureePeriode?.semaines?.find((ligne) => ligne.lundi === lundiPeriode)
    const alertesDuree = dureePeriode?.complet ? [
      ...(jour?.depassementPlafondSecondes > 0 ? [{ type: 'jour', date: datePeriode }] : []),
      ...(semaine?.depassementPlafondSecondes > 0 ? [{ type: 'semaine', lundi: lundiPeriode }] : []),
      ...(dureePeriode.depassementContingentHeures > 0 ? [{ type: 'annee', annee: datePeriode.slice(0, 4) }] : []),
    ] : []
    return { ...emp, completude: verifierCompletudePaie(emp), alertes, dureePeriode, alertesDuree }
  }), [employees, codePays, indisponibles, dureesPeriodes, datePeriode, lundiPeriode, enterprise?.module_heures_supplementaires])
  const incomplets = profils.filter(p => p.completude < 100).length
  const taux = profils.length ? Math.round(profils.reduce((sum, p) => sum + p.completude, 0) / profils.length) : 0
  const tousComplets = profils.length > 0 && incomplets === 0 && indisponibles.length === 0

  if (loading) return <div className="paie-dashboard paie-dashboard-etat" role="status">Chargement des dossiers salariés…</div>
  if (error) return <div className="paie-dashboard paie-dashboard-etat" role="alert"><Balance taille={22} /><p>{error}</p><button type="button" onClick={() => setRevision(n => n + 1)}>Réessayer</button></div>

  return (
    <div className="paie-dashboard">
      <header className="pd-intro">
        <div className="pd-intro-ligne"><h1>Préparation de la paie</h1><button type="button" className="pd-variables-bouton" onClick={() => setVariablesOuvertes(true)}>Variables de la période</button></div>
        <p>Rassurez-vous, toutes les informations sont centralisées ici pour préparer la paie.</p>
      </header>
      {amoErreur && <div className="pd-information" role="status"><span>La couverture AMO n’a pas pu être lue : vérifiez vos accès et réessayez avant le calcul.</span></div>}
      {amoVisible && employees.some(e => !amoVisible.has(e.id) || amoVisible.get(e.id)?.prime_annuelle == null) && <div className="pd-information" role="status"><span>AMO : certaines couvertures ou primes ne sont pas visibles ou restent à renseigner. Vérifiez les fiches concernées.</span><button type="button" className="pd-information-action" onClick={() => { const e = employees.find(x => !amoVisible.has(x.id) || amoVisible.get(x.id)?.prime_annuelle == null); setSelectedAmo(true); setSelected({ ...e, enterprise_id: enterpriseId }) }}>Vérifier une fiche</button></div>}
      {indisponibles.length > 0 && <div className="pd-information" role="status"><Horloge taille={17} /><span>Certaines informations de rémunération ou de paiement ne sont pas accessibles. La complétude ne peut pas être confirmée : contactez votre administrateur avant de préparer la paie.</span></div>}
      {enterprise?.module_heures_supplementaires === true && erreurDurees && (
        <div className="pd-information" role="status"><Horloge taille={17} /><span>Les durées journalières, hebdomadaires et annuelles n’ont pas pu être chargées intégralement. Aucune alerte de durée n’est affichée.</span></div>
      )}
      <div className="pd-grille">
        <section className="pd-carte pd-score" aria-labelledby="pd-score-titre">
          <h2 id="pd-score-titre"><span className="pd-icone"><Balance taille={19} /></span> Score de complétude</h2>
          <p className="pd-score-ligne"><strong>{taux}%</strong> <span>{indisponibles.length ? 'complétude partielle' : 'complétude moyenne'}</span></p>
          <div className="pd-jauge" role="progressbar" aria-label="Complétude moyenne" aria-valuemin={0} aria-valuemax={100} aria-valuenow={taux}><span style={{ width: `${taux}%` }} /></div>
          {profils.length === 0 ? <p className="pd-note">Aucun salarié actif dans cette entreprise.</p> : incomplets > 0 ?
            <div className="pd-alerte"><Balance taille={16} /><div><strong>{indisponibles.length ? 'Dossiers à vérifier' : `${incomplets} dossier${incomplets > 1 ? 's' : ''} incomplet${incomplets > 1 ? 's' : ''}`}</strong><p>{indisponibles.length ? 'Certaines informations ne sont pas accessibles.' : 'Complétez les fiches salariés avant la paie.'}</p><a href="#pd-salaries">Voir les salariés concernés <ChevronRight size={14} /></a></div></div> :
            <p className="pd-note">Les informations contrôlées sont renseignées.</p>}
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
          <div className="pd-identite">{emp.photo_url ? <img src={emp.photo_url} alt="" /> : <span className="pd-avatar" aria-hidden="true">{`${emp.first_name?.[0] || ''}${emp.last_name?.[0] || ''}`.toUpperCase() || '—'}</span>}<div><h3><NomEmployeFiche employee={emp} surOuvrir={() => { setSelectedAmo(false); setSelected({ ...emp, enterprise_id: enterpriseId }) }} /><RetirementAlertBadge employee={emp} alert={alertesRetraite.get(emp.id)} /></h3><p>Matricule : {emp.matricule || '—'} · {emp.position || 'Poste non renseigné'}</p></div></div>
          <div className="pd-progression"><span>Complétude</span><div className="pd-jauge" role="progressbar" aria-label={`Complétude de ${emp.first_name || ''} ${emp.last_name || ''}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={emp.completude}><span style={{ width: `${emp.completude}%` }} /></div><strong>{emp.completude}%</strong></div>
          <div className="pd-puces">{emp.alertes.map(a => <span className="pd-puce" key={a.label}>{a.type === 'droit' ? <Balance taille={14} /> : <Horloge taille={14} />}{a.label}</span>)}{emp.completude < 100 && !emp.alertes.length && <span className="pd-puce"><Horloge taille={14} />Informations à compléter</span>}</div>
          {emp.alertesDuree?.map(alerte => {
            const libelle = alerte.type === 'jour' ? 'Plafond journalier dépassé' : alerte.type === 'semaine' ? 'Plafond hebdomadaire dépassé' : 'Contingent annuel estimé dépassé'
            const ouvrir = vue => setDureeOuverte({
              employee: { ...emp, enterprises: { country_code: codePays } },
              dureePeriode: emp.dureePeriode,
              periode: alerte,
              vue,
            })
            return (
              <div className="pd-duree-alerte" key={`${alerte.type}:${alerte.date || alerte.lundi || alerte.annee}`}>
                <span>{libelle}</span>
                <div className="pd-duree-actions">
                  <button type="button" aria-label={`Expliquer le calcul de durée pour ${emp.first_name} ${emp.last_name}`} title="Calcul de durée" onClick={() => ouvrir('calcul')}><Horloge taille={15} epaisseur={2} /></button>
                  <button type="button" aria-label={`Expliquer la règle juridique de durée pour ${emp.first_name} ${emp.last_name}`} title="Règle juridique" onClick={() => ouvrir('droit')}><Balance taille={15} epaisseur={2} /></button>
                </div>
              </div>
            )
          })}
          {emp.dureePeriode?.reposHebdomadaire?.find((periode) => periode.lundi === lundiPeriode)?.alerte && (
            <div className="pd-duree-alerte">
              <span>Repos hebdomadaire à vérifier</span>
              <div className="pd-duree-actions"><ControleReposHebdomadaire
                employe={emp}
                periode={emp.dureePeriode.reposHebdomadaire.find((periode) => periode.lundi === lundiPeriode)}
                entreprise={emp.enterprises}
                entrepriseId={enterpriseId}
              /></div>
            </div>
          )}
          <button type="button" className="pd-lien pd-fiche" onClick={() => { setSelectedAmo(false); setSelected({ ...emp, enterprise_id: enterpriseId }) }}>{emp.completude === 100 ? 'Voir la fiche' : 'Vérifier la fiche'} <ChevronRight size={14} /></button>
        </article>)}</div>}
      </section>
      <section className="pd-carte pd-action">
        <span className="pd-icone pd-icone--grande"><FileText size={22} aria-hidden="true" /></span>
        <div className="pd-action-texte"><h2>Génération des bulletins de paie</h2><p>{!profils.length ? 'Ajoutez un salarié actif pour préparer les bulletins.' : tousComplets ? 'Les dossiers sont complets. Vérifiez les éléments de paie avant le calcul.' : 'Complétez les dossiers salariés avant de passer au calcul.'}</p></div>
        <div className="pd-action-bouton"><button type="button" disabled={!tousComplets || !onNavigate} onClick={() => onNavigate?.('preview')}>Accéder au calcul des bulletins</button>{!tousComplets && <span>Profils incomplets — accès au calcul bloqué ici</span>}</div>
      </section>
      {dureeOuverte && <ModaleDureePeriode pointage={{ employee: dureeOuverte.employee, dureePeriode: dureeOuverte.dureePeriode }} periode={dureeOuverte.periode} vue={dureeOuverte.vue} surFermer={() => setDureeOuverte(null)} />}
      {variablesOuvertes && <ModaleVariablesPaie enterpriseId={enterpriseId} employees={employees} devise={enterprise?.currency} onOuvrirFiche={id => { const emp = employees.find(e => e.id === id); if (emp) { setVariablesOuvertes(false); onFermerLienVariables?.(); setSelectedAmo(false); setSelected({ ...emp, enterprise_id: enterpriseId }) } }} onClose={() => { setVariablesOuvertes(false); onFermerLienVariables?.() }} />}
      {selected && <FicheEmployeModal employee={selected} champInitial={selectedAmo ? 'amo' : null} mode="edit" entreprises={enterprise ? [enterprise] : []} defaultEnterpriseId={enterpriseId} onClose={() => { setSelected(null); setRevision(n => n + 1) }} onSaved={() => setRevision(n => n + 1)} />}
    </div>
  )
}
