// Variante de la fenêtre Planning pour une seule exception partagée. Elle ne
// passe jamais par l'enregistrement historique de l'horaire récurrent.
import { useEffect, useRef, useState } from 'react'
import { Palette, X, Save, CalendarRange, Repeat, FileText, Lock, Unlock, ShieldCheck } from 'lucide-react'
import { chargerExceptionsHoraireDatees } from '../../services/exceptionsHoraireDatees'
import { validerTitreCartePlanning } from '../../services/titresCartesPlanning'
import PlanningProtectionBadge from '../PlanningProtectionBadge'
import { presenterProtectionPlanning } from '../../services/protectionsPlanningPaie'
import { causeRejetBase } from '../../services/ecritureHorairesEmploye'
import './HistoriqueExceptionDatee.css'
import { publierChangementPlanning } from '../../utils/planningTempsReel'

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
  if (version.etat === 'retire') return 'Créneau retiré'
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

export default function ModaleExceptionDatee({ client, employe, date, fuseau, initial = null, modelePropose = null, horaireApplique = null, revisionAttendue = null, protection = null, palette = [], couleurInitiale = null, couleurHabituelle = null, titreInitial = '', statutTitre = 'chargement', afficherActionsProtection = true, afficherTitreCarte = true, afficherChangementPortee = true, onEnregistrerTitre, onRechargerTitre, onEnregistrerCouleur, onToggleProtection, onPlusieursDates, onHoraireRecurrent, onClose, onActualiser }) {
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
  const [erreurMotif, setErreurMotif] = useState('')
  const [motifDeverrouillage, setMotifDeverrouillage] = useState('')
  const [erreurProtection, setErreurProtection] = useState('')
  const [confirmation, setConfirmation] = useState(false)
  const [historique, setHistorique] = useState({ statut: 'chargement', lignes: [] })
  const verrou = useRef(false), actif = useRef(true), fermerRef = useRef(null), motifRef = useRef(null)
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
      if (mode === 'retire') {
        const modeInitial = ['travail', 'repos', 'entreprise'].includes(initial?.etat) ? initial.etat : ''
        const formulaire = {
          etat: modeInitial,
          debut: initial?.debut || '',
          fin: initial?.fin || '',
          pause: initial?.pause === true,
          pause_debut: initial?.pause_debut || '',
          pause_fin: initial?.pause_fin || '',
        }
        setForm(formulaire); setFormInitial(formulaire)
        setEtat({ statut: 'pret', revision: jour.revision, exceptionRetiree: true })
        return
      }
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
  // Les mêmes protections serveur préparent toute écriture, qu’elle vise
  // aujourd’hui, le futur ou une date passée dans la limite 7/30 jours.
  const jourActuel = aujourdHui(fuseau)
  const cleAutorisation = JSON.stringify([employe.enterprise_id, employe.id, date])
  useEffect(() => {
    if (!jourActuel || !date) return undefined
    let vivant = true
    client.rpc('encheck_planning_exceptions_datees_v1_preparer', {
      p_enterprise: employe.enterprise_id, p_employee: employe.id, p_dates: [date],
    }).then(({ data, error }) => {
      if (error) throw error
      const jour = data?.jours?.[0]
      if (!data || data.protection_active !== true || data.complet !== true ||
          data.entreprise_id !== employe.enterprise_id || data.employee_id !== employe.id ||
          data.aujourdhui !== jourActuel || !['7', '30', 7, 30].includes(data.delai_jours) ||
          !Array.isArray(data.jours) || data.jours.length !== 1 ||
          jour?.date !== date || typeof jour.autorise !== 'boolean' ||
          typeof jour.motif_requis !== 'boolean' || typeof jour.bulletin_protege !== 'boolean') {
        throw new Error('Contrat non confirmé')
      }
      if (vivant) setAutorisation({ ...jour, aujourd_hui: data.aujourdhui, delai_jours: Number(data.delai_jours), cle: cleAutorisation })
    }).catch(() => { if (vivant) setAutorisation({ cle: cleAutorisation, indisponible: true }) })
    return () => { vivant = false }
  }, [client, employe.enterprise_id, employe.id, date, jourActuel, cleAutorisation])
  const droit = autorisation?.cle === cleAutorisation ? autorisation : null
  const motifRequis = Boolean(
    (droit?.aujourd_hui && date < droit.aujourd_hui) ||
    (jourActuel && date < jourActuel) ||
    droit?.motif_requis === true || droit?.bulletin_protege === true
  )
  useEffect(() => {
    if (erreurMotif) motifRef.current?.focus()
  }, [erreurMotif, motifRequis])
  const etatProtection = protection?.etat || 'indisponible'
  const protectionDisponible = ['libre', 'confirmee', 'verrouillee', 'etablie', 'historique_a_verifier'].includes(etatProtection)
  const verrouPaieActif = ['verrouillee', 'historique_a_verifier', 'indisponible'].includes(etatProtection)
  const modifiable = Boolean(jourActuel && protectionDisponible && !verrouPaieActif && droit?.autorise === true)
  const modifierMetaAutorise = ['libre', 'confirmee'].includes(etatProtection)
  // Une couleur ne change pas l’horaire ni la paie : elle peut rester modifiable
  // avec un état de protection connu, sans ouvrir les autres données protégées.
  const modifierCouleurAutorise = protectionDisponible && typeof onEnregistrerCouleur === 'function'
  const protectionPresentation = presenterProtectionPlanning(protection)
  const protectionActionDesactivee = saving || !protectionDisponible || !onToggleProtection ||
    (['libre', 'confirmee'].includes(etatProtection) && protection?.peutVerrouiller !== true) ||
    (etatProtection === 'verrouillee' && protection?.peutDeverrouiller !== true) ||
    !['libre', 'confirmee', 'verrouillee'].includes(etatProtection) ||
    (etatProtection === 'verrouillee' && !motifDeverrouillage.trim())
  const fermer = () => { if (!verrou.current) onClose() }
  const actualiserSansPropager = () => {
    try {
      onActualiser?.()
    } catch (erreur) {
      console.error('[planning] Relecture après écriture datée impossible', {
        name: erreur?.name ?? null,
        message: erreur?.message ?? null,
      })
    }
  }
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
  const changerMotif = valeur => {
    setMotif(valeur)
    if (valeur.trim()) setErreurMotif('')
  }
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
  const peutEnregistrerCouleurSeule = couleurModifiee && !formulaireModifie && modifierCouleurAutorise
  const peutEnregistrerTitre = titreModifie && modifierMetaAutorise && typeof onEnregistrerTitre === 'function'
  const metadataProtegee = (couleurModifiee && !protectionDisponible) || (titreModifie && !modifierMetaAutorise)
  const peutEnregistrer = !metadataProtegee && (!couleurModifiee || modifierCouleurAutorise) &&
    (peutEnregistrerException || peutEnregistrerCouleurSeule || peutEnregistrerTitre)
  const changerDePortee = async destination => {
    if (verrou.current || saving || etat.statut !== 'pret' || !form || !modifiable || !modifierMetaAutorise) return
    if (titreCarte !== titreInitialEnregistre) {
      setErreurTitre('Enregistrez le titre de cette case avant de changer la portée de modification.')
      return
    }
    if (!jourActuel) {
      setErreurCouleur('Fuseau horaire indisponible : les règles de date ne peuvent pas être vérifiées.')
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
    if (couleurAEnregistrer && !protectionDisponible) {
      setErreurProtection('La couleur ne peut pas être modifiée tant que l’état de protection de cette date n’a pas pu être vérifié.')
      return
    }
    if (titreAEnregistrer && !modifierMetaAutorise) {
      setErreurProtection('Le titre ne peut pas être modifié pendant une protection de paie.')
      return
    }
    if (couleurAEnregistrer && typeof onEnregistrerCouleur !== 'function') return
    if (titreAEnregistrer && typeof onEnregistrerTitre !== 'function') return
    const jourAuMomentDeLEnregistrement = aujourdHui(fuseau)
    if (ecrireException && (etat.statut !== 'pret' || !form || !modifiable || !jourAuMomentDeLEnregistrement || droit?.autorise !== true)) return
    const motifObligatoireAuMoment = Boolean(
      (droit?.aujourd_hui && date < droit.aujourd_hui) ||
      (jourAuMomentDeLEnregistrement && date < jourAuMomentDeLEnregistrement) ||
      droit?.motif_requis === true || droit?.bulletin_protege === true
    )
    if (ecrireException) {
      if (motifObligatoireAuMoment && !motif.trim()) {
        const message = 'Renseignez un motif pour cette correction.'
        setErreurMotif(message)
        setEtat(e => ({ ...e, message: '' }))
        motifRef.current?.focus()
        return
      }
      if (droit?.bulletin_protege === true && !confirmation) { setEtat(e => ({ ...e, message: 'Confirmez avoir pris connaissance du bulletin établi.' })); return }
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
    let exceptionConfirmee = false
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
        const resultat = await client.rpc('encheck_planning_exceptions_datees_v1_enregistrer', {
          p_enterprise: employe.enterprise_id,
          p_employee: employe.id,
          p_jours: [{ date, revision_attendue: etat.revision, etat: form.etat, horaire }],
          p_motif: motif.trim() || null,
          p_confirmation: confirmation === true,
        })
        if (resultat.error) throw resultat.error
        const data = resultat.data
        const ok = data?.enregistre === true && Array.isArray(data.jours) && data.jours.length === 1 &&
          data.jours[0]?.date === date && data.jours[0]?.revision === etat.revision + 1
        if (!ok) throw new Error('Réponse non confirmée')
        exceptionConfirmee = true
        void publierChangementPlanning(client, employe.enterprise_id)
      }
      if (actif.current) {
        if (ecrireException) actualiserSansPropager()
        onClose()
      }
    } catch (error) {
      if (exceptionDemarree && !exceptionConfirmee) {
        console.error('[planning] Écriture de l’exception datée refusée ou non confirmée', {
          code: error?.code ?? null,
          status: error?.status ?? error?.statusCode ?? null,
          message: error?.message ?? null,
          details: error?.details ?? null,
          hint: error?.hint ?? null,
        })
      }
      const messageCause = causeRejetBase(error)
      const messageEcriture = `Enregistrement non confirmé ou conflit. ${messageCause} Fermez puis rouvrez la case pour vérifier son état avant de réessayer.`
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
          if (exceptionDemarree) actualiserSansPropager()
          setEtat({
            statut: 'incertain',
            message: titreConfirme && exceptionDemarree
              ? `Le titre de cette case a été enregistré séparément, mais l’exception horaire n’est pas confirmée. ${messageCause} Fermez puis rouvrez la case pour vérifier son état avant de réessayer.`
              : couleurConfirmee && exceptionDemarree
                ? `La couleur de cette case a été enregistrée séparément, mais l’exception horaire n’est pas confirmée. ${messageCause} Fermez puis rouvrez la case pour vérifier son état avant de réessayer.`
                : messageEcriture,
          })
        }
      }
    } finally {
      verrou.current = false
      if (actif.current) setSaving(false)
    }
  }
  const basculerVerrouPaie = async () => {
    if (saving || verrou.current || typeof onToggleProtection !== 'function') return
    const verrouiller = ['libre', 'confirmee'].includes(etatProtection)
    if (verrouiller && protection?.peutVerrouiller !== true) {
      setErreurProtection('Vous ne disposez pas du droit de verrouiller cette case ou sa protection est déjà engagée.')
      return
    }
    if (!verrouiller && (etatProtection !== 'verrouillee' || protection?.peutDeverrouiller !== true)) {
      setErreurProtection('Cette protection ne peut pas être levée depuis Planning.')
      return
    }
    if (!verrouiller && !motifDeverrouillage.trim()) {
      setErreurProtection('Un motif est obligatoire pour déverrouiller cette date.')
      return
    }
    verrou.current = true
    setSaving(true)
    setErreurProtection('')
    try {
      const resultat = await onToggleProtection({
        verrouiller,
        motif: verrouiller ? null : motifDeverrouillage.trim(),
        protection,
      })
      if (resultat?.ok !== true) throw new Error(resultat?.message || 'La modification du verrou n’a pas été confirmée.')
      setMotifDeverrouillage('')
      onActualiser?.()
    } catch (error) {
      setErreurProtection(error?.message || 'La modification du verrou n’a pas été confirmée. Rouvrez la date pour vérifier son état avant de réessayer.')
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
    : horaireApplique?.isScheduleUndefined
      ? 'Suivre l’entreprise · aucun horaire défini pour cette date'
    : horaireApplique?.isSharedException
      ? 'Exception datée actuellement appliquée'
      : horaireApplique?.source === 'custom'
        ? 'Horaire habituel personnalisé du collaborateur'
        : horaireApplique?.name || 'Horaire actuellement appliqué'
  const multiDatesPossible = etat.statut === 'pret' && Boolean(form) && Boolean(jourActuel) && !saving && modifiable && modifierMetaAutorise
  return <div className="sk-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) fermer() }}>
    <section className="sk-modal-box sk-modal-box--defilable" role="dialog" aria-modal="true" aria-labelledby="exception-date-titre" onClick={e => e.stopPropagation()}>
      <div className="sk-modal-head">
        <div><h2 id="exception-date-titre" className="sk-modal-title">Ajuster cette date</h2><span className="sk-modal-sub">{nomEmploye} · {dateComplete}</span></div>
        {afficherActionsProtection && <div className={`sk-date-head-actions${etatProtection === 'verrouillee' ? ' is-unlock' : ''}`}>
          {etatProtection === 'verrouillee' ? (
            <span className="sk-date-unlock-tooltip" data-tooltip="Déverrouiller" title="Déverrouiller">
              <button
                type="button"
                className="sk-date-protection-toggle is-locked is-icon-only"
                onClick={basculerVerrouPaie}
                disabled={protectionActionDesactivee}
                aria-label="Déverrouiller la protection de paie"
                title="Déverrouiller"
              >
                <Unlock size={14} aria-hidden="true" />
              </button>
            </span>
          ) : (
            <button
              type="button"
              className="sk-date-protection-toggle"
              onClick={basculerVerrouPaie}
              disabled={protectionActionDesactivee}
              aria-label={['libre', 'confirmee'].includes(etatProtection) ? 'Verrouiller pour la paie' : etatProtection === 'etablie' ? 'Paie établie' : 'Protection indisponible'}
              title={protectionPresentation?.infobulle || 'Protection de paie indisponible'}
            >
              {['libre', 'confirmee'].includes(etatProtection) ? <><Lock size={14} /> Verrouiller pour la paie</> :
                etatProtection === 'etablie' ? <><ShieldCheck size={14} /> Paie établie</> : <><Lock size={14} /> Protection indisponible</>}
            </button>
          )}
        </div>}
        <button ref={fermerRef} type="button" className="sk-back-btn" aria-label="Fermer" title="Fermer" onClick={fermer} disabled={saving}><X size={16} /></button>
      </div>
      <div className="sk-modal-body">
        {modelePropose?.label && <p className="sk-modal-note" role="status">
          Modèle « {modelePropose.label} » sélectionné. {modelePropose.aide || 'Vérifiez la proposition puis enregistrez cette date.'} Rien n’est écrit avant votre confirmation ; les protections paie, droits, motif et confirmation restent applicables.
        </p>}
        {etat.exceptionRetiree && <p className="sk-modal-note" role="status">Aucun créneau n’est prévu à cette date. Choisissez un horaire, un repos ou la grille de l’entreprise pour y rétablir une exception datée.</p>}
        {horaireApplique && <section className="sk-date-horaire-applique" aria-label="Horaire actuellement appliqué">
          <span>{sourceAppliquee}</span>
          <strong>{horaireApplique.isRest ? 'Repos' : horaireApplique.start_time && horaireApplique.end_time ? `${horaireApplique.start_time.slice(0, 5)}–${horaireApplique.end_time.slice(0, 5)}${horaireApplique.has_break ? ` · pause ${horaireApplique.break_start?.slice(0, 5)}–${horaireApplique.break_end?.slice(0, 5)}` : ''}` : 'Aucun horaire affiché pour cette date'}</strong>
        </section>}
        {protectionPresentation?.libelle && <section className="sk-date-protection-state" aria-label="État de protection paie">
          <PlanningProtectionBadge protection={protection} />
          <span>{protectionPresentation.infobulle}</span>
        </section>}
        {afficherActionsProtection && etatProtection === 'verrouillee' && <label className="sk-field-label sk-date-unlock-reason" htmlFor="motif-deverrouillage">
          <span className="sk-date-unlock-reason__title">Motif du déverrouillage <span aria-hidden="true">*</span></span>
          <span className="sk-date-unlock-reason__hint">Indiquez brièvement pourquoi cette date doit être déverrouillée.</span>
          <textarea
            className="sk-date-unlock-reason__input"
            id="motif-deverrouillage"
            value={motifDeverrouillage}
            maxLength={1000}
            rows={3}
            placeholder="Ex. : correction d’une erreur de saisie…"
            aria-describedby="motif-deverrouillage-aide"
            disabled={saving || protection?.peutDeverrouiller !== true}
            onChange={e => { setMotifDeverrouillage(e.target.value); setErreurProtection('') }}
          />
          <span className="sk-date-unlock-reason__note" id="motif-deverrouillage-aide">Ce motif est obligatoire pour confirmer le déverrouillage.</span>
        </label>}
        {etatProtection === 'indisponible' && <p role="alert">La protection paie n’a pas pu être vérifiée. Les modifications restent bloquées jusqu’à une nouvelle lecture.</p>}
        {etatProtection === 'historique_a_verifier' && <p role="alert">Cette date est couverte par un bulletin ou une archive dont l’état d’établissement n’est pas confirmé. Le déverrouillage et les modifications ordinaires sont bloqués.</p>}
        {etatProtection === 'etablie' && <p role="alert">Paie établie : aucun recalcul ou paiement automatique ne sera déclenché. Toute correction d’horaire passe par le parcours admin avec motif, confirmation et historique.</p>}
        {erreurProtection && <p role="alert">{erreurProtection}</p>}
        {afficherTitreCarte && <>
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
            disabled={statutTitre !== 'pret' || saving || !modifierMetaAutorise}
            onChange={e => { setTitreCarte(e.target.value); setErreurTitre(''); setInfoTitre('') }}
          />
          <p className="sk-modal-note" id="exception-titre-carte-note">Visible uniquement sur la carte de {dateComplete}. Laisser vide rétablit le nom de l’horaire ; le modèle partagé et les heures ne sont jamais renommés.</p>
          {statutTitre === 'erreur' && <p role="alert">{erreurTitre || 'Lecture du titre impossible. Aucun titre existant ne sera écrasé.'}</p>}
          {statutTitre === 'erreur' && typeof onRechargerTitre === 'function' && <button type="button" className="sk-btn-secondary" disabled={relectureTitre || saving} onClick={rechargerTitreCarte}>{relectureTitre ? 'Lecture…' : 'Réessayer la lecture du titre'}</button>}
          {statutTitre === 'pret' && titreValide.error && titreCarte !== titreInitialEnregistre && <p role="alert">{titreValide.error}</p>}
          {erreurTitre && statutTitre !== 'erreur' && <p role="alert">{erreurTitre}</p>}
          {infoTitre && <p role="status">{infoTitre}</p>}
        </section>
        </>}
        {palette.length > 0 && <section aria-labelledby="exception-couleur-titre">
          <label className="sk-field-label" id="exception-couleur-titre"><Palette size={13} /> Couleur de cette case</label>
          <p className="sk-modal-note">Cette teinte s’applique à la case du {new Date(`${date}T00:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })} seulement. La choisir seule ne crée ni ne modifie l’exception horaire.</p>
          <div className="sk-color-swatches" role="group" aria-labelledby="exception-couleur-titre">
            {palette.map(c => <button key={c.id} type="button" className={`sk-color-swatch ${couleurCase === c.value ? 'active' : ''}`} style={{ '--pastille': c.value }} title={c.label} aria-label={`Choisir ${c.label} pour cette date`} aria-pressed={couleurCase === c.value} disabled={saving || !modifierCouleurAutorise} onClick={() => changerCouleur(c.value)} />)}
            <input type="color" className="sk-color-input" value={couleurCase || couleurHabituelle || palette[0].value} aria-label="Choisir une autre couleur pour cette date" title="Couleur libre pour cette date" disabled={saving || !modifierCouleurAutorise} onChange={e => changerCouleur(e.target.value)} />
          </div>
          <p className="sk-modal-note">{couleurCase
            ? `Couleur choisie pour cette date : ${palette.find(c => c.value.toLowerCase() === couleurCase.toLowerCase())?.label || couleurCase}.`
            : `Couleur habituelle reprise${couleurHabituelle ? ` : ${palette.find(c => c.value.toLowerCase() === couleurHabituelle.toLowerCase())?.label || couleurHabituelle}` : ' (aucune teinte personnalisée)'}.`}</p>
          <button type="button" className="sk-btn-secondary" disabled={!couleurCase || saving || !modifierCouleurAutorise} onClick={() => changerCouleur(null)}>Reprendre la couleur habituelle</button>
        </section>}
        {etat.statut === 'chargement' && <p role="status">Lecture de l’exception…</p>}
        {etat.message && <p role="alert">{etat.message}</p>}
        {erreurCouleur && <p role="alert">{erreurCouleur}</p>}
        {!jourActuel && <p role="alert">Fuseau horaire de l’entreprise indisponible : la modification horaire reste bloquée par sécurité. La couleur n’altère ni l’horaire ni les protections de paie.</p>}
        {jourActuel && !droit && <p role="status">Vérification des protections serveur pour cette date…</p>}
        {droit?.indisponible && <p role="alert">Règles de modification indisponibles. Les horaires de cette date restent bloqués tant que les protections serveur ne sont pas confirmées ; aucune écriture ne sera tentée.</p>}
        {droit && !droit.indisponible && !droit.autorise && <p role="status">{droit.raison === 'hors_limite'
          ? `Cette date dépasse la limite rétroactive configurée de ${droit.delai_jours} jours.`
          : droit.raison === 'bulletin_protege'
            ? 'Cette période est protégée par un bulletin et ne peut pas être modifiée par votre rôle.'
            : 'Vous ne pouvez pas modifier l’exception horaire de cette date selon les règles Planning.'}</p>}
        {droit?.autorise && droit.bulletin_protege && <p role="alert">Un bulletin est établi pour cette période. Il ne sera pas recalculé automatiquement ; vérifiez les conséquences et confirmez avant de modifier l’horaire.</p>}
        <details className="sk-exception-history">
          <summary><span>Historique des modifications</span><small>{historique.statut === 'pret' ? `${historique.lignes.length} événement${historique.lignes.length === 1 ? '' : 's'}` : 'Voir les changements enregistrés'}</small></summary>
          {historique.statut === 'chargement' && <p role="status">Lecture de l’historique…</p>}
          {historique.statut === 'indisponible' && <p role="alert">Historique indisponible.</p>}
          {historique.statut === 'pret' && historique.lignes.length === 0 && <p className="sk-exception-history__empty">Aucune modification enregistrée pour cette date.</p>}
          {historique.statut === 'pret' && historique.lignes.length > 0 && <ol className="sk-exception-history__list">
            {historique.lignes.map((ligne) => <li key={`${ligne.modifie_le}:${ligne.acteur}`}>
              <time dateTime={ligne.modifie_le}>{new Date(ligne.modifie_le).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })}</time>
              <div className="sk-exception-history__change"><span>{resumeException(ligne.avant)}</span><b aria-hidden="true">→</b><strong>{resumeException(ligne.apres)}</strong></div>
              {ligne.motif && <p className="sk-exception-history__note">Motif · {ligne.motif}</p>}
              {ligne.bulletin_protege && <p className="sk-exception-history__protected">Bulletin établi : correction confirmée, sans recalcul.</p>}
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
            {afficherChangementPortee && <>
              <button type="button" className="sk-date-portee-option" disabled={!multiDatesPossible || !modifierMetaAutorise || typeof onPlusieursDates !== 'function'} onClick={() => changerDePortee('dates')}>
                <span className="sk-date-portee-radio" aria-hidden="true"><CalendarRange size={14} /></span>
                <span><strong>Plusieurs dates…</strong><small>Choisir aujourd’hui, des dates futures ou le passé dans la limite autorisée</small></span>
              </button>
              <button type="button" className="sk-date-portee-option is-recurring" disabled={etat.statut !== 'pret' || saving || !modifiable || !modifierMetaAutorise || typeof onHoraireRecurrent !== 'function'} onClick={() => changerDePortee('recurrent')}>
                <span className="sk-date-portee-radio" aria-hidden="true"><Repeat size={14} /></span>
                <span><strong>Horaire habituel (récurrent)</strong><small>Ouvrir l’horaire de {nomEmploye} · le choix de couleur reste propre à cette date</small></span>
              </button>
            </>}
          </div>
        </section>
        {droit?.autorise && motifRequis && <section className="sk-date-correction-reason" aria-labelledby="exception-motif-titre">
          <div className="sk-date-correction-reason__intro">
            <span className="sk-date-correction-reason__icon" aria-hidden="true"><FileText size={16} /></span>
            <div>
              <h3 className="sk-date-correction-reason__title" id="exception-motif-titre">Justifier cette correction</h3>
              <p className="sk-date-correction-reason__hint" id="exception-motif-aide">Expliquez brièvement ce qui a été vérifié et pourquoi cette date doit être corrigée. Le motif sera conservé dans l’historique.</p>
            </div>
            <span className="sk-date-correction-reason__required">Obligatoire</span>
          </div>
          <label className="sk-date-correction-reason__label" htmlFor="exception-motif">Motif de la correction <span aria-hidden="true">*</span></label>
          <textarea
            ref={motifRef}
            className="sk-date-correction-reason__input"
            id="exception-motif"
            value={motif}
            maxLength={1000}
            rows={4}
            required
            aria-required="true"
            aria-invalid={Boolean(erreurMotif)}
            aria-describedby={`exception-motif-aide exception-motif-compteur${erreurMotif ? ' exception-motif-erreur' : ''}`}
            placeholder="Ex. : correction après vérification du pointage ou des consignes."
            disabled={etat.statut !== 'pret' || saving}
            onChange={e => changerMotif(e.target.value)}
          />
          <div className="sk-date-correction-reason__meta">
            <span>Restez factuel et évitez les données sensibles.</span>
            <span className={`sk-date-correction-reason__count${motif.length >= 900 ? ' is-near-limit' : ''}`} id="exception-motif-compteur">{motif.length} / 1000 caractères</span>
          </div>
          {erreurMotif && <p className="sk-date-correction-reason__error" id="exception-motif-erreur" role="alert">{erreurMotif}</p>}
          {droit.bulletin_protege && <label className="sk-field-label sk-field-label--geste"><input type="checkbox" checked={confirmation} disabled={etat.statut !== 'pret' || saving} onChange={e => setConfirmation(e.target.checked)} /> Je confirme avoir pris connaissance du bulletin établi.</label>}
        </section>}
      </div>
      <div className="sk-modal-foot"><button type="button" className="sk-btn-secondary" onClick={fermer} disabled={saving}>Fermer</button><button type="button" className="sk-btn-publish" onClick={enregistrer} disabled={!peutEnregistrer || saving}><Save size={14} /> {saving ? 'Enregistrement…' : titreModifie && !formulaireModifie && !couleurModifiee ? 'Enregistrer le titre' : couleurModifiee && !formulaireModifie ? 'Enregistrer la couleur de cette date' : 'Enregistrer cette date'}</button></div>
    </section>
  </div>
}
