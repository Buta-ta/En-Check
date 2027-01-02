import { useEffect, useRef, useState } from 'react'
import {
  Award,
  Building2,
  Calendar,
  Camera,
  Clock,
  CreditCard,
  FileText,
  Globe,
  Hash,
  Link2,
  Mail,
  MapPin,
  Phone,
  Shield,
  User,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { useTheme } from '../contexts/ThemeContext'
import BeninSvg from './BeninSvg'
import DrapeauPays from './paie/DrapeauPays'
import './FicheEmployeurModal.css'
import CouvertureAmoEnMasse from './CouvertureAmoEnMasse'
import ConventionProfilEntreprise from './ConventionProfilEntreprise'
import './AmoFiche.css'

/* ═══════════════════════════════════════════════════════════════════════════
   MODALE « FICHE EMPLOYEUR » — même feuille post-it que FicheEmployeModal
   (contour 2 px, double feutre, bande de colle, rabat, voile espresso),
   mais pour l'employeur, ouverte depuis « Mon entreprise > Mes informations ».
   Les sections s'affichent selon le pays de l'entreprise (country_code).
   ═══════════════════════════════════════════════════════════════════════════ */

const DEVISES_SUGGEREES = ['XOF', 'XAF', 'EUR', 'USD', 'CAD', 'GNF', 'MGA', 'CDF']
const SECTEURS_EXEMPLES = ['Commerce', 'Agriculture', 'Bâtiment et travaux publics', 'Transport et logistique', 'Manutention portuaire', 'Presse', 'Santé', 'Éducation', 'Hôtellerie et restauration', 'Informatique et numérique', 'Banque', 'Assurance', 'Industrie', 'Services']

const FORMES_JURIDIQUES_SUGGEREES = [
  'SARL', 'SA', 'SAS', 'EURL', 'SUCCURSALE', 'GIE', 'ENTREPRISE INDIVIDUELLE',
]

export default function FicheEmployeurModal({
  entreprise = null,
  champInitial = null,
  mode = 'edit',
  canEdit = true,
  onClose,
  onSaved,
  onOperationStart = null,
}) {
  const { darkMode = true } = useTheme() || { darkMode: true }

  const isCreate = mode === 'create' || !entreprise?.id

  const [activeTab, setActiveTab] = useState(champInitial === 'cnps_employeur' ? 'legal_bj' : champInitial === 'adresse_postale' ? 'contact' : 'identite')
  const [saving, setSaving] = useState(false)
  const [secteursOuverts, setSecteursOuverts] = useState(false)
  const [secteurModifie, setSecteurModifie] = useState(false)
  useEffect(() => { if (saving && onOperationStart) return onOperationStart() }, [saving, onOperationStart])
  const [confirmerNumeroCnss, setConfirmerNumeroCnss] = useState(false)
  const [photoFile, setPhotoFile] = useState(null)
  const [photoPreview, setPhotoPreview] = useState(entreprise?.photo_url || entreprise?.logo_url || null)
  const fileInputRef = useRef(null)

  const [formData, setFormData] = useState(() => ({
    id: entreprise?.id || '',
    name: entreprise?.name || '',
    code: entreprise?.code || '',
    sector: entreprise?.sector || '',
    pays: entreprise?.country_code || '',
    devise: entreprise?.devise || entreprise?.currency || '',
    timezone: entreprise?.timezone || '',
    forme_juridique: entreprise?.forme_juridique || '',
    rcs: entreprise?.rcs || '',
    ifu: entreprise?.ifu || '',
    niu: entreprise?.niu || '',
    cnps_employeur: entreprise?.cnps_employeur || '',
    convention_collective: entreprise?.convention_collective || '',
    date_creation: entreprise?.date_creation || '',
    adresse_postale: entreprise?.adresse_postale || '',
    code_postal: entreprise?.code_postal || '',
    ville: entreprise?.ville || '',
    telephone: entreprise?.telephone || '',
    email: entreprise?.email || '',
    site_web: entreprise?.site_web || '',
    nombre_employes:
      entreprise?.nombre_employes != null ? String(entreprise.nombre_employes) : '',
    capital_social:
      entreprise?.capital_social != null ? String(entreprise.capital_social) : '',
    photo_url: entreprise?.photo_url || '',
    logo_url: entreprise?.logo_url || '',
  }))

  // Les sections suivent le pays sélectionné, y compris pendant la création.
  const codePays = formData.pays || null
  const isBJ = codePays === 'BJ'

  const enterpriseName = formData.name || 'Entreprise En-Check'
  const initials =
    `${formData.name?.[0] || ''}`.toUpperCase() || 'EC'

  const fullNameDisplay = enterpriseName
  const ancienNumeroCnss = (entreprise?.cnss_employer_number || '').trim()
  const numeroFicheInitial = (entreprise?.cnps_employeur || '').trim()
  const numeroFiche = formData.cnps_employeur.trim()
  const conflitNumeroCnss = isBJ && Boolean(ancienNumeroCnss && numeroFiche && ancienNumeroCnss !== numeroFiche)

  const handlePhotoSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast.error('Veuillez sélectionner une image valide')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("L'image est trop volumineuse (max 5 Mo)")
      return
    }
    setPhotoFile(file)
    const reader = new FileReader()
    reader.onloadend = () => setPhotoPreview(reader.result)
    reader.readAsDataURL(file)
  }

  const handleRemovePhoto = () => {
    setPhotoPreview(null)
    setPhotoFile(null)
    setFormData((prev) => ({ ...prev, photo_url: '', logo_url: '' }))
  }

  const uploadPhotoIfNeeded = async () => {
    if (!photoFile) return formData.photo_url || formData.logo_url || null
    const extension = photoFile.name.split('.').pop() || 'jpg'
    const safeCode = (formData.code || 'ent').replace(/[^a-zA-Z0-9_-]/g, '')
    const fileName = `${safeCode}-${Date.now()}.${extension}`
    const { error } = await supabase.storage
      .from('photos')
      .upload(fileName, photoFile, { cacheControl: '3600', upsert: true })
    if (error) {
      console.error('Erreur upload photo entreprise:', error)
      return formData.photo_url || formData.logo_url || null
    }
    const { data: urlData } = supabase.storage.from('photos').getPublicUrl(fileName)
    return urlData?.publicUrl || formData.photo_url || formData.logo_url || null
  }

  const handleSave = async (event) => {
    if (event) event.preventDefault()
    if (!canEdit) return false

    if (!formData.name.trim()) {
      toast.error('Le nom de l’entreprise est obligatoire')
      setActiveTab('identite')
      return
    }

    if (isBJ && !isCreate && (!Object.hasOwn(entreprise, 'cnps_employeur') || !Object.hasOwn(entreprise, 'cnss_employer_number'))) {
      toast.error('Les numéros CNSS n’ont pas pu être vérifiés. Rechargez la fiche avant de l’enregistrer.')
      return false
    }

    if (conflitNumeroCnss && numeroFiche !== numeroFicheInitial && !confirmerNumeroCnss) {
      toast.error('Confirmez la correction du numéro CNSS historique avant de l’enregistrer.')
      setActiveTab('legal_bj')
      return false
    }

    setSaving(true)
    try {
      const photoUrl = await uploadPhotoIfNeeded()

      const payload = {
        name: formData.name.trim() || null,
        ...(secteurModifie ? { sector: formData.sector.trim() || null } : {}),
        code: formData.code.trim() || null,
        country_code: formData.pays.trim() || null,
        currency: formData.devise.trim() || null,
        timezone: formData.timezone.trim() || null,
        logo_url: photoUrl,
        photo_url: photoUrl,
        matricule_prefix: formData.code.trim() || null,
        /* ⚖️ CHAMPS DE L'EMPLOYEUR */
        adresse_postale: formData.adresse_postale.trim() || null,
        code_postal: formData.code_postal.trim() || null,
        ville: formData.ville.trim() || null,
        telephone: formData.telephone.trim() || null,
        email: formData.email.trim() || null,
        site_web: formData.site_web.trim() || null,
        ifu: formData.ifu.trim() || null,
        niu: formData.niu.trim() || null,
        cnps_employeur: formData.cnps_employeur.trim() || null,
        convention_collective: formData.convention_collective.trim() || null,
        rcs: formData.rcs.trim() || null,
        forme_juridique: formData.forme_juridique.trim() || null,
        date_creation: formData.date_creation || null,
        capital_social:
          formData.capital_social === '' || formData.capital_social == null
            ? null
            : Number(formData.capital_social) || null,
        nombre_employes:
          formData.nombre_employes === '' || formData.nombre_employes == null
            ? null
            : parseInt(formData.nombre_employes, 10) || null,
        updated_at: new Date().toISOString(),
      }

      if (isCreate) {
        const { error } = await supabase
          .from('enterprises')
          .insert({ ...payload, is_active: true })
        if (error) throw error
        toast.success('Entreprise enregistrée')
      } else {
        // Comparer les deux sources même sans réconciliation : une autre
        // session a pu modifier le numéro pendant que la fiche était ouverte.
        if (isBJ) {
          const payloadBJ = conflitNumeroCnss && confirmerNumeroCnss
            ? { ...payload, cnss_employer_number: numeroFiche } : payload
          let requete = supabase.from('enterprises').update(payloadBJ).eq('id', entreprise.id)
          requete = entreprise.cnss_employer_number == null
            ? requete.is('cnss_employer_number', null)
            : requete.eq('cnss_employer_number', entreprise.cnss_employer_number)
          requete = entreprise.cnps_employeur == null
            ? requete.is('cnps_employeur', null)
            : requete.eq('cnps_employeur', entreprise.cnps_employeur)
          const { data, error } = await requete.select('id').maybeSingle()
          if (error) throw error
          if (!data) throw new Error('Les numéros ont changé ou ne sont pas accessibles. Rouvrez la fiche avant de confirmer.')
        } else {
          const { error } = await supabase.from('enterprises').update(payload).eq('id', entreprise.id)
          if (error) throw error
        }
        toast.success('Fiche employeur mise à jour')
      }

      if (onSaved) await onSaved()
      onClose()
      return true
    } catch (err) {
      toast.error(err.message || 'Erreur lors de l’enregistrement')
      return false
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div
        className="fiche-v2-overlay fiche-v2--postit"
        data-theme={darkMode ? 'dark' : 'light'}
        role="presentation"
        onClick={onClose}
      >
        <section
          className="fiche-v2-modal"
          role="dialog"
          aria-modal="true"
          aria-label={`Fiche employeur · ${fullNameDisplay}`}
          onClick={(event) => event.stopPropagation()}
        >
          {/* En-tête */}
          <header className="fiche-v2-header">
            <div className="fiche-v2-header-left">
              <span className="fiche-v2-header-vignette" aria-hidden="true">
                {photoPreview ? (
                  <img src={photoPreview} alt="" />
                ) : (
                  initials
                )}
              </span>
              <div className="fiche-v2-header-title">
                <h2>{isCreate ? '+ Nouvelle entreprise' : `Fiche Employeur · ${fullNameDisplay}`}</h2>
                <span>
                  {isCreate
                    ? 'Création du dossier employeur En-Check'
                    : `Identité, contact et réglementation · ${codePays || 'pays non renseigné'}`}
                </span>
              </div>
            </div>

            <div className="fiche-v2-header-actions">
              <button
                type="button"
                className="fiche-v2-close-btn"
                onClick={onClose}
                aria-label="Fermer la fiche employeur"
              >
                <X size={18} />
              </button>
            </div>
          </header>

          <form onSubmit={handleSave} style={{ display: 'contents' }}>
            <div className="fiche-v2-layout">
              {/* COLONNE GAUCHE : CARTE PASSEPORT EMPLOYEUR */}
              <aside className="fiche-v2-passport-col">
                <div className="fiche-v2-passport-card">
                  <div
                    className="fiche-v2-photo-ring"
                    onClick={() => canEdit && fileInputRef.current?.click()}
                    title={
                      canEdit
                        ? 'Cliquer pour ajouter ou remplacer le logo'
                        : fullNameDisplay
                    }
                  >
                    <div className="fiche-v2-photo-inner">
                      {photoPreview ? (
                        <img src={photoPreview} alt={fullNameDisplay} />
                      ) : (
                        <Camera size={28} />
                      )}
                    </div>
                    {canEdit && photoPreview && (
                      <button
                        type="button"
                        className="fiche-v2-remove-photo-btn"
                        onClick={handleRemovePhoto}
                      >
                        Retirer le logo
                      </button>
                    )}
                    {canEdit && (
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoSelect}
                        style={{ display: 'none' }}
                      />
                    )}
                  </div>

                  <h3 className="fiche-v2-emp-name">{fullNameDisplay}</h3>

                  <span className="fiche-v2-pill is-matricule">
                    #{formData.code || 'ENT-AUTO'}
                  </span>

                  <span className="fiche-v2-pill is-enterprise">
                    <Building2 size={13} />
                    <span>{enterpriseName}</span>
                  </span>

                  <span className="fiche-v2-pill is-contract">
                    <Globe size={12} />
                    <span>{formData.pays || 'Pays non renseigné'}</span>
                  </span>
                </div>
              </aside>

              {/* COLONNE DROITE : ONGLETS + CHAMPS */}
              <div className="fiche-v2-form-col">
                <div className="fiche-v2-tabs" role="tablist" aria-label="Sections de la fiche employeur">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'identite'}
                    className={`fiche-v2-tab-btn${activeTab === 'identite' ? ' is-active' : ''}`}
                    onClick={() => setActiveTab('identite')}
                  >
                    1. Identité
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={activeTab === 'contact'}
                    className={`fiche-v2-tab-btn${activeTab === 'contact' ? ' is-active' : ''}`}
                    onClick={() => setActiveTab('contact')}
                  >
                    2. Contact
                  </button>
                  {isBJ && (
                    <button
                      type="button"
                      role="tab"
                      aria-selected={activeTab === 'legal_bj'}
                      className={`fiche-v2-tab-btn${activeTab === 'legal_bj' ? ' is-active' : ''}`}
                      onClick={() => setActiveTab('legal_bj')}
                    >
                      <BeninSvg hauteur={14} className="fiche-v2-tab-benin" aria-hidden="true" />
                      3. Légal Bénin
                    </button>
                  )}
                  {!isCreate && <button type="button" role="tab" aria-selected={activeTab === 'conventions'} className={`fiche-v2-tab-btn${activeTab === 'conventions' ? ' is-active' : ''}`} onClick={() => setActiveTab('conventions')}><FileText size={14} aria-hidden="true" /> Conventions</button>}
                  {isBJ && !isCreate && <button type="button" role="tab" aria-selected={activeTab === 'amo'} className={`fiche-v2-tab-btn${activeTab === 'amo' ? ' is-active' : ''}`} onClick={() => setActiveTab('amo')}><BeninSvg hauteur={14} className="fiche-v2-tab-benin" aria-hidden="true" /> AMO salariés</button>}
                </div>

                {isBJ && !isCreate && activeTab === 'amo' && <section className="amo-fiche" aria-label="Gestion collective AMO"><div className="amo-fiche-drapeau"><DrapeauPays code="BJ" largeur={30} /><span>BÉNIN · FICHE PAYS</span></div><div className="amo-fiche-contenu"><p className="amo-fiche-alerte">Les nouvelles saisies créent des versions datées. Les couvertures antérieures à la première observation peuvent être inconnues ; vérifiez les périodes avant toute modification. Les bulletins établis ne sont pas modifiés.</p><fieldset disabled={!canEdit} onKeyDown={e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault() }} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}><CouvertureAmoEnMasse entrepriseId={entreprise.id} /></fieldset></div></section>}

                {!isCreate && activeTab === 'conventions' && <ConventionProfilEntreprise key={entreprise.id} enterpriseId={entreprise.id} countryCode={entreprise.country_code} sector={entreprise.sector} legacyName={entreprise.convention_collective} canEdit={canEdit} />}

                {/* ONGLET 1 : IDENTITÉ (10 champs, 2 colonnes de 5) */}
                {activeTab === 'identite' && (
                  <div className="fiche-v2-section-bj">
                    <div className="fiche-v2-section-head">
                      <div className="fiche-v2-section-titre">
                        <span className="fiche-v2-section-icone">
                          <Building2 size={20} strokeWidth={2} aria-hidden="true" />
                        </span>
                        <h3>Identité de l’employeur</h3>
                        <p className="fiche-v2-section-sous">
                          Les champs marqués * sont obligatoires
                        </p>
                      </div>
                      <div className="fiche-v2-tampon-rubrique">
                        RUBRIQUE · IDENTITÉ
                      </div>
                    </div>
                    <div className="fiche-v2-section-grid">
                      <div className="fiche-v2-field">
                        <label>
                          <Building2 size={13} strokeWidth={2} /> Nom de l’entreprise *
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.name}
                          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                          placeholder="Ex: SARL Baobab"
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <Hash size={13} strokeWidth={2} /> Code entreprise
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.code}
                          onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                          placeholder="Ex: EMP-001"
                        />
                      </div>
                      <div className="fiche-v2-field fiche-employeur-secteur" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setSecteursOuverts(false) }}>
                        <label htmlFor="fiche-employeur-secteur"><Building2 size={13} strokeWidth={2} /> Secteur d’activité</label>
                        <input id="fiche-employeur-secteur" type="text" disabled={!canEdit} value={formData.sector}
                          placeholder="Ex. : commerce, presse, agriculture…" autoComplete="off"
                          aria-expanded={secteursOuverts} aria-controls="fiche-employeur-secteurs-exemples"
                          onFocus={() => setSecteursOuverts(true)} onClick={() => setSecteursOuverts(true)}
                          onKeyDown={(event) => { if (event.key === 'Escape') setSecteursOuverts(false) }}
                          onChange={(event) => { setFormData({ ...formData, sector: event.target.value }); setSecteurModifie(true); setSecteursOuverts(true) }} />
                        <small>Choisissez un exemple ou saisissez votre activité. Enregistrez pour actualiser les pistes de conventions.</small>
                        {secteursOuverts && canEdit && <div id="fiche-employeur-secteurs-exemples" className="fiche-employeur-secteurs-exemples" aria-label="Exemples de secteurs">
                          <strong>Exemples de secteurs</strong>
                          <div>{SECTEURS_EXEMPLES.map((secteur) => <button key={secteur} type="button" onClick={() => { setFormData({ ...formData, sector: secteur }); setSecteurModifie(true); setSecteursOuverts(false) }}>{secteur}</button>)}</div>
                        </div>}
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <Globe size={13} strokeWidth={2} /> Pays
                        </label>
                        <input
                          type="text"
                          disabled
                          value={formData.pays || 'non renseigné'}
                        />
                        <small>
                          Le pays conditionne les règles légales (fiscalité,
                          devise, jours fériés, temps de travail).
                        </small>
                      </div>
                      {!isBJ ? <>
                      <div className="fiche-v2-field">
                        <label>
                          <FileText size={13} strokeWidth={2} /> Forme juridique *
                        </label>
                        <select
                          disabled={!canEdit}
                          value={formData.forme_juridique}
                          onChange={(e) =>
                            setFormData({ ...formData, forme_juridique: e.target.value })}
                        >
                          <option value="">Non précisé</option>
                          {FORMES_JURIDIQUES_SUGGEREES.map((f) => (
                            <option key={f} value={f}>{f}</option>
                          ))}
                        </select>
                        <small>SARL, SA, SAS, EURL, GIE…</small>
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <Shield size={13} strokeWidth={2} /> RCS *
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.rcs}
                          onChange={(e) => setFormData({ ...formData, rcs: e.target.value })}
                          placeholder="Registre du Commerce"
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <CreditCard size={13} strokeWidth={2} /> IFU *
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.ifu}
                          onChange={(e) => setFormData({ ...formData, ifu: e.target.value })}
                          placeholder="Identifiant Fiscal Unique"
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <CreditCard size={13} strokeWidth={2} /> NIU *
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.niu}
                          onChange={(e) => setFormData({ ...formData, niu: e.target.value })}
                          placeholder="Numéro d’Identification Unique"
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <Shield size={13} strokeWidth={2} /> CNPS employeur *
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.cnps_employeur}
                          onChange={(e) => { setConfirmerNumeroCnss(false); setFormData({ ...formData, cnps_employeur: e.target.value }) }}
                          placeholder="Immatriculation CNSS"
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <Calendar size={13} strokeWidth={2} /> Date de création *
                        </label>
                        <input
                          type="date"
                          disabled={!canEdit}
                          value={formData.date_creation}
                          onChange={(e) => setFormData({ ...formData, date_creation: e.target.value })}
                        />
                      </div>
                      </> : <p className="fiche-v2-field is-full">Les informations légales sont regroupées dans <button type="button" className="fiche-v2-lien-section" onClick={() => setActiveTab('legal_bj')}>Légal Bénin</button>.</p>}
                      <div className="fiche-v2-field">
                        <label>
                          <CreditCard size={13} strokeWidth={2} /> Devise
                        </label>
                        <select
                          disabled={!canEdit}
                          value={formData.devise}
                          onChange={(e) => setFormData({ ...formData, devise: e.target.value })}
                        >
                          <option value="">Non précisé</option>
                          {DEVISES_SUGGEREES.map((d) => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                        <small>Devise de facturation et de paie.</small>
                      </div>
                    </div>
                  </div>
                )}

                {/* ONGLET 2 : CONTACT (10 champs, 2 colonnes de 5) */}
                {activeTab === 'contact' && (
                  <div className="fiche-v2-section-bj">
                    <div className="fiche-v2-section-head">
                      <div className="fiche-v2-section-titre">
                        <span className="fiche-v2-section-icone">
                          <MapPin size={20} strokeWidth={2} aria-hidden="true" />
                        </span>
                        <h3>Contact & localisation</h3>
                        <p className="fiche-v2-section-sous">
                          Adresse, téléphone, email, fuseau horaire, effectif
                        </p>
                      </div>
                      <div className="fiche-v2-tampon-rubrique">
                        RUBRIQUE · CONTACT
                      </div>
                    </div>
                    <div className="fiche-v2-section-grid">
                      <div className="fiche-v2-field">
                        <label>
                          <MapPin size={13} strokeWidth={2} /> Adresse postale *
                        </label>
                        <input
                          type="text"
                          autoFocus={champInitial === 'adresse_postale'}
                          disabled={!canEdit}
                          value={formData.adresse_postale}
                          onChange={(e) => setFormData({ ...formData, adresse_postale: e.target.value })}
                          placeholder="Quartier, rue, numéro…"
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <CreditCard size={13} strokeWidth={2} /> Code postal
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.code_postal}
                          onChange={(e) => setFormData({ ...formData, code_postal: e.target.value })}
                          placeholder="Ex: 12345"
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <MapPin size={13} strokeWidth={2} /> Ville *
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.ville}
                          onChange={(e) => setFormData({ ...formData, ville: e.target.value })}
                          placeholder="Ex: Cotonou"
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <Phone size={13} strokeWidth={2} /> Téléphone *
                        </label>
                        <input
                          type="tel"
                          disabled={!canEdit}
                          value={formData.telephone}
                          onChange={(e) => setFormData({ ...formData, telephone: e.target.value })}
                          placeholder="+229 XX XX XX XX"
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <Mail size={13} strokeWidth={2} /> Email *
                        </label>
                        <input
                          type="email"
                          disabled={!canEdit}
                          value={formData.email}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          placeholder="contact@entreprise.com"
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <Globe size={13} strokeWidth={2} /> Site web
                        </label>
                        <input
                          type="url"
                          disabled={!canEdit}
                          value={formData.site_web}
                          onChange={(e) => setFormData({ ...formData, site_web: e.target.value })}
                          placeholder="https://entreprise.com"
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <Clock size={13} strokeWidth={2} /> Fuseau horaire
                        </label>
                        <input
                          type="text"
                          disabled
                          value={formData.timezone || 'non renseigné'}
                        />
                        <small>Fuseau de l’entreprise, utilisé pour les dates d’effet.</small>
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <User size={13} strokeWidth={2} /> Nombre d’employés *
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={!canEdit}
                          value={formData.nombre_employes}
                          onChange={(e) => setFormData({ ...formData, nombre_employes: e.target.value })}
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <CreditCard size={13} strokeWidth={2} /> Capital social
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={!canEdit}
                          value={formData.capital_social}
                          onChange={(e) => setFormData({ ...formData, capital_social: e.target.value })}
                          placeholder="En XOF"
                        />
                        <small>Capital social de l’entreprise.</small>
                      </div>
                      <div className="fiche-v2-field is-full">
                        <label>
                          <User size={13} strokeWidth={2} /> Logo / photo
                        </label>
                        <div
                          className="fiche-v2-photo-upload"
                          onClick={() => canEdit && fileInputRef.current?.click()}
                          title={
                            canEdit
                              ? 'Cliquer pour ajouter ou remplacer le logo'
                              : 'Logo de l’entreprise'
                          }
                        >
                          <div className="fiche-v2-photo-inner">
                            {photoPreview ? (
                              <img src={photoPreview} alt="Logo de l’entreprise" />
                            ) : (
                              <Camera size={28} />
                            )}
                          </div>
                          {canEdit && photoPreview && (
                            <button
                              type="button"
                              className="fiche-v2-remove-photo-btn"
                              onClick={handleRemovePhoto}
                            >
                              Retirer le logo
                            </button>
                          )}
                          {canEdit && (
                            <input
                              ref={fileInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handlePhotoSelect}
                              style={{ display: 'none' }}
                            />
                          )}
                        </div>
                        <small>Affiché en tête de fiche (max 5 Mo).</small>
                      </div>
                    </div>
                  </div>
                )}

                {/* ONGLET 3 : LÉGAL BÉNIN (10 champs, 2 colonnes de 5) */}
                {isBJ && activeTab === 'legal_bj' && (
                  <div className="fiche-v2-section-bj">
                    <div className="fiche-v2-section-head">
                      <BeninSvg hauteur={16} className="fiche-v2-benin-icone" />
                      <div className="fiche-v2-section-titre">
                        <span className="fiche-v2-section-icone">
                          <Award size={20} strokeWidth={2} aria-hidden="true" />
                        </span>
                        <h3>Réglementation — Bénin</h3>
                        <p className="fiche-v2-section-sous">
                          Mentions légales de l’employeur (Code du travail,
                          CNSS, CCT 2005)
                        </p>
                      </div>
                      <div className="fiche-v2-tampon-rubrique">
                        RUBRIQUE · LÉGAL BÉNIN
                      </div>
                    </div>
                    <div className="fiche-v2-section-grid">
                      <div className="fiche-v2-field">
                        <label>
                          <Shield size={13} strokeWidth={2} /> CNSS employeur
                        </label>
                        <input
                          type="text"
                          autoFocus={champInitial === 'cnps_employeur'}
                          disabled={!canEdit}
                          value={formData.cnps_employeur}
                          onChange={(e) => { setConfirmerNumeroCnss(false); setFormData({ ...formData, cnps_employeur: e.target.value }) }}
                          placeholder="Immatriculation CNSS"
                        />
                        <small>Déclaration sociale périodique (CNSS).</small>
                        {conflitNumeroCnss && <div role="alert">
                          <small>Un numéro historique différent existe : {ancienNumeroCnss}. Vérifiez-le avant de corriger.</small>
                          <label>
                            <input type="checkbox" checked={confirmerNumeroCnss} disabled={!canEdit}
                              onChange={(e) => setConfirmerNumeroCnss(e.target.checked)} />
                            Je confirme utiliser le numéro de cette fiche et corriger le numéro historique.
                          </label>
                        </div>}
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <FileText size={13} strokeWidth={2} /> Convention collective
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.convention_collective || ''}
                          onChange={(e) =>
                            setFormData({ ...formData, convention_collective: e.target.value })}
                          placeholder="CCT générale 2005 ou branche"
                        />
                        <small>CCT applicable à l’entreprise.</small>
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <CreditCard size={13} strokeWidth={2} /> IFU
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.ifu}
                          onChange={(e) => setFormData({ ...formData, ifu: e.target.value })}
                        />
                        <small>Identifiant Fiscal Unique.</small>
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <CreditCard size={13} strokeWidth={2} /> NIU
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.niu}
                          onChange={(e) => setFormData({ ...formData, niu: e.target.value })}
                        />
                        <small>Numéro d’Identification Unique.</small>
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <Shield size={13} strokeWidth={2} /> RCS
                        </label>
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={formData.rcs}
                          onChange={(e) => setFormData({ ...formData, rcs: e.target.value })}
                        />
                        <small>Registre du Commerce et des Sociétés.</small>
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <CreditCard size={13} strokeWidth={2} /> Forme juridique
                        </label>
                        <select
                          disabled={!canEdit}
                          value={formData.forme_juridique}
                          onChange={(e) => setFormData({ ...formData, forme_juridique: e.target.value })}
                        >
                          <option value="">Non précisé</option>
                          {formData.forme_juridique && !FORMES_JURIDIQUES_SUGGEREES.includes(formData.forme_juridique) && <option value={formData.forme_juridique}>{formData.forme_juridique}</option>}
                          {FORMES_JURIDIQUES_SUGGEREES.map((f) => <option key={f} value={f}>{f}</option>)}
                        </select>
                        <small>SARL, SA, SAS, EURL, GIE…</small>
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <Calendar size={13} strokeWidth={2} /> Date de création
                        </label>
                        <input
                          type="date"
                          disabled={!canEdit}
                          value={formData.date_creation}
                          onChange={(e) => setFormData({ ...formData, date_creation: e.target.value })}
                        />
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <User size={13} strokeWidth={2} /> Nombre d’employés
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={!canEdit}
                          value={formData.nombre_employes}
                          onChange={(e) => setFormData({ ...formData, nombre_employes: e.target.value })}
                        />
                        <small>Effectif de l’entreprise.</small>
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <CreditCard size={13} strokeWidth={2} /> Capital social
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          disabled={!canEdit}
                          value={formData.capital_social}
                          onChange={(e) => setFormData({ ...formData, capital_social: e.target.value })}
                        />
                        <small>En XOF.</small>
                      </div>
                      <div className="fiche-v2-field">
                        <label>
                          <MapPin size={13} strokeWidth={2} /> Pays
                        </label>
                        <input
                          type="text"
                          disabled
                          value={formData.pays || 'BJ'}
                        />
                        <small>Le pays conditionne les règles légales.</small>
                      </div>
                    </div>
                  </div>
                )}

              </div>
            </div>

            {/* Pied de modale */}
            <footer className="fiche-v2-footer">
              <button
                type="button"
                className="fiche-v2-btn-cancel"
                onClick={onClose}
              >
                Annuler
              </button>
              {canEdit && activeTab !== 'amo' && activeTab !== 'conventions' && (
                <button
                  type="submit"
                  className="fiche-v2-btn-save"
                  disabled={saving}
                >
                  {saving ? 'Enregistrement…' : 'Enregistrer l’employeur'}
                </button>
              )}
            </footer>
          </form>
        </section>
      </div>
    </>
  )
}
