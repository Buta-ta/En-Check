import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  FileText,
  Upload,
  CheckCircle2,
  AlertCircle,
  Eye,
  FilePdf,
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

function formaterSalaire(valeur, devise) {
  if (valeur == null || !Number.isFinite(Number(valeur))) return 'non renseigné'
  const entier = Math.round(Number(valeur))
  const deviseAffiche = (devise || 'XOF').toUpperCase()
  return `${entier.toLocaleString('fr-FR')} ${deviseAffiche}`
}

/* ═══ VÉRIFICATION DE CONFORMITÉ LOI BÉNIN ═════════════════════════════════════ */

function verifierConformiteBenin(employee, entreprise) {
  const type = employee.contract_type
  const fin = employee.contract_end_date
  const duree = employee.duree_hebdomadaire
  const preavis = employee.delai_preavis
  const motif = employee.motif_cdd
  const salaire = employee.salaire_base
  const country = entreprise?.country_code

  const ecarts = []
  const conformes = []

  if (country === 'BJ') {
    // Durée hebdomadaire : 40 h légales (art. 142)
    if (duree == null || duree === '') {
      ecarts.push('Durée hebdomadaire non renseignée (40 h légales, art. 142 du Code du travail)')
    } else if (Number(duree) > 40) {
      ecarts.push(`Durée hebdomadaire de ${duree}h dépasse les 40 h légales (art. 142)`)
    } else {
      conformes.push('Durée hebdomadaire conforme aux 40 h légales (art. 142)')
    }

    // Préavis : 15 jours / 1 mois / 3 mois selon catégorie (art. 53)
    if (preavis == null || preavis === '') {
      ecarts.push('Délai de préavis non renseigné (art. 53 du Code du travail)')
    } else {
      conformes.push('Délai de préavis renseigné (art. 53)')
    }

    // Salaire de base
    if (salaire == null || salaire === '') {
      ecarts.push('Salaire de base non renseigné (mention obligatoire du contrat)')
    } else {
      conformes.push('Salaire de base renseigné')
    }

    // Spécifique CDD
    if (type === 'CDD') {
      if (!fin) {
        ecarts.push('CDD sans date de fin : le CDD doit comporter un terme certain (art. 12, loi 2017-05)')
      }
      if (!motif) {
        ecarts.push('CDD sans motif : le motif est obligatoire (art. 12, loi 2017-05)')
      }
      if (fin && motif) {
        conformes.push('CDD avec terme certain et motif (art. 12, loi 2017-05)')
      }
    }

    // Spécifique Apprentissage
    if (type === 'Apprentissage') {
      conformes.push('Contrat d’apprentissage — régime spécifique (CCT 2005)')
    }
  } else {
    conformes.push(`Pays de l'entreprise : ${country || 'non précisé'} — règles du Code du travail béninois non appliquées`)
  }

  return {
    ok: ecarts.length === 0,
    ecarts,
    conformes,
  }
}

/* ═══ CLAUSES PAR TYPE DE CONTRAT ══════════════════════════════════════════════ */

function clausesParType(type, employee, entreprise) {
  const paysBJ = entreprise?.country_code === 'BJ'
  const fin = employee.contract_end_date ? jourLisible(employee.contract_end_date) : '—'
  const motif = employee.motif_cdd || '—'
  const duree = employee.duree_hebdomadaire || '40'
  const preavis = employee.delai_preavis || '—'

  switch (type) {
    case 'CDI':
      return `
        <p><strong>1. Nature du contrat.</strong> Le présent contrat est un contrat à durée indéterminée (CDI). Il prend effet à la date d'embauche indiquée ci-dessus et se poursuit jusqu'à sa résiliation par l'une ou l'autre des parties dans les conditions prévues par le Code du travail.</p>
        ${paysBJ ? `<p><strong>2. Durée hebdomadaire.</strong> ${duree} heures par semaine (durée légale : 40 h, art. 142 du Code du travail béninois).</p>` : ''}
        ${paysBJ ? `<p><strong>3. Préavis.</strong> ${preavis} (selon la catégorie professionnelle, art. 53 du Code du travail béninois).</p>` : ''}
        <p><strong>4. Rémunération.</strong> ${formaterSalaire(employee.salaire_base, entreprise?.devise)}.</p>
      `
    case 'CDD':
      return `
        <p><strong>1. Nature du contrat.</strong> Le présent contrat est un contrat à durée déterminée (CDD). Il prend effet à la date d'embauche et prend fin le ${fin}.</p>
        <p><strong>2. Motif du CDD.</strong> ${motif} (loi 2017-05, art. 12).</p>
        ${paysBJ ? `<p><strong>3. Durée hebdomadaire.</strong> ${duree} heures par semaine (durée légale : 40 h, art. 142 du Code du travail béninois).</p>` : ''}
        ${paysBJ ? `<p><strong>4. Préavis.</strong> ${preavis} (art. 53 du Code du travail béninois).</p>` : ''}
        ${paysBJ ? `<p><strong>5. Indemnité de fin de contrat.</strong> 6 % de la rémunération totale brute perçue (art. 16 de la loi 2017-05), sauf cas d'exonération.</p>` : ''}
        <p><strong>6. Rémunération.</strong> ${formaterSalaire(employee.salaire_base, entreprise?.devise)}.</p>
      `
    case 'Apprentissage':
      return `
        <p><strong>1. Nature du contrat.</strong> Le présent contrat est un contrat d'apprentissage. Il a pour objet de permettre au salarié de suivre une formation en alternance tout en travaillant pour l'employeur.</p>
        <p><strong>2. Durée.</strong> Le contrat prend effet à la date d'embauche et se termine au terme de la formation.</p>
        ${paysBJ ? `<p><strong>3. Durée hebdomadaire.</strong> ${duree} heures par semaine (durée légale : 40 h, art. 142 du Code du travail béninois).</p>` : ''}
        ${paysBJ ? `<p><strong>4. Préavis.</strong> ${preavis} (art. 53 du Code du travail béninois).</p>` : ''}
        <p><strong>5. Rémunération.</strong> ${formaterSalaire(employee.salaire_base, entreprise?.devise)}.</p>
      `
    case 'Stage':
      return `
        <p><strong>1. Nature du contrat.</strong> Le présent contrat est une convention de stage. Il n'est pas un contrat de travail au sens du Code du travail.</p>
        <p><strong>2. Durée.</strong> Le stage prend effet à la date d'embauche et prend fin le ${fin}.</p>
        <p><strong>3. Gratification.</strong> ${formaterSalaire(employee.salaire_base, entreprise?.devise)}.</p>
      `
    case 'Interim':
      return `
        <p><strong>1. Nature du contrat.</strong> Le présent contrat est un contrat de travail temporaire (intérim).</p>
        <p><strong>2. Durée.</strong> Il prend effet à la date d'embauche et prend fin le ${fin}.</p>
        ${paysBJ ? `<p><strong>3. Durée hebdomadaire.</strong> ${duree} heures par semaine (durée légale : 40 h, art. 142 du Code du travail béninois).</p>` : ''}
        <p><strong>4. Rémunération.</strong> ${formaterSalaire(employee.salaire_base, entreprise?.devise)}.</p>
      `
    case 'Freelance':
      return `
        <p><strong>1. Nature du contrat.</strong> Le présent contrat est un contrat de prestation de services (freelance / indépendant). Il ne constitue pas un contrat de travail salarié.</p>
        <p><strong>2. Objet.</strong> ${employee.position || 'Prestation de services'}.</p>
        <p><strong>3. Rémunération.</strong> ${formaterSalaire(employee.salaire_base, entreprise?.devise)}.</p>
      `
    default:
      return `
        <p><strong>1. Nature du contrat.</strong> Type de contrat non précisé. Les parties conviennent d'un contrat de travail dont les conditions sont précisées ci-dessous.</p>
        <p><strong>2. Rémunération.</strong> ${formaterSalaire(employee.salaire_base, entreprise?.devise)}.</p>
      `
  }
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
  const [pdfBlob, setPdfBlob] = useState(null)
  const [depotEnCours, setDepotEnCours] = useState(false)
  const [depotOk, setDepotOk] = useState(false)
  const [conformite, setConformite] = useState(null)

  const adminLocal = useMemo(() => lireAdminLocal(), [])
  const contratRef = useRef(null)

  /* Recharger l'employé complet depuis Supabase (toutes les colonnes,
     incl. champs légaux BJ) car la liste /contrats ne sélectionne que
     un sous-ensemble. Garantit que le contrat affiche les dernières
     saisies (salaire, nationalité, lieu/date de naissance, etc.). */
  const [employeeComplet, setEmployeeComplet] = useState(employee)

  /* Utiliser l'employé rechargé (plus complet) si disponible */
  const emp = employeeComplet || employee

  const typeContrat = emp?.contract_type || 'Non précisé'

  useEffect(() => {
    let vivant = true
    if (!emp?.id) return
    const chargerEmployeComplet = async () => {
      try {
        const { data, error } = await supabase
          .from('employees')
          .select('*, enterprises(id, name, devise, country_code)')
          .eq('id', emp.id)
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
  }, [emp?.id])

  useEffect(() => {
    setConformite(verifierConformiteBenin(emp, entreprise))
  }, [emp, entreprise])

  /* ═══ GÉNÉRATION PDF ═════════════════════════════════════════════════════════ */

  const genererPDF = useCallback(() => {
    const element = contratRef.current
    if (!element) return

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
        const blob = pdf.output('blob')
        setPdfBlob(blob)
        setPdfReady(true)
      })
      .catch((err) => {
        console.error('Erreur génération PDF:', err)
      })
  }, [emp])

  useEffect(() => {
    if (ouvert) genererPDF()
  }, [ouvert, genererPDF])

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

  const nom = [emp?.first_name, emp?.last_name].filter(Boolean).join(' ') || 'Salarié sans nom'
  const devise = entreprise?.devise || 'XOF'
  const paysBJ = entreprise?.country_code === 'BJ'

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
                <label>Matricule</label>
                <span className="contrat-valeur">{emp?.matricule || '—'}</span>
              </div>
              <div className="contrat-champ">
                <label>Poste</label>
                <span className="contrat-valeur">{emp?.position || '—'}</span>
              </div>
              <div className="contrat-champ">
                <label>Type de contrat</label>
                <span className={`contrat-valeur contrat-type--${typeContrat.toLowerCase()}`}>
                  {typeContrat}
                </span>
              </div>
              <div className="contrat-champ">
                <label>Date d'embauche</label>
                <span className="contrat-valeur">{jourLisible(emp?.hire_date) || '—'}</span>
              </div>
              <div className="contrat-champ">
                <label>Date de fin</label>
                <span className="contrat-valeur">
                  {typeContrat === 'CDD' ? (jourLisible(emp?.contract_end_date) || '—') : '— (CDI)'}
                </span>
              </div>
              <div className="contrat-champ">
                <label>Salaire de base</label>
                <span className="contrat-valeur">{formaterSalaire(emp?.salaire_base, devise)}</span>
              </div>
            </div>

            {/* Aperçu du contrat généré */}
            <div className="contrat-apercu" ref={contratRef}>
              <div className="contrat-doc-en-tete">
                <div className="contrat-doc-entreprise">
                  <strong>{entreprise?.name || 'Entreprise'}</strong>
                  <br />
                  {entreprise?.country_code === 'BJ' && <span>République du Bénin</span>}
                </div>
                <div className="contrat-doc-titre">
                  <h1>CONTRAT DE TRAVAIL</h1>
                  <span className="contrat-doc-type">{typeContrat}</span>
                </div>
              </div>

              <div className="contrat-doc-corps">
                <p>
                  Entre soussigné(e) :<br />
                  <strong>{entreprise?.name || "L'employeur"}</strong>, dont le siège social est situé à <strong>{emp?.lieu_travail || '—'}</strong>,<br />
                  représenté(e) par <strong>{adminLocal?.first_name || ''} {adminLocal?.last_name || ''}</strong>,
                  d'une part,<br /><br />
                  Et :<br />
                  <strong>{nom}</strong>, matricule <strong>{emp?.matricule || '—'}</strong>,
                  demeurant <strong>{emp?.lieu_travail || '—'}</strong>,<br />
                  de nationalité <strong>{emp?.nationality || '—'}</strong>, né(e) le
                  <strong>{jourLisible(emp?.date_of_birth) || '—'}</strong> à
                  <strong>{emp?.place_of_birth || '—'}</strong>,<br />
                  d'autre part.<br /><br />
                  Il est convenu ce qui suit :
                </p>

                <div className="contrat-doc-clauses" dangerouslySetInnerHTML={{ __html: clausesParType(typeContrat, emp, entreprise) }} />

                <p>
                  Fait à <strong>{emp?.lieu_signature || '—'}</strong>, le
                  <strong>{jourLisible(emp?.date_signature) || new Date().toLocaleDateString('fr-FR')}</strong>.
                </p>

                <div className="contrat-doc-signatures">
                  <div className="contrat-doc-signature">
                    <p>Pour l'employeur,</p>
                    <br /><br />
<strong>{entreprise?.name || "L'employeur"}</strong>
                  </div>
                  <div className="contrat-doc-signature">
                    <p>Le salarié,</p>
                    <br /><br />
                    <strong>{nom}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Indicateur de conformité Bénin */}
            {conformite && (
              <div className={`contrat-conformite ${conformite.ok ? 'contrat-conformite--ok' : 'contrat-conformite--ecart'}`}>
                {conformite.ok ? (
                  <>
                    <CheckCircle2 size={16} aria-hidden="true" />
                    <span>Conforme aux exigences légales Bénin</span>
                  </>
                ) : (
                  <>
                    <AlertCircle size={16} aria-hidden="true" />
                    <span>Écart(s) détecté(s) vs loi Bénin</span>
                  </>
                )}
                <button
                  type="button"
                  className="contrat-conformite-detail"
                  onClick={() => {}}
                >
                  {conformite.ok ? `(${conformite.conformes.length} point${conformite.conformes.length > 1 ? 's' : ''} vérifié${conformite.conformes.length > 1 ? 's' : ''})` : `(${conformite.ecarts.length} écart${conformite.ecarts.length > 1 ? 's' : ''})`}
                </button>
              </div>
            )}
          </div>

          <footer className="contrat-modal-footer">
            <div className="contrat-modal-actions-gauche">
              <button
                type="button"
                className="contrat-bouton contrat-bouton--secondaire"
                onClick={telechargerPDF}
                disabled={!pdfReady}
              >
                <Download size={16} aria-hidden="true" />
                {pdfReady ? 'Télécharger le PDF' : 'Génération…'}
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