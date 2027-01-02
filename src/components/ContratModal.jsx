import { afficherRemuneration } from '../lib/afficherRemuneration'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Upload,
  CheckCircle2,
  Download,
  Link2,
  Pencil,
  UserRound,
  X,
} from 'lucide-react'
import html2pdf from 'html2pdf.js'
import { ajouterDocumentRh } from '../services/employeeHrDocuments'
import EnterpriseHrVaultModal from './EnterpriseHrVaultModal'
import PageCulturalBand from './PageCulturalBand'
import { supabase } from '../lib/supabase'
import { resumerHoraireHabituel } from '../lib/resumeHoraireFiche'

function lireAdminLocal() {
  try {
    return JSON.parse(localStorage.getItem('admin') || 'null')
  } catch {
    return null
  }
}
import './ContratModal.css'

/* ═════════════════════════════════════════════════════════════════════════════════
   CONTRAT MODAL — modal de génération et de dépôt de contrat de travail.
   Ouvert depuis /contrats (liste) et depuis FicheEmployeModal.
   Bandeau motif bogolan (maquette option 2), look document officiel.
   Génère un PDF à partir des données de la fiche salarié + exigences légales
   pour une entreprise au Bénin. Peut déposer le PDF au coffre fort
   entreprise (Documents RH).
   ═════════════════════════════════════════════════════════════════════════════════ */

const MOIS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
]
const libelleModePaiement = (valeur) => ({ virement_bancaire: 'Virement bancaire', mobile_money: 'Mobile Money', especes: 'Espèces', cheque: 'Chèque' })[valeur] || valeur
const libelleFrequencePaiement = (valeur) => ({ monthly: 'Mensuelle', biweekly: 'Bimensuelle (sens à confirmer)', weekly: 'Hebdomadaire' })[valeur] || valeur

function jourLisible(valeur) {
  if (!valeur) return null
  const d = new Date(`${String(valeur).slice(0, 10)}T12:00:00Z`)
  if (!Number.isFinite(d.getTime())) return null
  return `${d.getUTCDate()} ${MOIS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

/* Le modèle sert de base de rédaction ; les champs restent modifiables avant
   génération. Les valeurs absentes restent « à compléter », jamais inventées. */
function creerBrouillon(employee = {}, entreprise = {}) {
  return {
    type: employee.contract_type || 'Non précisé',
    employeur: entreprise.name || employee.enterprises?.name || '',
    formeEmployeur: entreprise.forme_juridique || employee.enterprises?.forme_juridique || '',
    adresseEmployeur: entreprise.adresse_postale || employee.enterprises?.adresse_postale || '',
    capitalEmployeur: entreprise.capital_social || employee.enterprises?.capital_social || '',
    rccm: entreprise.rccm || entreprise.rcs || employee.enterprises?.rccm || employee.enterprises?.rcs || '',
    representant: '',
    qualiteRepresentant: '',
    salarie: [employee.first_name, employee.last_name].filter(Boolean).join(' '),
    adresseSalarie: employee.adresse_postale || '',
    nationalite: employee.nationality || '',
    dateNaissance: employee.date_of_birth || '',
    lieuNaissance: employee.place_of_birth || '',
    poste: employee.position || '',
    fonctions: employee.description_poste || employee.fonctions_responsabilites || '',
    dateDebut: employee.hire_date || '',
    lieuTravail: employee.lieu_travail || '',
    heures: employee.duree_hebdomadaire == null ? '' : String(employee.duree_hebdomadaire),
    horaires: employee.horaires_travail || '',
    remuneration: afficherRemuneration(employee, entreprise.devise, ''),
    periodicitePaiement: '',
    modePaiement: '',
    avantages: employee.primes_avantages || '',
    conges: '',
    absences: '',
    renouvellement: '',
    periodeEssai: employee.essai_jours == null ? '' : String(employee.essai_jours),
    preavis: employee.delai_preavis == null ? '' : String(employee.delai_preavis),
    motifCdd: employee.motif_cdd || '',
    typeTerme: employee.contract_end_date ? 'date' : 'tache',
    termeCdd: employee.contract_end_date || '',
    convention: employee.convention_collective || '',
    dateSignature: employee.date_signature || '',
    lieuSignature: employee.lieu_signature || '',
    clausesComplementaires: '',
  }
}

function clausesParType(draft, paysBJ) {
  const clauses = [
    { label: 'Fonction / emploi', field: 'poste', source: 'employee' },
    { label: 'Fonctions et responsabilités', field: 'fonctions', source: null },
    { label: 'Date de prise d’effet', field: 'dateDebut', source: 'employee', format: jourLisible },
  ]
  if (draft.type === 'CDD') {
    clauses.push({ label: 'Terme du CDD', field: 'termeCdd', source: 'employee', format: draft.typeTerme === 'date' ? jourLisible : null })
    clauses.push({ label: 'Motif indiqué par l’employeur', field: 'motifCdd', source: 'employee' })
    clauses.push({ label: 'Renouvellement / non-renouvellement', field: 'renouvellement', source: null })
    clauses.push({ label: 'Rupture avant le terme', value: paysBJ
      ? 'La rupture anticipée ne peut intervenir que dans les cas et conditions prévus par la loi n° 2017-05, notamment son article 37. Faire vérifier les modalités applicables avant signature.'
      : 'Modalités à compléter et à vérifier selon le droit applicable.' })
  } else if (draft.type === 'CDI') {
    clauses.push({ label: 'Nature', value: 'Contrat à durée indéterminée.' })
    clauses.push({ label: 'Préavis convenu / à vérifier', field: 'preavis', source: 'employee' })
  } else {
    clauses.push({ label: 'Type indiqué', value: draft.type })
  }
  clauses.push(
    { label: 'Lieu de travail', field: 'lieuTravail', source: 'employee' },
    { label: 'Durée hebdomadaire', field: 'heures', suffix: ' heures', source: 'employee' },
    { label: 'Répartition / horaires', field: 'horaires', source: 'employee' },
    { label: 'Rémunération convenue', field: 'remuneration', source: 'employee' },
    { label: 'Périodicité de paiement', field: 'periodicitePaiement', source: 'employee', format: libelleFrequencePaiement },
    { label: 'Mode de paiement', field: 'modePaiement', source: 'employee', format: libelleModePaiement },
    { label: 'Primes et avantages convenus', field: 'avantages', source: 'employee' },
    { label: 'Congés', field: 'conges', source: null },
    { label: 'Absences et modalités de signalement', field: 'absences', source: null },
    { label: 'Période d’essai', field: 'periodeEssai', suffix: ' jours — sous réserve des dispositions applicables', source: 'employee' },
    { label: 'Convention collective indiquée', field: 'convention', source: 'employee' },
    { label: 'Égalité et non-discrimination', value: 'Les parties s’engagent à respecter les règles applicables en matière d’égalité et de non-discrimination au travail.' },
    { label: 'Clauses complémentaires proposées par l’employeur', field: 'clausesComplementaires', source: null },
    { label: 'Accord des parties et modifications', value: 'Le présent document constitue le projet d’accord entre les parties. Toute modification doit être formalisée conformément aux règles applicables et acceptée par les parties.' },
  )
  return clauses
}

function ChampInline({ field, value, suffix = '', onChange, source, sourceStatus = 'ok', onOpenSource, format, inputType = 'text', showMissing = true }) {
  const [edition, setEdition] = useState(false)
  const [actionsOuvertes, setActionsOuvertes] = useState(false)
  const plein = String(value ?? '').trim() !== ''
  const affichage = format && plein ? format(value) : value
  const modifier = () => { setActionsOuvertes(false); setEdition(true) }
  const ouvrirFiche = () => { setActionsOuvertes(false); onOpenSource?.(field) }
  if (edition) return <span className="contrat-inline-editeur">
    {['fonctions', 'horaires', 'conges', 'absences', 'renouvellement', 'avantages', 'clausesComplementaires'].includes(field)
      ? <textarea autoFocus rows={2} maxLength={4000} value={value || ''} onChange={(e) => onChange(e.target.value)} />
      : <input autoFocus maxLength={500} type={inputType} value={value || ''} onChange={(e) => onChange(e.target.value)} />}
    <button type="button" onClick={() => setEdition(false)} data-html2canvas-ignore="true">Terminé</button>
  </span>
  if (!plein && source && sourceStatus !== 'ok') return <span className="contrat-valeur-actions">
    <button type="button" className="contrat-info-manquante" onClick={() => setActionsOuvertes((open) => !open)} data-html2canvas-ignore="true">{showMissing ? (sourceStatus === 'loading' ? 'Lecture de la fiche…' : 'Source momentanément inaccessible') : ''}</button>
    {actionsOuvertes && <span className="contrat-actions-valeur" data-html2canvas-ignore="true"><button type="button" aria-label="Modifier dans le brouillon" data-tooltip="Modifier le brouillon" onClick={modifier}><Pencil size={14} /></button><button type="button" aria-label="Ouvrir la fiche source" data-tooltip={`Ouvrir le champ dans la fiche ${source === 'employer' ? 'employeur' : 'salarié'}`} onClick={ouvrirFiche}><UserRound size={14} /></button></span>}
  </span>
  if (!plein && !showMissing) return <span className="contrat-valeur-actions" aria-hidden="true" />
  return <span className="contrat-valeur-actions">
    <button type="button" className={plein ? 'contrat-valeur-texte' : 'contrat-info-manquante'} onClick={() => setActionsOuvertes((open) => !open)} data-html2canvas-ignore="true">
      {plein ? <>{affichage}{suffix}</> : 'Information à compléter'}
    </button>
    {actionsOuvertes && <span className="contrat-actions-valeur" data-html2canvas-ignore="true">
      <button type="button" aria-label="Modifier dans le brouillon" data-tooltip="Modifier le brouillon" onClick={modifier}><Pencil size={14} /></button>
      {source && onOpenSource && <button type="button" aria-label={`Ouvrir la fiche ${source === 'employer' ? 'employeur' : 'salarié'}`} data-tooltip={`Ouvrir le champ dans la fiche ${source === 'employer' ? 'employeur' : 'salarié'}`} onClick={ouvrirFiche}><UserRound size={14} /></button>}
    </span>}
  </span>
}

export default function ContratModal({
  employee,
  entreprise,
  onClose,
  onDepose,
  onOpenEmployeeFiche,
  onOpenEmployerFiche,
}) {
  const [ouvert, setOuvert] = useState(true)
  const [rhVaultOpen, setRhVaultOpen] = useState(false)
  const [pdfReady, setPdfReady] = useState(false)
  const [pdfGenerating, setPdfGenerating] = useState(false)
  const [pdfBlob, setPdfBlob] = useState(null)
  const [depotEnCours, setDepotEnCours] = useState(false)
  const [depotOk, setDepotOk] = useState(false)
  const [brouillon, setBrouillon] = useState(() => creerBrouillon(employee, entreprise))
  const champsModifiesRef = useRef(new Set())
  const horairesFicheRef = useRef({ loaded: false, value: '' })

  const adminLocal = useMemo(() => lireAdminLocal(), [])
  const contratRef = useRef(null)
  const pdfRequest = useRef(0)

  /* Recharger l'employé complet depuis Supabase (toutes les colonnes,
     incl. champs légaux BJ) car la liste /contrats ne sélectionne que
     un sous-ensemble. Garantit que le contrat affiche les dernières
     saisies (salaire, nationalité, lieu/date de naissance, etc.). */
  const [employeeComplet, setEmployeeComplet] = useState(employee)
  const [employeeSourceStatus, setEmployeeSourceStatus] = useState(employee?.id ? 'loading' : 'ok')
  const [horairesSourceStatus, setHorairesSourceStatus] = useState(employee?.id ? 'loading' : 'ok')
  const [entrepriseComplete, setEntrepriseComplete] = useState(null)
  const entrepriseCompleteRef = useRef(null)
  const [entrepriseSourceStatus, setEntrepriseSourceStatus] = useState(entreprise?.id ? 'loading' : 'ok')
  const [profilPaieStatus, setProfilPaieStatus] = useState(employee?.id ? 'loading' : 'ok')

  /* Utiliser l'employé rechargé (plus complet) si disponible */
  const employeeId = employee?.id
  const emp = employeeComplet?.id === employeeId ? employeeComplet : employee

  const typeContrat = brouillon.type || 'Non précisé'
  const empEnterpriseId = emp?.enterprise_id || emp?.enterprises?.id || entreprise?.id
  const entrepriseSource = { ...(emp?.enterprises || {}), ...(entreprise || {}), ...(entrepriseComplete || {}) }

  useEffect(() => {
    let vivant = true
    if (!employeeId) { setEmployeeSourceStatus('ok'); return () => { vivant = false } }
    setEmployeeSourceStatus('loading')
    const chargerEmployeComplet = async () => {
      try {
        const { data, error } = await supabase
          .from('employees')
          // Lire les colonnes du salarié seules : une jointure imbriquée refusée
          // par PostgREST ne doit pas masquer tous les champs de la fiche.
          .select('*')
          .eq('id', employeeId)
          .maybeSingle()
        if (!vivant) return
        if (error) throw error
        if (data) { setEmployeeComplet(data); setEmployeeSourceStatus('ok') }
        else setEmployeeSourceStatus('error')
      } catch (err) {
        if (vivant) setEmployeeSourceStatus('error')
        console.warn('Impossible de recharger l’employé complet:', err)
      }
    }
    chargerEmployeComplet()
    return () => { vivant = false }
  }, [employeeId])

  useEffect(() => {
    let vivant = true
    if (!employeeId || !empEnterpriseId) { setHorairesSourceStatus('ok'); return () => { vivant = false } }
    setHorairesSourceStatus('loading')
    supabase.rpc('encheck_fiche_horaire_lire', { p_enterprise: empEnterpriseId, p_employee: employeeId })
      .then(({ data, error }) => {
        if (!vivant) return
        if (error || !data) { setHorairesSourceStatus('error'); return }
        const resume = resumerHoraireHabituel(data)
        const horaireConfirmable = /^(Horaire personnel habituel|Modèle attribué|Planning général)/.test(resume)
        horairesFicheRef.current = { loaded: true, value: horaireConfirmable ? resume : '' }
        setBrouillon((current) => ({
          ...current,
          horaires: champsModifiesRef.current.has('horaires') ? current.horaires : horairesFicheRef.current.value,
        }))
        setHorairesSourceStatus('ok')
      })
      .catch(() => { if (vivant) setHorairesSourceStatus('error') })
    return () => { vivant = false }
  }, [employeeId, empEnterpriseId])

  useEffect(() => {
    let vivant = true
    if (!empEnterpriseId) { setEntrepriseSourceStatus('ok'); return () => { vivant = false } }
    setEntrepriseSourceStatus('loading')
    const chargerEntrepriseComplete = async () => {
      try {
        const { data, error } = await supabase.from('enterprises')
          .select('id, name, country_code, devise, forme_juridique, adresse_postale, capital_social, rcs, ifu, convention_collective')
          .eq('id', empEnterpriseId)
          .maybeSingle()
        if (!vivant) return
        if (error) throw error
        if (data) {
          entrepriseCompleteRef.current = data
          setEntrepriseComplete(data)
          setEntrepriseSourceStatus('ok')
          setBrouillon((current) => ({
            ...current,
            employeur: champsModifiesRef.current.has('employeur') ? current.employeur : data.name || '',
            formeEmployeur: champsModifiesRef.current.has('formeEmployeur') ? current.formeEmployeur : data.forme_juridique || '',
            adresseEmployeur: champsModifiesRef.current.has('adresseEmployeur') ? current.adresseEmployeur : data.adresse_postale || '',
            capitalEmployeur: champsModifiesRef.current.has('capitalEmployeur') ? current.capitalEmployeur : data.capital_social == null ? '' : String(data.capital_social),
            rccm: champsModifiesRef.current.has('rccm') ? current.rccm : data.rccm || data.rcs || '',
          }))
        } else setEntrepriseSourceStatus('error')
      } catch (error) {
        if (vivant) setEntrepriseSourceStatus('error')
        console.warn('Impossible de recharger l’entreprise complète:', error)
      }
    }
    chargerEntrepriseComplete()
    return () => { vivant = false }
  }, [empEnterpriseId])

  useEffect(() => {
    let vivant = true
    if (!employeeId || !empEnterpriseId) { setProfilPaieStatus('ok'); return () => { vivant = false } }
    setProfilPaieStatus('loading')
    const chargerProfilPaiement = async () => {
      try {
        const { data, error } = await supabase.from('employee_payroll_profiles')
          .select('payment_method, payment_frequency')
          .eq('enterprise_id', empEnterpriseId)
          .eq('employee_id', employeeId)
          .eq('is_active', true)
          .maybeSingle()
        if (!vivant) return
        if (error) throw error
        const profil = data || null
        setProfilPaieStatus('ok')
        if (profil) setBrouillon((current) => ({
          ...current,
          periodicitePaiement: champsModifiesRef.current.has('periodicitePaiement') ? current.periodicitePaiement : profil.payment_frequency || '',
          modePaiement: champsModifiesRef.current.has('modePaiement') ? current.modePaiement : profil.payment_method || '',
        }))
      } catch (error) {
        if (vivant) { setProfilPaieStatus('error'); console.warn('Profil de paiement inaccessible pour le brouillon de contrat:', error) }
      }
    }
    chargerProfilPaiement()
    return () => { vivant = false }
  }, [employeeId, empEnterpriseId])

  useEffect(() => {
    const entrepriseComplete = { ...(emp?.enterprises || {}), ...(entreprise || {}), ...(entrepriseCompleteRef.current || {}) }
    const valeursFiche = creerBrouillon(emp, entrepriseComplete)
    setBrouillon((courant) => Object.fromEntries(Object.entries(valeursFiche).map(([champ, valeur]) => [
      champ,
      champsModifiesRef.current.has(champ) ? courant[champ] : champ === 'horaires' && horairesFicheRef.current.loaded ? horairesFicheRef.current.value : valeur,
    ])))
    pdfRequest.current += 1
    setPdfBlob(null)
    setPdfReady(false)
    setPdfGenerating(false)
  }, [emp, entreprise])

  const modifierBrouillon = (champ, valeur) => {
    champsModifiesRef.current.add(champ)
    setBrouillon((current) => ({ ...current, [champ]: valeur }))
    pdfRequest.current += 1
    setPdfBlob(null)
    setPdfReady(false)
    setPdfGenerating(false)
    setDepotOk(false)
  }

  /* ═══ GÉNÉRATION PDF ═════════════════════════════════════════════════════════ */

  const genererPDF = useCallback(() => {
    const element = contratRef.current
    if (!element) return
    const requestId = ++pdfRequest.current
    setPdfReady(false)
    setPdfBlob(null)
    setPdfGenerating(true)

    const options = {
      margin: 10,
      filename: `contrat-${emp.matricule || 'sans-matricule'}-${emp.last_name || 'salaries'}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, logging: false, letterRendering: true },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
    }

    html2pdf()
      .set(options)
      .from(element)
      .toPdf()
      .then((pdf) => {
        if (requestId !== pdfRequest.current) return
        const blob = pdf.output('blob')
        setPdfBlob(blob)
        setPdfReady(true)
      })
      .catch((err) => {
        if (requestId === pdfRequest.current) console.error('Erreur génération PDF:', err)
      })
      .finally(() => {
        if (requestId === pdfRequest.current) setPdfGenerating(false)
      })
  }, [emp])

  /* ═══ DÉPÔT COFFRE FORT ══════════════════════════════════════════════════════ */

  const deposerCoffreFort = async () => {
    if (!pdfBlob || !emp?.id || !entreprise?.id) return
    const admin = lireAdminLocal()
    if (!admin?.id) return

    setDepotEnCours(true)
    try {
      const file = new File([pdfBlob], `contrat-${emp.matricule || 'sans-matricule'}.pdf`, {
        type: 'application/pdf',
      })
      await ajouterDocumentRh({
        file,
        enterpriseId: entreprise.id,
        employeeId: emp.id,
        uploadedBy: admin.id,
        category: 'contract',
        folderId: '',
        legalDocumentType: 'contrat',
        expiresOn: '',
        employeeVisible: false,
      })
      setDepotOk(true)
      if (onDepose) onDepose()
    } catch (err) {
      console.error('Erreur dépôt coffre fort:', err)
    } finally {
      setDepotEnCours(false)
    }
  }

  /* ═══ ACTIONS ════════════════════════════════════════════════════════════════ */

  const telechargerPDF = () => {
    if (!pdfBlob) return
    const url = URL.createObjectURL(pdfBlob)
    const a = document.createElement('a')
    a.href = url
    a.download = `contrat-${emp.matricule || 'sans-matricule'}-${emp.last_name || 'salaries'}.pdf`
    a.click()
    URL.revokeObjectURL(url)
  }

  const ouvrirDocumentsRH = () => {
    setRhVaultOpen(true)
  }

  const fermer = () => {
    setOuvert(false)
    if (onClose) onClose()
  }

  const paysBJ = entrepriseSource.country_code === 'BJ'
  const valeurInline = (field, source = null, suffix = '', format = null, showMissing = true) => (
    <ChampInline
      key={field}
      field={field}
      value={brouillon[field]}
      suffix={suffix}
      onChange={(value) => modifierBrouillon(field, value)}
      source={source}
      sourceStatus={field === 'horaires' ? horairesSourceStatus : field === 'periodicitePaiement' || field === 'modePaiement' ? profilPaieStatus : source === 'employee' ? employeeSourceStatus : source === 'employer' ? entrepriseSourceStatus : 'ok'}
      onOpenSource={source === 'employee' ? onOpenEmployeeFiche : onOpenEmployerFiche}
      format={format}
      inputType={field === 'termeCdd' ? (brouillon.typeTerme === 'date' ? 'date' : 'text') : ['dateDebut', 'dateSignature', 'dateNaissance'].includes(field) ? 'date' : 'text'}
      showMissing={showMissing}
    />
  )
  const clauses = clausesParType(brouillon, paysBJ)

  if (!ouvert) return null

  return (
    <>
      {/* ═══ MODALE CONTRAT ════════════════════════════════════════════════════════ */}
      <div className="contrat-modal-voile" onClick={fermer}>
        <section
          className="contrat-modal"
          onClick={(e) => e.stopPropagation()}
        >
          <header className="contrat-modal-header">
            <PageCulturalBand pathname="/contrat" placement="top" />
            <div className="contrat-modal-header-content">
              <h2 className="contrat-modal-titre">
                Contrat de travail<span>.</span>
              </h2>
              <p className="contrat-modal-sous-titre">
                Entreprise <strong>{entrepriseSource.name || '—'}</strong>{paysBJ && ' · Bénin'}
              </p>
            </div>
            <button
              type="button"
              className="contrat-modal-fermer"
              onClick={fermer}
              aria-label="Fermer"
            >
              <X size={18} />
            </button>
          </header>

          <div className="contrat-modal-corps">
            {/* Aperçu du brouillon : il n’est pas présenté comme un contrat signé. */}
            <div className="contrat-apercu" ref={contratRef}>
              <p className="contrat-brouillon-avertissement">BROUILLON À RELIRE — non signé et non certifié conforme</p>
              <div className="contrat-doc-en-tete">
                <div className="contrat-doc-entreprise">
                  <strong>{valeurInline('employeur', 'employer')}</strong><br />
                  <span>Forme : {valeurInline('formeEmployeur', 'employer')}</span><br />
                  {brouillon.capitalEmployeur && <span>Au capital de {brouillon.capitalEmployeur}<br /></span>}
                  <span>Siège : {valeurInline('adresseEmployeur', 'employer')}</span><br />
                  <span>RCS / identifiant au registre : {valeurInline('rccm', 'employer')}</span><br />
                  {paysBJ && <span>République du Bénin</span>}
                </div>
                <div className="contrat-doc-titre">
                  <h1>CONTRAT DE TRAVAIL</h1>
                  <span className="contrat-doc-type">{typeContrat}</span>
                </div>
              </div>
              <div className="contrat-doc-corps">
                <p>
                  Entre <strong>{valeurInline('employeur', 'employer')}</strong>, <span>forme {valeurInline('formeEmployeur', 'employer')}</span>, <span>siège à {valeurInline('adresseEmployeur', 'employer')}</span>, <span>registre {valeurInline('rccm', 'employer')}</span>, représenté(e) par <strong>{valeurInline('representant')}</strong>, <span>qualité {valeurInline('qualiteRepresentant')}</span>, d’une part ;<br /><br />
                  Et <strong>{valeurInline('salarie', 'employee')}</strong>, demeurant à {valeurInline('adresseSalarie', 'employee')}, nationalité {valeurInline('nationalite', 'employee')}, né(e) le {valeurInline('dateNaissance', 'employee', '', jourLisible)} à {valeurInline('lieuNaissance', 'employee')}, d’autre part.<br /><br />
                  Il est convenu ce qui suit :
                </p>
                <div className="contrat-doc-clauses">
                  {clauses.map(({ label, field, value, suffix, source, format }) => (
                    <p key={label}><strong>{label}.</strong>{' '}
                      {field === 'termeCdd' && brouillon.type === 'CDD' && <>
                        <span>{brouillon.typeTerme === 'date' ? 'Date de fin : ' : brouillon.typeTerme === 'evenement' ? 'Événement futur certain : ' : 'Ouvrage ou tâche déterminée : '}</span>
                        <select className="contrat-type-terme" data-html2canvas-ignore="true" value={brouillon.typeTerme} onChange={(e) => modifierBrouillon('typeTerme', e.target.value)} aria-label="Type de terme du CDD"><option value="date">Date de fin</option><option value="evenement">Événement certain</option><option value="tache">Tâche déterminée</option></select>
                      </>}
                      {value != null ? value : valeurInline(field, source, suffix, format)}
                    </p>
                  ))}
                </div>
                <p>Fait à {valeurInline('lieuSignature')}, le {valeurInline('dateSignature', null, '', jourLisible)}.</p>
                <div className="contrat-doc-signatures">
                  <div className="contrat-doc-signature"><p>Pour l’employeur,</p><strong>{valeurInline('employeur', 'employer')}</strong><br /><br /><strong>{valeurInline('representant', null, '', null, Boolean(brouillon.representant))}</strong><br />{valeurInline('qualiteRepresentant', null, '', null, Boolean(brouillon.qualiteRepresentant))}</div>
                  <div className="contrat-doc-signature"><p>Le salarié,</p><br /><br /><strong>{valeurInline('salarie', 'employee')}</strong></div>
                </div>
              </div>
            </div>

            <p className="contrat-brouillon-note">Le modèle reprend les rubriques du modèle de référence, mais ne vaut pas validation juridique. Vérifiez les mentions et clauses applicables à votre situation avant signature.</p>
          </div>

          <footer className="contrat-modal-footer">
            <div className="contrat-modal-actions-gauche">
              <button
                type="button"
                className="contrat-bouton contrat-bouton--secondaire"
                onClick={pdfReady ? telechargerPDF : genererPDF}
                disabled={pdfGenerating}
              >
                <Download size={16} aria-hidden="true" />
                {pdfGenerating ? 'Génération…' : pdfReady ? 'Télécharger le PDF' : 'Générer le PDF'}
              </button>
              <button
                type="button"
                className="contrat-bouton contrat-bouton--secondaire"
                onClick={ouvrirDocumentsRH}
              >
                <Link2 size={16} aria-hidden="true" />
                Ouvrir Documents RH
              </button>
            </div>
            <div className="contrat-modal-actions-droite">
              <button
                type="button"
                className="contrat-bouton contrat-bouton--plein"
                onClick={deposerCoffreFort}
                disabled={depotEnCours || !pdfReady || !emp?.id || !entreprise?.id}
              >
                {depotEnCours ? 'Dépôt en cours…' : depotOk ? <><CheckCircle2 size={16} aria-hidden="true" /> Déposé au coffre fort</> : <><Upload size={16} aria-hidden="true" /> Déposer au coffre fort</>}
              </button>
              {depotOk && (
                <span className="contrat-depot-ok">
                  <CheckCircle2 size={14} aria-hidden="true" />
                  Document déposé dans Documents RH
                </span>
              )}
            </div>
          </footer>
        </section>
      </div>

      {/* ═══ MODALE DOCUMENTS RH (réutilisée) ═════════════════════════════════════ */}
      {rhVaultOpen && entreprise?.id && (
        <EnterpriseHrVaultModal
          key={entreprise.id}
          enterpriseId={entreprise.id}
          enterpriseName={entreprise.name}
          enterpriseCountryCode={entreprise.country_code}
          employees={[emp]}
          adminId={adminLocal?.id || ''}
          canWrite={true}
          canDelete={false}
          initialTab="documents"
          initialEmployeeId={emp.id}
          onClose={() => setRhVaultOpen(false)}
        />
      )}
    </>
  )
}

ContratModal.defaultProps = {
  onClose: undefined,
  onDepose: undefined,
}