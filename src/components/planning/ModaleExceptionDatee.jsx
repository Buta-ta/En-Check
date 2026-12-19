// Variante de la fenêtre Planning pour une seule exception partagée. Elle ne
// passe jamais par l'enregistrement historique de l'horaire récurrent.
import { useEffect, useRef, useState } from 'react'
import { Palette, X, Save, CalendarRange, Repeat, FileText } from 'lucide-react'
import { chargerExceptionsHoraireDatees } from '../../services/exceptionsHoraireDatees'
import { validerTitreCartePlanning } from '../../services/titresCartesPlanning'

function aujourdHui(fuseau) {
  if (!fuseau) return null
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: fuseau, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date())
    const p = Object.fromEntries(parts.map(x => [x.type, x.value]))
    return `${p.year}-${p.month}-${p.day}`
  } catch { return null }
}
const minutes = valeur => /^([01]\d|2[0-3]):[0-5]\d$/.test(valeur || '') ? Number(valeur.slice(0, 2)) * 60 + Number(valeur.slice(3)) : null
const duree = (a, b) => (b - a + 1440) % 1440
function erreurHoraire(form) {
  if (!['travail', 'repos', 'entreprise'].includes(form.etat)) return 'Choisissez un statut pour cette date.'
  if (form.etat !== 'travail') return ''
  const d = minutes(form.debut), f = minutes(form.fin)
  if (d === null || f === null || d === f) return 'Renseignez une arrivée et un départ différents.'
  if (form.pause) {
    const pd = minutes(form.pause_debut), pf = minutes(form.pause_fin)
    if (pd === null || pf === null || pd === pf || duree(d, pd) + duree(pd, pf) > duree(d, f)) return 'La pause doit être complète et comprise dans le service.'
  }
  return ''
}
function resumeException(version) {
  if (!version) return 'Aucune exception datée'
  if (version.etat === 'repos') return 'Repos'
  if (version.etat === 'entreprise') return 'Suivre l’entreprise'
  if (version.etat === 'travail') return `Horaire ${version.horaire?.debut || '—'}–${version.horaire?.fin || '—'}`
  return 'État illisible'
}
const teinteValide = valeur => typeof valeur === 'string' && /^#[0-9a-fA-F]{6}$/.test(valeur) ? valeur.toUpperCase() : null
const champsFormulaire = ['etat', 'debut', 'fin', 'pause', 'pause_debut', 'pause_fin']
function memeFormulaire(a, b) {
  return !!a && !!b && champsFormulaire.every(cle => a[cle] === b[cle])
}

export default function ModaleExceptionDatee({ client, employe, date, fuseau, initial = null, horaireApplique = null, revisionAttendue = null, palette = [], couleurInitiale = null, couleurHabituelle = null, titreInitial = '', statutTitre = 'chargement', onEnregistrerTitre, onRechargerTitre, onEnregistrerCouleur, onPlusieursDates, onHoraireRecurrent, onClose, onActualiser }) {
  const [etat, setEtat] = useState({ statut: 'chargement' })
  const [form, setForm] = useState(null)
  const [formInitial, setFormInitial] = useState(null)
  const [couleurCase, setCouleurCase] = useState(() => teinteValide(couleurInitiale))
  const [couleurEnregistree, setCouleurEnregistree] = useState(() => teinteValide(couleurInitiale))
  const [erreurCouleur, setErreurCouleur] = useState('')
  const [titreCarte, setTitreCarte] = useState(() => typeof titreInitial === 'string' ? titreInitial : '')
  const [titreInitialEnregistre, setTitreInitialEnregistre] = useState(() => typeof titreInitial === 'string' ? titreInitial : '')
  const [erreurTitre, setErreurTitre] = useState('')
  const [infoTitre, setInfoTitre] = useState('')
  const [relectureTitre, setRelectureTitre] = useState(false)
  const [saving, setSaving] = useState(false)
  const [autorisation, setAutorisation] = useState(null)
  const [motif, setMotif] = useState('')
  const [confirmation, setConfirmation] = useState(false)
  const [historique, setHistorique] = useState({ statut: 'chargement', lignes: [] })
  const verrou = useRef(false), actif = useRef(true), fermerRef = useRef(null)
  useEffect(() => {
    actif.current = true
    const precedent = document.activeElement
    fermerRef.current?.focus()
    return () => { actif.current = false; precedent?.focus?.() }
  }, [])
  useEffect(() => {
    if (statutTitre !== 'pret') return
    const valeur = typeof titreInitial === 'string' ? titreInitial : ''
    setTitreCarte(valeur)
    setTitreInitialEnregistre(valeur)
    setErreurTitre('')
    setInfoTitre('')
  }, [statutTitre, titreInitial, employe.id, date])
  useEffect(() => {
    let vivant = true
    chargerExceptionsHoraireDatees(client, [employe], date, date).then(resultat => {
      const personne = resultat.parEmploye?.[employe.id], jour = personne?.jours?.[date]
      if (personne?.statut !== 'disponible' || !jour || !Number.isInteger(jour.revision) || jour.revision < 0) throw new Error('Exception indisponible')
      if (revisionAttendue !== null && (!Number.isInteger(revisionAttendue) || jour.statut !== 'present' || jour.revision !== revisionAttendue)) {
        throw new Error('Exception modifiée depuis la lecture du planning')
      }
      if (!vivant) return
      if (jour.statut === 'absent' && jour.revision === 0) {
        const mode = ['travail', 'repos', 'entreprise'].includes(initial?.etat) ? initial.etat : ''
        const formulaire = { etat: mode, debut: initial?.debut || '', fin: initial?.fin || '', pause: initial?.pause === true, pause_debut: initial?.pause_debut || '', pause_fin: initial?.pause_fin || '' }
        setForm(formulaire); setFormInitial(formulaire)
        setEtat({ statut: 'pret', revision: 0 })
        return
      }
      if (jour.statut !== 'present' || jour.revision < 1) throw new Error('Exception illisible')
      const mode = jour.source === 'entreprise' ? 'entreprise' : jour.etat
      if (!['entreprise', 'travail', 'repos'].includes(mode)) throw new Error('Exception illisible')
      const formulaire = { etat: mode, debut: jour.debut || '', fin: jour.fin || '', pause: jour.pause === true, pause_debut: jour.pause_debut || '', pause_fin: jour.pause_fin || '' }
      setForm(formulaire); setFormInitial(formulaire)
      setEtat({ statut: 'pret', revision: jour.revision })
    }).catch(() => { if (vivant) setEtat({ statut: 'erreur', message: 'Impossible de relire cette exception. Fermez puis réessayez : aucune modification n’a été enregistrée.' }) })
    return () => { vivant = false }
  }, [client, employe, date, initial, revisionAttendue])
  useEffect(() => {
    let vivant = true
    client.rpc('encheck_planning_exception_historique_lire', {
      p_enterprise: employe.enterprise_id, p_employee: employe.id, p_du: date, p_au: date,
    }).then(({ data, error }) => {
      if (error || !data || data.complet !== true || data.du !== date || data.au !== date || !Array.isArray(data.historique)) throw new Error('Historique indisponible')
      if (vivant) setHistorique({ statut: 'pret', lignes: data.historique })
    }).catch(() => { if (vivant) setHistorique({ statut: 'indisponible', lignes: [] }) })
    return () => { vivant = false }
  }, [client, employe.enterprise_id, employe.id, date])
  // Le contrat de correction n'est jamais assimilé à l'ancien : en cas de
  // refus, absence ou réponse partielle aucune écriture passée n'est tentée.
  const jourActuel = aujourdHui(fuseau)
  const retroactif = !!jourActuel && date <= jourActuel
  const cleAutorisation = JSON.stringify([employe.enterprise_id, employe.id, date])
  useEffect(() => {
    if (!retroactif) return undefined
    let vivant = true
    client.rpc('encheck_planning_correction_v1_preparer', { p_enterprise: employe.enterprise_id, p_employee: employe.id, p_jour: date }).then(({ data, error }) => {
      if (error) throw error
      if (!data || data.protection_active !== true || data.entreprise_id !== employe.enterprise_id || data.employee_id !== employe.id || data.jour !== date ||
          typeof data.autorise !== 'boolean' || typeof data.motif_requis !== 'boolean' || typeof data.bulletin_protege !== 'boolean') throw new Error('Contrat non confirmé')
      if (vivant) setAutorisation({ ...data, cle: cleAutorisation })
    }).catch(() => { if (vivant) setAutorisation({ cle: cleAutorisation, indisponible: true }) })
    return () => { vivant = false }
  }, [client, employe.enterprise_id, employe.id, date, retroactif, cleAutorisation])
  const droit = autorisation?.cle === cleAutorisation ? autorisation : null
  const modifiable = !!jourActuel && (!retroactif || droit?.autorise === true)
  const fermer = () => { if (!verrou.current) onClose() }
  useEffect(() => {
    const touche = e => {
      if (e.key === 'Escape') { e.stopPropagation(); fermer(); return }
      if (e.key !== 'Tab') return
      const dialog = fermerRef.current?.closest('[role="dialog"]')
      const elements = [...(dialog?.querySelectorAll('button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled)') || [])]
      if (elements.length && e.shiftKey && document.activeElement === elements[0]) { e.preventDefault(); elements[elements.length - 1].focus() }
      else if (elements.length && !e.shiftKey && document.activeElement === elements[elements.length - 1]) { e.preventDefault(); elements[0].focus() }
    }
    document.addEventListener('keydown', touche)
    return () => document.removeEventListener('keydown', touche)
  })
  const changer = valeurs => setForm(f => ({ ...f, ...valeurs }))
  const changerCouleur = valeur => {
    setCouleurCase(teinteValide(valeur))
    setErreurCouleur('')
    setEtat(e => ({ ...e, message: '' }))
  }
  const rechargerTitreCarte = async () => {
    if (relectureTitre || typeof onRechargerTitre !== 'function') return
    setRelectureTitre(true)
    setErreurTitre('')
    try {
      await onRechargerTitre()
    } catch {
      if (actif.current) setErreurTitre('Lecture du titre impossible. Fermez puis rouvrez la case après avoir réessayé le Planning.')
    } finally {
      if (actif.current) setRelectureTitre(false)
    }
  }
  const formulaireModifie = form && formInitial ? !memeFormulaire(form, formInitial) : false
  const couleurModifiee = couleurCase !== couleurEnregistree
  const titreValide = validerTitreCartePlanning(titreCarte)
  const titreModifie = statutTitre === 'pret' && !titreValide.error &&
    (titreValide.titre || '') !== titreInitialEnregistre
  // Une couleur ou un titre seuls ne crée pas d'exception et ne font pas avancer
  // sa révision. Le titre a sa propre RPC et ne change jamais les heures.
  const exceptionAEnregistrer = Boolean(form) &&
    (!couleurModifiee || formulaireModifie) && (!titreModifie || formulaireModifie)
  const peutEnregistrerException = exceptionAEnregistrer && etat.statut === 'pret' && modifiable &&
    ['travail', 'repos', 'entreprise'].includes(form?.etat)
  const peutEnregistrerCouleurSeule = couleurModifiee && !formulaireModifie && typeof onEnregistrerCouleur === 'function'
  const peutEnregistrerTitre = titreModifie && typeof onEnregistrerTitre === 'function'
  const peutEnregistrer = (!couleurModifiee || typeof onEnregistrerCouleur === 'function') &&
    (peutEnregistrerException || peutEnregistrerCouleurSeule || peutEnregistrerTitre)
  const changerDePortee = async destination => {
    if (verrou.current || saving || etat.statut !== 'pret' || !form) return
    if (titreCarte !== titreInitialEnregistre) {
      setErreurTitre('Enregistrez le titre de cette case avant de changer la portée de modification.')
      return
    }
    if (destination === 'dates' && (!jourActuel || date <= jourActuel)) {
      setErreurCouleur('Les modifications sur plusieurs dates sont réservées aux dates futures. Utilisez cette date uniquement pour une correction protégée.')
      return
    }
    const continuer = destination === 'dates' ? onPlusieursDates : onHoraireRecurrent
    if (typeof continuer !== 'function') return
    verrou.current = true
    setSaving(true)
    setErreurCouleur('')
    try {
      // La couleur choisie dans cet écran reste datée. On la confirme avant de
      // changer de parcours, mais on ne la transforme jamais en couleur de modèle
      // ou en couleur récurrente.
      if (couleurModifiee) {
        if (typeof onEnregistrerCouleur !== 'function') throw new Error('La couleur de cette date ne peut pas être confirmée ; le changement de portée n’a pas été ouvert.')
        const resultat = await onEnregistrerCouleur({ employeeId: employe.id, date, color: couleurCase })
        if (resultat?.ok === false) throw new Error(resultat.message || 'La couleur de cette date n’a pas été enregistrée.')
        setCouleurEnregistree(couleurCase)
      }
      continuer({
        form: { ...form },
        date,
        employe,
        horaireApplique,
      })
    } catch (error) {
      if (actif.current) setErreurCouleur(error?.message || 'Impossible d’ouvrir ce parcours. La couleur horaire n’a pas été propagée.')
    } finally {
      verrou.current = false
      if (actif.current) setSaving(false)
    }
  }
  const enregistrer = async () => {
    if (verrou.current) return
    const couleurAEnregistrer = couleurCase !== couleurEnregistree
    const formulaireAChange = form && formInitial ? !memeFormulaire(form, formInitial) : false
    const validationTitre = validerTitreCartePlanning(titreCarte)
    const titreAEnregistrer = statutTitre === 'pret' && !validationTitre.error &&
      (validationTitre.titre || '') !== titreInitialEnregistre
    if (statutTitre === 'pret' && validationTitre.error && titreCarte !== titreInitialEnregistre) {
      setErreurTitre(validationTitre.error)
      return
    }
    const ecrireException = Boolean(form) &&
      (!couleurAEnregistrer || Boolean(formulaireAChange)) && (!titreAEnregistrer || Boolean(formulaireAChange))
    if (!ecrireException && !couleurAEnregistrer && !titreAEnregistrer) return
    if (couleurAEnregistrer && typeof onEnregistrerCouleur !== 'function') return
    if (titreAEnregistrer && typeof onEnregistrerTitre !== 'function') return
    const jourAuMomentDeLEnregistrement = aujourdHui(fuseau)
    if (ecrireException && (etat.statut !== 'pret' || !form || !modifiable || !jourAuMomentDeLEnregistrement)) return
    // Si la date vient de devenir courante, ne jamais emprunter l'ancien RPC.
    const estRetroactif = ecrireException && date <= jourAuMomentDeLEnregistrement
    if (estRetroactif && (!retroactif || droit?.autorise !== true)) return
    if (ecrireException) {
      if (estRetroactif && (date < jourActuel || droit.motif_requis || droit.bulletin_protege) && !motif.trim()) { setEtat(e => ({ ...e, message: 'Renseignez un motif pour cette correction.' })); return }
      if (estRetroactif && droit.bulletin_protege && !confirmation) { setEtat(e => ({ ...e, message: 'Confirmez avoir pris connaissance du bulletin établi.' })); return }
      const erreur = erreurHoraire(form)
      if (erreur) { setEtat(e => ({ ...e, message: erreur })); return }
    }
    const horaire = ecrireException && form.etat === 'travail'
      ? { debut: form.debut, fin: form.fin, pause: form.pause, ...(form.pause ? { pause_debut: form.pause_debut, pause_fin: form.pause_fin } : {}) }
      : null
    const etatAvant = etat
    let couleurConfirmee = false
    let titreConfirme = false
    let exceptionDemarree = false
    verrou.current = true
    setSaving(true)
    setErreurCouleur('')
    setErreurTitre('')
    setInfoTitre('')
    if (ecrireException) setEtat(e => ({ ...e, statut: 'ecriture', message: '' }))
    else setEtat(e => ({ ...e, message: '' }))
    try {
      if (couleurAEnregistrer) {
        const couleurResultat = await onEnregistrerCouleur({ employeeId: employe.id, date, color: couleurCase })
        if (couleurResultat?.ok === false) {
          const erreur = new Error(couleurResultat.message || 'La couleur de cette case n’a pas été enregistrée.')
          erreur.erreurCouleurPlanning = true
          throw erreur
        }
        couleurConfirmee = true
        setCouleurEnregistree(couleurCase)
      }
      if (titreAEnregistrer) {
        let resultatTitre
        try {
          resultatTitre = await onEnregistrerTitre({ employeeId: employe.id, date, titre: validationTitre.titre })
        } catch (erreur) {
          const erreurTitreCarte = new Error(erreur?.message || 'Réponse de sauvegarde du titre non confirmée.')
          erreurTitreCarte.erreurTitreCarte = true
          throw erreurTitreCarte
        }
        if (resultatTitre?.ok !== true) {
          const erreurTitreCarte = new Error(resultatTitre?.message || 'Le titre de cette case n’a pas été confirmé. Fermez puis rouvrez la case pour vérifier avant de réessayer.')
          erreurTitreCarte.erreurTitreCarte = true
          throw erreurTitreCarte
        }
        titreConfirme = true
        const titreConfirmeTexte = typeof resultatTitre.titre === 'string' ? resultatTitre.titre : validationTitre.titre || ''
        setTitreCarte(titreConfirmeTexte)
        setTitreInitialEnregistre(titreConfirmeTexte)
        setInfoTitre(titreConfirmeTexte
          ? 'Titre enregistré uniquement sur cette case ; le modèle partagé et les heures n’ont pas été modifiés.'
          : 'Titre retiré de cette case ; le nom de l’horaire réapparaît. Les heures n’ont pas été modifiées.')
      }
      if (ecrireException) {
        exceptionDemarree = true
        const resultat = estRetroactif
          ? await client.rpc('encheck_planning_exception_corriger_v1', {
            p_enterprise: employe.enterprise_id, p_employee: employe.id, p_jour: date, p_revision: etat.revision,
            p_etat: form.etat, p_horaire: horaire, p_motif: motif.trim() || null, p_confirmation: confirmation,
          })
          : await client.rpc('encheck_horaire_exception_datee_enregistrer', {
            p_enterprise: employe.enterprise_id, p_employee: employe.id,
            p_jours: [{ date, revision_attendue: etat.revision, etat: form.etat, horaire }],
          })
        if (resultat.error) throw resultat.error
        const data = resultat.data
        const ok = estRetroactif
          ? data?.enregistre === true && data.date === date && data.revision === etat.revision + 1
          : data?.enregistre === true && Array.isArray(data.jours) && data.jours.length === 1 && data.jours[0]?.date === date && data.jours[0]?.revision === etat.revision + 1
        if (!ok) throw new Error('Réponse non confirmée')
      }
      if (actif.current) {
        if (ecrireException) onActualiser()
        onClose()
      }
    } catch (error) {
      if (actif.current) {
        if (error?.erreurTitreCarte === true) {
          setEtat(etatAvant)
          setErreurTitre(error.message || 'Le titre de cette case n’a pas été confirmé. Fermez puis rouvrez la case pour vérifier avant de réessayer.')
          if (couleurConfirmee) setInfoTitre('La couleur de cette date a été enregistrée séparément ; aucune modification horaire n’a été envoyée.')
        } else if (couleurAEnregistrer && !couleurConfirmee) {
          if (ecrireException) setEtat({ ...etatAvant, message: '' })
          setErreurCouleur(error?.erreurCouleurPlanning === true
            ? error.message
            : 'La couleur de cette case n’a pas été confirmée. Aucune modification de l’exception horaire n’a été envoyée.')
        } else {
          if (exceptionDemarree) onActualiser()
          setEtat({
            statut: 'incertain',
            message: titreConfirme && exceptionDemarree
              ? 'Le titre de cette case a été enregistré séparément, mais l’exception horaire n’est pas confirmée. Fermez puis rouvrez la case pour vérifier son état avant de réessayer.'
              : couleurConfirmee && exceptionDemarree
                ? 'La couleur de cette case a été enregistrée séparément, mais l’exception horaire n’est pas confirmée. Fermez puis rouvrez la case pour vérifier son état avant de réessayer.'
                : 'Enregistrement non confirmé ou conflit. Fermez puis rouvrez la case pour vérifier son état avant de réessayer.',
          })
        }
      }
    } finally {
      verrou.current = false
      if (actif.current) setSaving(false)
    }
  }
  const dateComplete = new Date(`${date}T00:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  const nomEmploye = [employe.first_name, employe.last_name].filter(Boolean).join(' ')
  const sourceAppliquee = horaireApplique?.source === 'assigned_schedule'
    ? `Horaire repris du modèle « ${horaireApplique.name || 'Modèle entreprise'} »`
    : horaireApplique?.source === 'default'
      ? `Horaire repris du planning général${horaireApplique.name ? ` « ${horaireApplique.name} »` : ''}`
    : horaireApplique?.isSharedException
      ? 'Exception datée actuellement appliquée'
      : horaireApplique?.source === 'custom'
        ? 'Horaire habituel personnalisé du collaborateur'
        : horaireApplique?.name || 'Horaire actuellement appliqué'
  const multiDatesPossible = etat.statut === 'pret' && Boolean(jourActuel) && date > jourActuel && !saving
  return <div className="sk-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) fermer() }}>
    <section className="sk-modal-box sk-modal-box--defilable" role="dialog" aria-modal="true" aria-labelledby="exception-date-titre" onClick={e => e.stopPropagation()}>
      <div className="sk-modal-head"><div><h2 id="exception-date-titre" className="sk-modal-title">Ajuster cette date</h2><span className="sk-modal-sub">{nomEmploye} · {dateComplete}</span></div><button ref={fermerRef} type="button" className="sk-back-btn" aria-label="Fermer" onClick={fermer} disabled={saving}><X size={16} /></button></div>
      <div className="sk-modal-body">
        {horaireApplique && <section className="sk-date-horaire-applique" aria-label="Horaire actuellement appliqué">
          <span>{sourceAppliquee}</span>
          <strong>{horaireApplique.isRest ? 'Repos' : horaireApplique.start_time && horaireApplique.end_time ? `${horaireApplique.start_time.slice(0, 5)}–${horaireApplique.end_time.slice(0, 5)}${horaireApplique.has_break ? ` · pause ${horaireApplique.break_start?.slice(0, 5)}–${horaireApplique.break_end?.slice(0, 5)}` : ''}` : 'Aucun horaire affiché pour cette date'}</strong>
        </section>}
        <p className="sk-modal-note">Le titre de carte, les heures et la couleur sont indépendants du modèle partagé. Le titre et la couleur restent attachés à cette date seulement.</p>
        <section className="sk-date-titre-carte" aria-labelledby="exception-titre-carte-label">
          <label className="sk-field-label" id="exception-titre-carte-label" htmlFor="exception-titre-carte"><FileText size={13} /> Titre de la carte</label>
          {statutTitre === 'chargement' && <p role="status">Lecture du titre de cette case…</p>}
          <input
            className="sk-input"
            id="exception-titre-carte"
            type="text"
            maxLength={60}
            value={titreCarte}
            placeholder={horaireApplique?.name || 'Ex. : Remplacement, garde de nuit…'}
            aria-describedby="exception-titre-carte-note"
            aria-invalid={Boolean(titreValide.error && titreCarte !== titreInitialEnregistre)}
            disabled={statutTitre !== 'pret' || saving}
            onChange={e => { setTitreCarte(e.target.value); setErreurTitre(''); setInfoTitre('') }}
          />
          <p className="sk-modal-note" id="exception-titre-carte-note">Visible uniquement sur la carte de {dateComplete}. Laisser vide rétablit le nom de l’horaire ; le modèle partagé et les heures ne sont jamais renommés.</p>
          {statutTitre === 'erreur' && <p role="alert">{erreurTitre || 'Lecture du titre impossible. Aucun titre existant ne sera écrasé.'}</p>}
          {statutTitre === 'erreur' && typeof onRechargerTitre === 'function' && <button type="button" className="sk-btn-secondary" disabled={relectureTitre || saving} onClick={rechargerTitreCarte}>{relectureTitre ? 'Lecture…' : 'Réessayer la lecture du titre'}</button>}
          {statutTitre === 'pret' && titreValide.error && titreCarte !== titreInitialEnregistre && <p role="alert">{titreValide.error}</p>}
          {erreurTitre && statutTitre !== 'erreur' && <p role="alert">{erreurTitre}</p>}
          {infoTitre && <p role="status">{infoTitre}</p>}
        </section>
        {palette.length > 0 && <section aria-labelledby="exception-couleur-titre">
          <label className="sk-field-label" id="exception-couleur-titre"><Palette size={13} /> Couleur de cette case</label>
          <p className="sk-modal-note">Cette teinte s’applique à la case du {new Date(`${date}T00:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })} seulement. La choisir seule ne crée ni ne modifie l’exception horaire.</p>
          <div className="sk-color-swatches" role="group" aria-labelledby="exception-couleur-titre">
            {palette.map(c => <button key={c.id} type="button" className={`sk-color-swatch ${couleurCase === c.value ? 'active' : ''}`} style={{ '--pastille': c.value }} title={c.label} aria-label={`Choisir ${c.label} pour cette date`} aria-pressed={couleurCase === c.value} disabled={saving} onClick={() => changerCouleur(c.value)} />)}
            <input type="color" className="sk-color-input" value={couleurCase || couleurHabituelle || palette[0].value} aria-label="Choisir une autre couleur pour cette date" title="Couleur libre pour cette date" disabled={saving} onChange={e => changerCouleur(e.target.value)} />
          </div>
          <p className="sk-modal-note">{couleurCase
            ? `Couleur choisie pour cette date : ${palette.find(c => c.value.toLowerCase() === couleurCase.toLowerCase())?.label || couleurCase}.`
            : `Couleur habituelle reprise${couleurHabituelle ? ` : ${palette.find(c => c.value.toLowerCase() === couleurHabituelle.toLowerCase())?.label || couleurHabituelle}` : ' (aucune teinte personnalisée)'}.`}</p>
          <button type="button" className="sk-btn-secondary" disabled={!couleurCase || saving} onClick={() => changerCouleur(null)}>Reprendre la couleur habituelle</button>
        </section>}
        {etat.statut === 'chargement' && <p role="status">Lecture de l’exception…</p>}
        {etat.message && <p role="alert">{etat.message}</p>}
        {erreurCouleur && <p role="alert">{erreurCouleur}</p>}
        {!jourActuel && <p role="alert">Fuseau horaire de l’entreprise indisponible : la modification horaire reste bloquée par sécurité. La couleur n’altère ni l’horaire ni les protections de paie.</p>}
        {retroactif && !droit && <p role="status">Vérification des droits pour cette date…</p>}
        {retroactif && droit?.indisponible && <p role="alert">Règles de correction indisponibles. L’exception horaire reste bloquée ; les modifications horaires sont réservées aux dates futures tant que les protections ne sont pas confirmées.</p>}
        {retroactif && droit && !droit.indisponible && !droit.autorise && <p role="status">Vous ne pouvez pas modifier l’exception horaire de cette date selon les règles de l’entreprise.</p>}
        {retroactif && droit?.autorise && droit.bulletin_protege && <p role="alert">Un bulletin est établi pour cette date. Il ne sera pas recalculé automatiquement ; vérifiez les conséquences avant de confirmer une modification horaire.</p>}
        <details>
          <summary>Historique des modifications</summary>
          {historique.statut === 'chargement' && <p role="status">Lecture de l’historique…</p>}
          {historique.statut === 'indisponible' && <p role="alert">Historique indisponible.</p>}
          {historique.statut === 'pret' && historique.lignes.length === 0 && <p>Aucune modification enregistrée pour cette date.</p>}
          {historique.statut === 'pret' && historique.lignes.length > 0 && <ol>
            {historique.lignes.map((ligne) => <li key={`${ligne.modifie_le}:${ligne.acteur}`}>
              <strong>{new Date(ligne.modifie_le).toLocaleString('fr-FR')}</strong>
              <p>{resumeException(ligne.avant)} → {resumeException(ligne.apres)}</p>
              {ligne.motif && <p>Motif : {ligne.motif}</p>}
              {ligne.bulletin_protege && <p>Bulletin établi : correction confirmée, sans recalcul.</p>}
            </li>)}
          </ol>}
        </details>

        {form && <fieldset disabled={etat.statut !== 'pret' || !modifiable || saving}>
          <label className="sk-field-label" htmlFor="exception-etat">Statut de cette date</label>
          <select className="sk-select" id="exception-etat" value={form.etat} onChange={e => changer({ etat: e.target.value })}><option value="">Choisir pour cette date…</option><option value="travail">Horaire personnalisé</option><option value="repos">Repos</option><option value="entreprise">Suivre l’entreprise</option></select>
          {form.etat === 'entreprise' && <p className="sk-modal-note">Cette date suit la version de l’entreprise effective à cette date.</p>}
          {form.etat === 'travail' && <><div className="sk-row-2"><label>Arrivée<input className="sk-input" type="time" value={form.debut} onChange={e => changer({ debut: e.target.value })} /></label><label>Départ<input className="sk-input" type="time" value={form.fin} onChange={e => changer({ fin: e.target.value })} /></label></div><label className="sk-field-label sk-field-label--geste"><input type="checkbox" checked={form.pause} onChange={e => changer({ pause: e.target.checked })} /> Inclure une pause</label>{form.pause && <div className="sk-row-2"><label>Début pause<input className="sk-input" type="time" value={form.pause_debut} onChange={e => changer({ pause_debut: e.target.value })} /></label><label>Fin pause<input className="sk-input" type="time" value={form.pause_fin} onChange={e => changer({ pause_fin: e.target.value })} /></label></div>}<p className="sk-modal-note">Si le départ est avant l’arrivée, le service se termine le lendemain.</p></>}
        </fieldset>}
        <section className="sk-date-portee" aria-labelledby="exception-portee-titre">
          <h3 id="exception-portee-titre">Où appliquer cette modification ?</h3>
          <div className="sk-date-portee-choix" role="group" aria-label="Portée de la modification">
            <div className="sk-date-portee-option is-active" aria-current="true">
              <span className="sk-date-portee-radio" aria-hidden="true">✓</span>
              <span><strong>Cette date uniquement</strong><small>{dateComplete} · exception ponctuelle</small></span>
            </div>
            <button type="button" className="sk-date-portee-option" disabled={!multiDatesPossible || typeof onPlusieursDates !== 'function'} onClick={() => changerDePortee('dates')}>
              <span className="sk-date-portee-radio" aria-hidden="true"><CalendarRange size={14} /></span>
              <span><strong>Plusieurs dates…</strong><small>{date > (jourActuel || '') ? 'Choisir les dates précises à modifier' : 'Disponible pour des dates futures'}</small></span>
            </button>
            <button type="button" className="sk-date-portee-option is-recurring" disabled={etat.statut !== 'pret' || saving || typeof onHoraireRecurrent !== 'function'} onClick={() => changerDePortee('recurrent')}>
              <span className="sk-date-portee-radio" aria-hidden="true"><Repeat size={14} /></span>
              <span><strong>Horaire habituel (récurrent)</strong><small>Ouvrir l’horaire de {nomEmploye} · le choix de couleur reste propre à cette date</small></span>
            </button>
          </div>
        </section>
        {retroactif && droit?.autorise && <div>
          {(date < jourActuel || droit.motif_requis || droit.bulletin_protege) && <label className="sk-field-label" htmlFor="exception-motif">Motif de la correction *<textarea id="exception-motif" value={motif} maxLength={1000} disabled={etat.statut !== 'pret' || saving} onChange={e => setMotif(e.target.value)} /></label>}
          {droit.bulletin_protege && <label className="sk-field-label sk-field-label--geste"><input type="checkbox" checked={confirmation} disabled={etat.statut !== 'pret' || saving} onChange={e => setConfirmation(e.target.checked)} /> Je confirme avoir pris connaissance du bulletin établi.</label>}
        </div>}
      </div>
      <div className="sk-modal-foot"><button type="button" className="sk-btn-secondary" onClick={fermer} disabled={saving}>Fermer</button><button type="button" className="sk-btn-publish" onClick={enregistrer} disabled={!peutEnregistrer || saving}><Save size={14} /> {saving ? 'Enregistrement…' : titreModifie && !formulaireModifie && !couleurModifiee ? 'Enregistrer le titre' : couleurModifiee && !formulaireModifie ? 'Enregistrer la couleur de cette date' : 'Enregistrer cette date'}</button></div>
    </section>
  </div>
}
