import { afficherRemuneration } from '../lib/afficherRemuneration'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Upload,
  CheckCircle2,
  Download,
  Link2,
  X,
} from 'lucide-react'
import html2pdf from 'html2pdf.js'
import { ajouterDocumentRh } from '../services/employeeHrDocuments'
import EnterpriseHrVaultModal from './EnterpriseHrVaultModal'
import PageCulturalBand from './PageCulturalBand'
import { supabase } from '../lib/supabase'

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

function jourLisible(valeur) {
  if (!valeur) return null
  const d = new Date(`${String(valeur).slice(0, 10)}T12:00:00Z`)
  if (!Number.isFinite(d.getTime())) return null
  return `${d.getUTCDate()} ${MOIS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}

/* Le modèle sert de base de rédaction ; les champs restent modifiables avant
   génération. Les valeurs absentes restent « à compléter », jamais inventées. */
const echapperHtml = (valeur) => String(valeur ?? 'À compléter').replace(/[&<>"']/g, (caractere) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[caractere]))

function creerBrouillon(employee = {}, entreprise = {}) {
  return {
    type: employee.contract_type || 'Non précisé',
    employeur: entreprise.name || employee.enterprises?.name || '',
    formeEmployeur: entreprise.forme_juridique || employee.enterprises?.forme_juridique || '',
    adresseEmployeur: entreprise.adresse_postale || employee.enterprises?.adresse_postale || '',
    capitalEmployeur: entreprise.capital_social || employee.enterprises?.capital_social || '',
    rccm: entreprise.rccm || employee.enterprises?.rccm || '',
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
    periodicitePaiement: employee.periodicite_paiement || '',
    modePaiement: employee.mode_paiement || '',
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
  const p = (titre, texte) => `<p><strong>${echapperHtml(titre)}.</strong> ${echapperHtml(texte || 'À compléter')}</p>`
  const clauses = [
    p('Fonction / emploi', draft.poste),
    p('Fonctions et responsabilités', draft.fonctions),
    p('Date de prise d’effet', jourLisible(draft.dateDebut)),
  ]
  if (draft.type === 'CDD') {
    const terme = draft.typeTerme === 'date'
      ? `Date de fin : ${jourLisible(draft.termeCdd) || 'à compléter'}`
      : draft.typeTerme === 'evenement'
        ? `Événement futur certain : ${draft.termeCdd || 'à compléter'}`
        : `Ouvrage ou tâche déterminée : ${draft.termeCdd || 'à compléter'}`
    clauses.push(p('Durée déterminée', terme))
    if (draft.motifCdd) clauses.push(p('Motif indiqué par l’employeur', draft.motifCdd))
    if (draft.renouvellement) clauses.push(p('Renouvellement / non-renouvellement', draft.renouvellement))
    else if (paysBJ) clauses.push(p('Renouvellement / non-renouvellement', 'À déterminer selon la situation et les dispositions applicables de la loi n° 2017-05, notamment son article 13. Ne pas considérer cette mention comme une clause de renouvellement automatique.'))
    if (paysBJ) clauses.push(p('Rupture avant le terme', 'La rupture anticipée ne peut intervenir que dans les cas et conditions prévus par la loi n° 2017-05, notamment son article 37. Faire vérifier les modalités applicables avant signature.'))
    else clauses.push(p('Rupture avant le terme', 'Modalités à compléter et à vérifier selon le droit applicable.'))
  } else if (draft.type === 'CDI') {
    clauses.push(p('Nature', 'Contrat à durée indéterminée.'))
    if (draft.preavis) clauses.push(p('Préavis renseigné', draft.preavis))
  } else {
    clauses.push(p('Type indiqué', draft.type))
    if (draft.typeTerme && draft.termeCdd) clauses.push(p('Durée / terme', draft.termeCdd))
  }
  clauses.push(p('Lieu de travail', draft.lieuTravail))
  if (draft.heures) clauses.push(p('Durée hebdomadaire', `${draft.heures} heures`))
  if (draft.horaires) clauses.push(p('Répartition / horaires', draft.horaires))
  clauses.push(p('Rémunération convenue', draft.remuneration))
  clauses.push(p('Modalités de paiement', [draft.periodicitePaiement, draft.modePaiement].filter(Boolean).join(' — ')))
  if (draft.avantages) clauses.push(p('Primes et avantages convenus', draft.avantages))
  clauses.push(p('Congés et absences', [draft.conges, draft.absences && `Absences : ${draft.absences}`].filter(Boolean).join(' — ')))
  if (draft.periodeEssai) clauses.push(p('Période d’essai écrite', `${draft.periodeEssai} jours, sous réserve des dispositions applicables`))
  if (draft.convention) clauses.push(p('Convention collective indiquée', draft.convention))
  clauses.push(p('Égalité et non-discrimination', 'Les parties s’engagent à respecter les règles applicables en matière d’égalité et de non-discrimination au travail.'))
  if (draft.clausesComplementaires) clauses.push(p('Clauses complémentaires proposées par l’employeur', draft.clausesComplementaires))
  clauses.push(p('Accord des parties et modifications', 'Le présent document constitue le projet d’accord entre les parties. Toute modification doit être formalisée conformément aux règles applicables et acceptée par les parties.'))
  return clauses.join('')
}

export default function ContratModal({
  employee,
  entreprise,
  onClose,
  onDepose,
}) {
  const [ouvert, setOuvert] = useState(true)
  const [rhVaultOpen, setRhVaultOpen] = useState(false)
  const [pdfReady, setPdfReady] = useState(false)
  const [pdfGenerating, setPdfGenerating] = useState(false)
  const [pdfBlob, setPdfBlob] = useState(null)
  const [depotEnCours, setDepotEnCours] = useState(false)
  const [depotOk, setDepotOk] = useState(false)
  const [brouillon, setBrouillon] = useState(() => creerBrouillon(employee, entreprise))

  const adminLocal = useMemo(() => lireAdminLocal(), [])
  const contratRef = useRef(null)
  const pdfRequest = useRef(0)

  /* Recharger l'employé complet depuis Supabase (toutes les colonnes,
     incl. champs légaux BJ) car la liste /contrats ne sélectionne que
     un sous-ensemble. Garantit que le contrat affiche les dernières
     saisies (salaire, nationalité, lieu/date de naissance, etc.). */
  const [employeeComplet, setEmployeeComplet] = useState(employee)

  /* Utiliser l'employé rechargé (plus complet) si disponible */
  const employeeId = employee?.id
  const emp = employeeComplet?.id === employeeId ? employeeComplet : employee

  const typeContrat = brouillon.type || 'Non précisé'

  useEffect(() => {
    let vivant = true
    if (!employeeId) return () => { vivant = false }
    const chargerEmployeComplet = async () => {
      try {
        const { data, error } = await supabase
          .from('employees')
          .select('*, enterprises(id, name, devise, country_code)')
          .eq('id', employeeId)
          .maybeSingle()
        if (!vivant) return
        if (error) throw error
        if (data) setEmployeeComplet(data)
      } catch (err) {
        console.warn('Impossible de recharger l’employé complet:', err)
      }
    }
    chargerEmployeComplet()
    return () => { vivant = false }
  }, [employeeId])

  useEffect(() => {
    setBrouillon(creerBrouillon(emp, entreprise))
    pdfRequest.current += 1
    setPdfBlob(null)
    setPdfReady(false)
    setPdfGenerating(false)
  }, [emp, entreprise])

  const modifierBrouillon = (champ, valeur) => {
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

  const nom = brouillon.salarie || 'Salarié sans nom'
  const paysBJ = entreprise?.country_code === 'BJ'
  const pointsACompleter = [
    ['Identité de l’employeur', brouillon.employeur],
    ['Représentant et qualité', brouillon.representant && brouillon.qualiteRepresentant],
    ['Adresse du siège', brouillon.adresseEmployeur],
    ['Identité et adresse du salarié', brouillon.salarie && brouillon.adresseSalarie],
    ['Poste et fonctions', brouillon.poste && brouillon.fonctions],
    ['Date de prise d’effet', brouillon.dateDebut],
    ['Lieu de travail', brouillon.lieuTravail],
    ['Rémunération', brouillon.remuneration],
    ['Périodicité et mode de paiement', brouillon.periodicitePaiement && brouillon.modePaiement],
    ...(brouillon.type === 'CDD' ? [['Terme du CDD', brouillon.termeCdd]] : []),
  ].filter(([, valeur]) => !String(valeur || '').trim()).map(([libelle]) => libelle)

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
                Entreprise <strong>{entreprise?.name || '—'}</strong>{paysBJ && ' · Bénin'}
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
            {/* Bloc salarié / entreprise */}
            <div className="contrat-blac-identite">
              <div className="contrat-champ">
                <label>Salarié</label>
                <span className="contrat-valeur">{nom}</span>
              </div>
              <div className="contrat-champ">
                <label>Adresse personnelle</label>
                <span className="contrat-valeur">{brouillon.adresseSalarie || 'À compléter'}</span>
              </div>
              <div className="contrat-champ">
                <label>Poste</label>
                <span className="contrat-valeur">{brouillon.poste || 'À compléter'}</span>
              </div>
              <div className="contrat-champ">
                <label>Type de contrat</label>
                <span className={`contrat-valeur contrat-type--${typeContrat.toLowerCase()}`}>
                  {typeContrat}
                </span>
              </div>
              <div className="contrat-champ">
                <label>Date d'embauche</label>
                <span className="contrat-valeur">{jourLisible(brouillon.dateDebut) || 'À compléter'}</span>
              </div>
              <div className="contrat-champ">
                <label>Date de fin</label>
                <span className="contrat-valeur">
                  {typeContrat === 'CDD' ? (brouillon.typeTerme === 'date' ? (jourLisible(brouillon.termeCdd) || 'À compléter') : brouillon.termeCdd || 'À compléter') : '—'}
                </span>
              </div>
              <div className="contrat-champ">
                <label>Rémunération brute</label>
                <span className="contrat-valeur">{brouillon.remuneration || 'À compléter'}</span>
              </div>
            </div>

            <aside className="contrat-controle-informatif" role="status" aria-live="polite">
              <strong>{pointsACompleter.length ? 'Informations à compléter' : 'Mentions principales renseignées'}</strong>
              {pointsACompleter.length > 0 && <span> : {pointsACompleter.join(' · ')}.</span>}
              <p>Ce contrôle porte uniquement sur la présence de certains champs. Il ne vérifie ni la légalité des clauses ni la conformité du contrat. Faites relire le document au regard des textes béninois applicables et de la convention collective avant signature.</p>
            </aside>
            <section className="contrat-editeur" aria-labelledby="contrat-editeur-titre">
              <h3 id="contrat-editeur-titre">Modifier le brouillon avant génération</h3>
              <p>Ces modifications restent dans ce brouillon et ne changent pas la fiche salarié. Relisez les clauses et complétez les champs manquants avant de générer le PDF.</p>
              <div className="contrat-editeur-grille">
                <label>Type de contrat<select value={brouillon.type} onChange={(e) => modifierBrouillon('type', e.target.value)}>
                  {!['CDI', 'CDD', 'Apprentissage', 'Stage', 'Interim', 'Freelance'].includes(brouillon.type) && <option value={brouillon.type}>{brouillon.type}</option>}
                  <option value="CDI">CDI</option><option value="CDD">CDD</option><option value="Apprentissage">Apprentissage</option><option value="Stage">Convention de stage</option><option value="Interim">Intérim</option><option value="Freelance">Prestation / indépendant</option>
                </select></label>
                <label>Employeur<input value={brouillon.employeur} maxLength={200} onChange={(e) => modifierBrouillon('employeur', e.target.value)} /></label>
                <label>Forme juridique<input value={brouillon.formeEmployeur} maxLength={120} onChange={(e) => modifierBrouillon('formeEmployeur', e.target.value)} placeholder="Facultatif" /></label>
                <label>Capital social<input value={brouillon.capitalEmployeur} maxLength={120} onChange={(e) => modifierBrouillon('capitalEmployeur', e.target.value)} placeholder="Le cas échéant, selon la forme juridique" /></label>
                <label>RCCM / immatriculation<input value={brouillon.rccm} maxLength={120} onChange={(e) => modifierBrouillon('rccm', e.target.value)} placeholder="Facultatif" /></label>
                <label>Adresse du siège<textarea rows={2} maxLength={500} value={brouillon.adresseEmployeur} onChange={(e) => modifierBrouillon('adresseEmployeur', e.target.value)} /></label>
                <label>Représentant de l’employeur<input value={brouillon.representant} maxLength={200} onChange={(e) => modifierBrouillon('representant', e.target.value)} placeholder="À compléter" /></label>
                <label>Qualité du représentant<input value={brouillon.qualiteRepresentant} maxLength={120} onChange={(e) => modifierBrouillon('qualiteRepresentant', e.target.value)} placeholder="Ex. gérant" /></label>
                <label>Nom du salarié<input value={brouillon.salarie} maxLength={200} onChange={(e) => modifierBrouillon('salarie', e.target.value)} /></label>
                <label>Adresse personnelle du salarié<textarea rows={2} maxLength={500} value={brouillon.adresseSalarie} onChange={(e) => modifierBrouillon('adresseSalarie', e.target.value)} placeholder="À compléter" /></label>
                <label>Nationalité<input value={brouillon.nationalite} maxLength={120} onChange={(e) => modifierBrouillon('nationalite', e.target.value)} /></label>
                <label>Date de naissance<input type="date" value={brouillon.dateNaissance} onChange={(e) => modifierBrouillon('dateNaissance', e.target.value)} /></label>
                <label>Lieu de naissance<input value={brouillon.lieuNaissance} maxLength={200} onChange={(e) => modifierBrouillon('lieuNaissance', e.target.value)} /></label>
                <label>Poste / fonction<input value={brouillon.poste} maxLength={200} onChange={(e) => modifierBrouillon('poste', e.target.value)} /></label>
                <label>Fonctions et responsabilités<textarea rows={3} maxLength={2000} value={brouillon.fonctions} onChange={(e) => modifierBrouillon('fonctions', e.target.value)} placeholder="Décrire les missions principales" /></label>
                <label>Date de prise d’effet<input type="date" value={brouillon.dateDebut} onChange={(e) => modifierBrouillon('dateDebut', e.target.value)} /></label>
                <label>Lieu de travail<input value={brouillon.lieuTravail} maxLength={300} onChange={(e) => modifierBrouillon('lieuTravail', e.target.value)} /></label>
                {brouillon.type === 'CDD' && <>
                  <label>Type de terme<select value={brouillon.typeTerme} onChange={(e) => modifierBrouillon('typeTerme', e.target.value)}><option value="date">Date de fin précise</option><option value="evenement">Événement futur certain</option><option value="tache">Ouvrage ou tâche déterminée</option></select></label>
                  <label>{brouillon.typeTerme === 'date' ? 'Date de fin' : brouillon.typeTerme === 'evenement' ? 'Événement déterminant le terme' : 'Ouvrage ou tâche déterminée'}{brouillon.typeTerme === 'date' ? <input type="date" value={brouillon.termeCdd} onChange={(e) => modifierBrouillon('termeCdd', e.target.value)} /> : <textarea rows={2} maxLength={500} value={brouillon.termeCdd} onChange={(e) => modifierBrouillon('termeCdd', e.target.value)} />}</label>
                  <label>Motif indiqué par l’employeur<input value={brouillon.motifCdd} maxLength={500} onChange={(e) => modifierBrouillon('motifCdd', e.target.value)} placeholder="À renseigner si pertinent" /></label>
                  <label>Renouvellement / non-renouvellement<textarea rows={2} maxLength={1000} value={brouillon.renouvellement} onChange={(e) => modifierBrouillon('renouvellement', e.target.value)} placeholder="À préciser pour ce contrat, après vérification juridique" /></label>
                </>}
                <label>Durée hebdomadaire (heures)<input type="number" min="1" max="168" value={brouillon.heures} onChange={(e) => modifierBrouillon('heures', e.target.value)} /></label>
                <label>Répartition / horaires<textarea rows={2} maxLength={500} value={brouillon.horaires} onChange={(e) => modifierBrouillon('horaires', e.target.value)} /></label>
                <label>Rémunération convenue<input value={brouillon.remuneration} maxLength={250} onChange={(e) => modifierBrouillon('remuneration', e.target.value)} /></label>
                <label>Périodicité de paiement<input value={brouillon.periodicitePaiement} maxLength={120} onChange={(e) => modifierBrouillon('periodicitePaiement', e.target.value)} placeholder="À préciser" /></label>
                <label>Mode de paiement<input value={brouillon.modePaiement} maxLength={120} onChange={(e) => modifierBrouillon('modePaiement', e.target.value)} placeholder="À préciser" /></label>
                <label>Primes et avantages<textarea rows={2} maxLength={500} value={brouillon.avantages} onChange={(e) => modifierBrouillon('avantages', e.target.value)} /></label>
                <label>Congés<textarea rows={2} maxLength={500} value={brouillon.conges} onChange={(e) => modifierBrouillon('conges', e.target.value)} placeholder="Droits applicables, à faire vérifier" /></label>
                <label>Absences et modalités de signalement<textarea rows={2} maxLength={500} value={brouillon.absences} onChange={(e) => modifierBrouillon('absences', e.target.value)} placeholder="Règles et justificatifs applicables, sans réduire les droits légaux" /></label>
                <label>Période d’essai (jours)<input type="number" min="1" max="365" value={brouillon.periodeEssai} onChange={(e) => modifierBrouillon('periodeEssai', e.target.value)} /></label>
                {brouillon.type === 'CDI' && <label>Préavis convenu / à vérifier<input value={brouillon.preavis} maxLength={120} onChange={(e) => modifierBrouillon('preavis', e.target.value)} /></label>}
                <label>Convention collective indiquée<input value={brouillon.convention} maxLength={200} onChange={(e) => modifierBrouillon('convention', e.target.value)} /></label>
                <label>Lieu de signature<input value={brouillon.lieuSignature} maxLength={200} onChange={(e) => modifierBrouillon('lieuSignature', e.target.value)} /></label>
                <label>Date de signature<input type="date" value={brouillon.dateSignature} onChange={(e) => modifierBrouillon('dateSignature', e.target.value)} /></label>
                <label className="is-full">Clauses complémentaires<textarea rows={4} maxLength={4000} value={brouillon.clausesComplementaires} onChange={(e) => modifierBrouillon('clausesComplementaires', e.target.value)} placeholder="Texte complémentaire convenu par les parties, à faire relire." /></label>
              </div>
            </section>

            {/* Aperçu du brouillon : il n’est pas présenté comme un contrat signé. */}
            <div className="contrat-apercu" ref={contratRef}>
              <p className="contrat-brouillon-avertissement">BROUILLON À RELIRE — non signé et non certifié conforme</p>
              <div className="contrat-doc-en-tete">
                <div className="contrat-doc-entreprise">
                  <strong>{brouillon.employeur || 'Employeur à compléter'}</strong><br />
                  {brouillon.formeEmployeur && <span>{brouillon.formeEmployeur}<br /></span>}
                  {brouillon.capitalEmployeur && <span>Au capital de {brouillon.capitalEmployeur}<br /></span>}
                  {brouillon.adresseEmployeur || 'Adresse du siège à compléter'}<br />
                  {brouillon.rccm && <span>RCCM : {brouillon.rccm}<br /></span>}
                  {paysBJ && <span>République du Bénin</span>}
                </div>
                <div className="contrat-doc-titre">
                  <h1>CONTRAT DE TRAVAIL</h1>
                  <span className="contrat-doc-type">{typeContrat}</span>
                </div>
              </div>
              <div className="contrat-doc-corps">
                <p>
                  Entre <strong>{brouillon.employeur || 'l’employeur à compléter'}</strong>
                  {brouillon.formeEmployeur ? `, ${brouillon.formeEmployeur}` : ''}
                  {brouillon.capitalEmployeur ? `, au capital de ${brouillon.capitalEmployeur}` : ''}
                  {brouillon.adresseEmployeur ? `, dont le siège est situé à ${brouillon.adresseEmployeur}` : ', siège à compléter'}
                  {brouillon.rccm ? `, immatriculé(e) au RCCM ${brouillon.rccm}` : ''},<br />
                  représenté(e) par <strong>{brouillon.representant || 'À compléter'}</strong>
                  {brouillon.qualiteRepresentant ? `, agissant en qualité de ${brouillon.qualiteRepresentant}` : ''}, d’une part ;<br /><br />
                  Et <strong>{nom}</strong>
                  {brouillon.adresseSalarie ? `, demeurant à ${brouillon.adresseSalarie}` : ', adresse à compléter'}
                  {brouillon.nationalite ? `, de nationalité ${brouillon.nationalite}` : ''}
                  {brouillon.dateNaissance ? `, né(e) le ${jourLisible(brouillon.dateNaissance)}` : ''}
                  {brouillon.lieuNaissance ? ` à ${brouillon.lieuNaissance}` : ''}, d’autre part.<br /><br />
                  Il est convenu ce qui suit :
                </p>
                <div className="contrat-doc-clauses" dangerouslySetInnerHTML={{ __html: clausesParType(brouillon, paysBJ) }} />
                <p>Fait à <strong>{brouillon.lieuSignature || 'lieu à compléter'}</strong>, le <strong>{jourLisible(brouillon.dateSignature) || 'date à compléter'}</strong>.</p>
                <div className="contrat-doc-signatures">
                  <div className="contrat-doc-signature"><p>Pour l’employeur,</p><br /><br /><strong>{brouillon.representant || 'Nom et qualité à compléter'}</strong></div>
                  <div className="contrat-doc-signature"><p>Le salarié,</p><br /><br /><strong>{nom}</strong></div>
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