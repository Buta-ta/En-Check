import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Check,
  GitBranch,
  Info,
  Link2,
  LoaderCircle,
  Plus,
  UserRound,
  X,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import {
  cheminHierarchique,
  cleDepartement,
  comparerPersonnes,
  construireArbre,
  construireIndex,
  creeraitUneBoucle,
  descendantsDe,
  initialesDe,
  libelleNiveau,
  nomComplet,
  pairsDe,
  profondeurDe,
} from '../../lib/organigrammeArbre'
import './RattachementPanneau.css'

// ═══════════════════════════════════════════════════════════════════════════
// LE PANNEAU DE RATTACHEMENT — « le bouton liaison » de la fiche.
//
//   La demande (12/12/2026) : le rattachement se règle DANS LA FICHE employé,
//   à côté du bouton organigramme qui existait déjà. L'organigramme, lui, ne
//   fait plus que rendre la vue.
//
//   Trois étages, dans l'ordre où l'on se pose la question :
//     · AU-DESSUS  — de qui je dépends          (« mon responsable est… »)
//     · À CÔTÉ     — qui est mon égal            (lecture seule + l'ordre)
//     · EN DESSOUS — qui dépend de moi           (rattacher / détacher)
//
//   ⚠️ AUCUNE ÉCRITURE EN MASSE. Désigner un responsable de département ne
//   réécrit pas les fiches des cinq autres : rattacher quelqu'un en silence est
//   irréversible pour un utilisateur, et faux le jour où le rôle change de
//   titulaire. On propose, on n'impose pas.
// ═══════════════════════════════════════════════════════════════════════════

const TYPES_RELATION = {
  functional: 'Fonctionnelle',
  project: 'Projet',
  temporary: 'Temporaire',
  other: 'Autre',
}

const MESSAGE_REFUS = 'La modification n’a pas été appliquée : vos droits sur cette entreprise ne la permettent pas. Rien n’a changé.'
const MESSAGE_ECHEC = 'La modification n’a pas pu être enregistrée. Rien n’a changé — réessayez.'
const MESSAGE_RESEAU = 'La base n’a pas répondu. Vérifiez votre connexion, puis réessayez : rien n’a changé.'

const texteErreur = (error, repli = MESSAGE_ECHEC, chaineFautive = '') => {
  const message = String(error?.message || '')

  //  ⚠️ « VOS DROITS NE LE PERMETTENT PAS » EST UNE ACCUSATION.
  //  Le dire à tort envoie la personne chercher une autorisation qu'elle a
  //  peut-être déjà, pendant que la vraie cause (un déclencheur, un champ
  //  refusé, le réseau) reste invisible. On ne l'affirme donc QUE sur un
  //  refus caractérisé.
  if (message === 'refus rls' || /row-level security|violates row-level|permission denied/i.test(message)) {
    return MESSAGE_REFUS
  }

  //  ⚠️ « CETTE RELATION CRÉERAIT UNE BOUCLE » NE DIT PAS QUI BLOQUE.
  //  Constaté le 13/12/2026 : le refus tombait sur un rattachement légitime,
  //  et rien à l'écran ne permettait de savoir QUELLE chaîne formait le
  //  cycle. La personne n'avait aucun moyen de réparer elle-même. On nomme
  //  donc la chaîne fautive quand le déclencheur la donne ; sinon on renvoie
  //  vers le panneau « AU-DESSUS », où elle se lit.
  const boucle = /créerait une boucle dans les responsabilités/i.test(message)
  if (boucle && chaineFautive) {
    return `${chaineFautive} est déjà au-dessus de cette personne : la rattacher fermerait la boucle. Rien n’a changé.`
  }
  if (/appartiennent à la même entreprise|créerait une boucle|ne peut pas être son propre responsable|réaffectez les responsables/i.test(message)) {
    return `${message} Rien n’a changé.`
  }
  if (/boucle|cycle/i.test(message)) {
    return 'Cette relation fermerait une boucle : l’une des deux personnes est déjà au-dessus de l’autre. Vérifiez la section « AU-DESSUS » avant de réessayer. Rien n’a changé.'
  }

  //  Le réseau n'a pas de message : ce n'est pas un refus de droits.
  if (/failed to fetch|networkerror|network request failed|timeout|aborted/i.test(message) || !message) {
    return error ? MESSAGE_RESEAU : MESSAGE_ECHEC
  }

  //  Tout le reste garde sa phrase — c'est elle qui aidera à réparer.
  return `${message} Rien n’a changé.` || repli
}

function Avatar({ personne, taille = 42 }) {
  return (
    <span className="org-liaison-avatar" style={{ '--taille-avatar': `${taille}px` }} aria-hidden="true">
      {personne?.photo_url
        ? <img src={personne.photo_url} alt="" />
        : initialesDe(personne) || <UserRound size={taille * 0.4} />}
    </span>
  )
}

/**
 * Le dessin réduit, dans le panneau : un seul arbre, sans cadre de département.
 * Il doit rester lisible — on ne montre que les deux étages voisins et l'on
 * coupe les branches trop profondes, avec le compte exact de ce qui est caché.
 */
function ArbreReduit({ personnes, moiId, profondeurMax = 2, onChoisir }) {
  const { arbre } = useMemo(
    () => construireArbre(personnes, { grouperParDepartement: false }),
    [personnes],
  )

  const noeud = (node, niveau) => {
    const estMoi = node.personne.id === moiId
    const coupe = niveau >= profondeurMax && node.enfants.length > 0
    return (
      <li key={node.personne.id} className="org-liaison-noeud">
        <button
          type="button"
          className={`org-liaison-tete${estMoi ? ' is-moi' : ''}`}
          onClick={() => onChoisir?.(node.personne)}
          aria-current={estMoi ? 'true' : undefined}
          title={nomComplet(node.personne)}
        >
          <Avatar personne={node.personne} taille={26} />
          <span>
            <strong>{nomComplet(node.personne)}</strong>
            <small>{node.personne.position || libelleNiveau(niveau)}</small>
          </span>
          {estMoi && <span className="org-liaison-moi">Vous</span>}
        </button>
        {node.enfants.length > 0 && (
          coupe
            ? (
              <span className="org-liaison-coupe">
                <ChevronDown size={11} aria-hidden="true" />
                {node.enfants.length} en dessous
              </span>
            )
            : <ul className="org-liaison-enfants">{node.enfants.map((enfant) => noeud(enfant, niveau + 1))}</ul>
        )}
      </li>
    )
  }

  return <ul className="org-liaison-arbre">{arbre.map((node) => noeud(node, 0))}</ul>
}

export default function RattachementPanneau({
  employee,
  employes = [],
  onClose,
  onChanged,
  onVoirOrganigramme,
}) {
  const enterpriseId = employee?.enterprise_id || ''
  const [personnes, setPersonnes] = useState(employes)
  const [chargement, setChargement] = useState(true)
  const [etat, setEtat] = useState('saved')
  const [erreur, setErreur] = useState('')
  const [message, setMessage] = useState('')
  const [liensSecondaires, setLiensSecondaires] = useState([])
  const [chefsDepartement, setChefsDepartement] = useState([])
  const [nouveauSubordonne, setNouveauSubordonne] = useState('')
  const [nouveauLien, setNouveauLien] = useState({ personne: '', type: 'functional', libelle: '' })
  const [sectionOuverte, setSectionOuverte] = useState('dessus')
  const racine = useRef(null)

  //  La fiche peut être ouverte depuis une liste partielle (Pointages, Pauses) :
  //  on recharge l'entreprise entière, sans quoi le panneau ne verrait qu'une
  //  poignée de personnes et déclarerait le reste dépendant de personnes
  //  fantômes.
  useEffect(() => {
    if (!enterpriseId) { setChargement(false); return undefined }
    let annule = false
    const charger = async () => {
      const [employesResultat, lignesResultat, chefsResultat] = await Promise.all([
        supabase.from('employees')
          .select('id, first_name, last_name, position, department, photo_url, manager_employee_id, org_sort_order, enterprise_id, is_active')
          .eq('enterprise_id', enterpriseId),
        supabase.from('employee_reporting_lines')
          .select('id, employee_id, manager_employee_id, relationship_type, label')
          .eq('enterprise_id', enterpriseId),
        supabase.from('enterprise_department_leads')
          .select('id, department, employee_id')
          .eq('enterprise_id', enterpriseId),
      ])
      if (annule) return
      if (!employesResultat.error && Array.isArray(employesResultat.data)) {
        setPersonnes(employesResultat.data.filter((personne) => personne.is_active !== false))
      } else if (Array.isArray(employes) && employes.length) {
        setPersonnes(employes)
      }
      setLiensSecondaires(lignesResultat.error ? [] : lignesResultat.data || [])
      setChefsDepartement(chefsResultat.error ? [] : chefsResultat.data || [])
      setChargement(false)
    }
    charger().catch(() => { if (!annule) setChargement(false) })
    return () => { annule = true }
  }, [enterpriseId, employes])

  useEffect(() => {
    const surEchap = (evenement) => {
      if (evenement.key !== 'Escape') return
      //  Une seule couche à la fois : Échap ferme le panneau, pas la fiche.
      evenement.stopPropagation()
      onClose?.()
    }
    document.addEventListener('keydown', surEchap, true)
    return () => document.removeEventListener('keydown', surEchap, true)
  }, [onClose])

  const index = useMemo(() => construireIndex(personnes), [personnes])
  const moi = index.parId.get(employee?.id) || employee || null
  const chef = useMemo(() => (moi ? index.parId.get(moi.manager_employee_id) || null : null), [index, moi])
  //  ⚠️ `pairsDe` répond « qui est mon égal », pas « dans quel ordre ». Une
  //  liste alphabétique rendait les flèches Montrer/Descendre absurdes : on
  //  déplaçait dans un ordre que l'écran n'affichait pas. On trie donc par
  //  l'ordre d'affichage, exactement comme l'organigramme.
  const mesPairs = useMemo(
    () => (moi ? pairsDe(index, moi).slice().sort(comparerPersonnes) : []),
    [index, moi],
  )
  const mesGens = useMemo(() => (moi ? index.parChef.get(moi.id) || [] : []), [index, moi])
  const monChemin = useMemo(() => (moi ? cheminHierarchique(index, moi) : []), [index, moi])
  const mesNiveauxEnDessous = useMemo(() => (moi ? descendantsDe(index, moi) : []), [index, moi])
  const monDepartement = moi?.department || ''
  const cleMonDepartement = cleDepartement(monDepartement)
  const mesLiens = useMemo(
    () => liensSecondaires.filter((lien) => lien.employee_id === moi?.id),
    [liensSecondaires, moi],
  )
  const chefDeMonDepartement = useMemo(() => {
    const ligne = chefsDepartement.find((entree) => cleDepartement(entree.department) === cleMonDepartement)
    return ligne ? index.parId.get(ligne.employee_id) || null : null
  }, [chefsDepartement, cleMonDepartement, index])

  const nombreEnDessous = (identifiant) => descendantsDe(index, index.parId.get(identifiant)).length

  const rafraichirFiche = useCallback((changes) => {
    setPersonnes((courant) => courant.map((personne) =>
      personne.id === employee?.id ? { ...personne, ...changes } : personne))
    onChanged?.()
  }, [employee?.id, onChanged])

  /*  ⚠️ NOMMER LA CHAÎNE QUI FERME LA BOUCLE.
   *
   *  Un refus « créerait une boucle » sans nom oblige à deviner. Ici on
   *  parcourt la chaîne réelle au-dessus la personne visée, et on rend le
   *  premier nom qui appartient aussi au chemin de l'autre — c'est-à-dire
   *  celui par lequel le cycle se ferme. Si le parcours ne trouve rien (la
   *  boucle vient d'une donnée qu'on ne voit pas, par exemple une ligne
   *  fonctionnelle), on ne nomme personne : mieux vaut pas de nom qu'un nom
   *  faux, qui enverrait réparer au mauvais endroit.
   */
  const chaineFautiveProposee = () => {
    const cible = index.parId.get(moi?.id)
    if (!cible) return ''
    const vus = new Set()
    let courant = index.parId.get(cible.manager_employee_id)
    while (courant && !vus.has(courant.id)) {
      vus.add(courant.id)
      if (courant.id === moi.id) return nomComplet(courant)
      courant = index.parId.get(courant.manager_employee_id)
    }
    return ''
  }

  const enregistrer = async (operation, { succes } = {}) => {
    setEtat('saving')
    setErreur('')
    setMessage('')
    try {
      const resultat = await operation()
      setEtat('saved')
      if (succes) setMessage(succes)
      return resultat
    } catch (error) {
      setEtat('error')
      setErreur(texteErreur(error, 'Impossible d’enregistrer cette modification.', chaineFautiveProposee()))
      return null
    }
  }

  // ── AU-DESSUS ────────────────────────────────────────────────────────────
  const choisirChef = async (chefId) => {
    if (!moi) return
    if (chefId && creeraitUneBoucle(index, moi.id, chefId)) {
      setEtat('error')
      setErreur('Cette personne dépend déjà de vous : la choisir créerait une boucle. Rien n’a changé.')
      return
    }
    const valeur = chefId || null
    setPersonnes((courant) => courant.map((personne) =>
      personne.id === moi.id ? { ...personne, manager_employee_id: valeur } : personne))
    await enregistrer(async () => {
      //  ⚠️ `.select('id')` : une modification refusée par une règle de
      //  sécurité revient sans erreur et avec ZÉRO ligne touchée. Demander
      //  l'identifiant rend le refus visible (constat du 10/12/2026).
      const { data, error } = await supabase.from('employees')
        .update({ manager_employee_id: valeur })
        .eq('id', moi.id)
        .eq('enterprise_id', enterpriseId)
        .select('id')
      if (error) throw error
      if (!data?.length) throw new Error('refus rls')
      rafraichirFiche({ manager_employee_id: valeur })
    }, { succes: valeur ? 'Responsable enregistré.' : 'Rattachement retiré : la personne est à la racine.' })
  }

  // ── EN DESSOUS ───────────────────────────────────────────────────────────
  const rattacherSousMoi = async () => {
    if (!moi || !nouveauSubordonne) return
    const personne = index.parId.get(nouveauSubordonne)
    if (!personne) return
    if (creeraitUneBoucle(index, personne.id, moi.id)) {
      setEtat('error')
      setErreur('Cette personne est déjà au-dessus de vous : la rattacher créerait une boucle.')
      return
    }
    setNouveauSubordonne('')
    setPersonnes((courant) => courant.map((item) =>
      item.id === personne.id ? { ...item, manager_employee_id: moi.id } : item))
    await enregistrer(async () => {
      const { data, error } = await supabase.from('employees')
        .update({ manager_employee_id: moi.id })
        .eq('id', personne.id)
        .eq('enterprise_id', enterpriseId)
        .select('id')
      if (error) throw error
      if (!data?.length) throw new Error('refus rls')
      onChanged?.()
    }, { succes: `${nomComplet(personne)} dépend désormais de vous.` })
  }

  const detacher = async (personne) => {
    setPersonnes((courant) => courant.map((item) =>
      item.id === personne.id ? { ...item, manager_employee_id: null } : item))
    await enregistrer(async () => {
      const { data, error } = await supabase.from('employees')
        .update({ manager_employee_id: null })
        .eq('id', personne.id)
        .eq('enterprise_id', enterpriseId)
        .select('id')
      if (error) throw error
      if (!data?.length) throw new Error('refus rls')
      onChanged?.()
    }, { succes: `${nomComplet(personne)} est détaché.` })
  }

  // ── LE RÔLE DE DÉPARTEMENT ───────────────────────────────────────────────
  const prendreLaDirectionDuDepartement = async () => {
    if (!moi || !cleMonDepartement) return
    await enregistrer(async () => {
      const { data, error } = await supabase.from('enterprise_department_leads')
        .upsert({
          enterprise_id: enterpriseId,
          department: monDepartement,
          employee_id: moi.id,
        }, { onConflict: 'enterprise_id,department_key' })
        .select('id, department, employee_id')
      if (error) throw error
      if (!data?.length) throw new Error('refus rls')
      setChefsDepartement((courant) => [
        ...courant.filter((entree) => cleDepartement(entree.department) !== cleMonDepartement),
        { id: data[0].id, department: monDepartement, employee_id: moi.id },
      ])
      onChanged?.()
    }, { succes: `Vous dirigez désormais le département ${monDepartement}.` })
  }

  const quitterLaDirectionDuDepartement = async () => {
    if (!chefDeMonDepartement || chefDeMonDepartement.id !== moi?.id) return
    await enregistrer(async () => {
      const { error } = await supabase.from('enterprise_department_leads')
        .delete()
        .eq('enterprise_id', enterpriseId)
        .eq('department', monDepartement)
      if (error) throw error
      setChefsDepartement((courant) =>
        courant.filter((entree) => cleDepartement(entree.department) !== cleMonDepartement))
      onChanged?.()
    }, { succes: `Le département ${monDepartement} n’a plus de responsable désigné.` })
  }

  //  « Les gens de mon département sans chef » : exactement ce que le rôle
  //  couvre, proposé — jamais appliqué d'office.
  const candidatsDuDepartement = useMemo(() => personnes.filter((personne) =>
    personne.id !== moi?.id
    && cleDepartement(personne.department) === cleMonDepartement
    && !index.parId.get(personne.manager_employee_id)
    && personne.manager_employee_id !== moi?.id)
    .sort(comparerPersonnes), [personnes, moi?.id, cleMonDepartement, index])

  const rattacherAuDepartement = async () => {
    if (!moi || !candidatsDuDepartement.length) return
    const ids = candidatsDuDepartement.map((personne) => personne.id)
    setPersonnes((courant) => courant.map((personne) =>
      ids.includes(personne.id) ? { ...personne, manager_employee_id: moi.id } : personne))
    await enregistrer(async () => {
      const { data, error } = await supabase.from('employees')
        .update({ manager_employee_id: moi.id })
        .in('id', ids)
        .eq('enterprise_id', enterpriseId)
        .select('id')
      if (error) throw error
      if (!data?.length) throw new Error('refus rls')
      onChanged?.()
    }, { succes: `${ids.length} personne${ids.length > 1 ? 's' : ''} rattachée${ids.length > 1 ? 's' : ''} sous vous.` })
  }

  // ── L'ORDRE ENTRE PAIRS ──────────────────────────────────────────────────
  const deplacer = async (personne, direction) => {
    //  ⚠️ Le groupe est celui des PAIRS de la personne déplacée, pas « les gens
    //  sous le même chef moins moi ». Deux racines sans chef n'ont pas de chef
    //  commun : filtrer sur `manager_employee_id` ne renvoyait personne, et les
    //  flèches ne faisaient rien. Constaté par le test du 12/12/2026.
    const groupe = (personne.manager_employee_id
      ? (index.parChef.get(personne.manager_employee_id) || [])
      : personnes.filter((autre) => !autre.manager_employee_id))
      .slice()
      .sort(comparerPersonnes)
    const depart = groupe.findIndex((autre) => autre.id === personne.id)
    const cible = depart + direction
    if (depart < 0 || cible < 0 || cible >= groupe.length) return

    const reordonne = groupe.slice()
    reordonne.splice(depart, 1)
    reordonne.splice(cible, 0, personne)

    const ordres = new Map(reordonne.map((autre, position) => [autre.id, (position + 1) * 10]))
    setPersonnes((courant) => courant.map((item) =>
      ordres.has(item.id) ? { ...item, org_sort_order: ordres.get(item.id) } : item))

    await enregistrer(async () => {
      const resultats = await Promise.all(reordonne.map((autre) =>
        supabase.from('employees')
          .update({ org_sort_order: ordres.get(autre.id) })
          .eq('id', autre.id)
          .eq('enterprise_id', enterpriseId)
          .select('id')))
      const erreur = resultats.find((resultat) => resultat.error)
      if (erreur) throw erreur.error
      onChanged?.()
    }, { succes: 'Ordre enregistré.' })
  }

  // ── LES LIENS FONCTIONNELS ───────────────────────────────────────────────
  const ajouterLien = async () => {
    if (!moi || !nouveauLien.personne) return
    const personne = index.parId.get(nouveauLien.personne)
    await enregistrer(async () => {
      const { data, error } = await supabase.from('employee_reporting_lines')
        .insert({
          enterprise_id: enterpriseId,
          employee_id: moi.id,
          manager_employee_id: nouveauLien.personne,
          relationship_type: nouveauLien.type,
          label: nouveauLien.libelle.trim() || null,
        })
        .select('id, employee_id, manager_employee_id, relationship_type, label')
        .single()
      if (error) throw error
      setLiensSecondaires((courant) => [...courant, data])
      setNouveauLien({ personne: '', type: 'functional', libelle: '' })
      onChanged?.()
    }, { succes: `Lien fonctionnel ajouté avec ${nomComplet(personne)}.` })
  }

  const retirerLien = async (lien) => {
    await enregistrer(async () => {
      const { error } = await supabase.from('employee_reporting_lines')
        .delete()
        .eq('id', lien.id)
        .eq('enterprise_id', enterpriseId)
      if (error) throw error
      setLiensSecondaires((courant) => courant.filter((item) => item.id !== lien.id))
      onChanged?.()
    }, { succes: 'Lien fonctionnel retiré.' })
  }

  if (!employee?.id) return null

  const candidatsChef = personnes
    .filter((personne) => personne.id !== moi?.id)
    .sort(comparerPersonnes)
  const candidatsSousMoi = personnes
    .filter((personne) => personne.id !== moi?.id
      && personne.manager_employee_id !== moi?.id
      && !creeraitUneBoucle(index, personne.id, moi?.id))
    .sort(comparerPersonnes)

  return (
    <div className="org-liaison-voile" role="presentation" onClick={onClose}>
      <section
        ref={racine}
        className="org-liaison"
        role="dialog"
        aria-modal="true"
        aria-labelledby="org-liaison-titre"
        onClick={(evenement) => evenement.stopPropagation()}
      >
        <header className="org-liaison-entete">
          <div className="org-liaison-entete-titre">
            <Link2 size={16} aria-hidden="true" />
            <div>
              <h2 id="org-liaison-titre">Rattachement</h2>
              <p>{nomComplet(moi)} · {moi?.position || 'Poste à préciser'}</p>
            </div>
          </div>
          <div className="org-liaison-entete-actions">
            <span className={`org-liaison-statut is-${etat}`} aria-live="polite">
              {etat === 'saving'
                ? <><LoaderCircle size={12} className="org-liaison-tourne" /> Enregistrement…</>
                : etat === 'error'
                  ? 'À vérifier'
                  : <><Check size={12} /> À jour</>}
            </span>
            <button type="button" className="org-liaison-fermer" onClick={onClose} aria-label="Fermer le rattachement">
              <X size={16} />
            </button>
          </div>
        </header>

        {/*  Le chemin : la même lecture que dans l'organigramme, en plus petit.
            Il répond à « où suis-je ? » avant toute manipulation. */}
        <div className="org-liaison-chemin" aria-label="Chemin hiérarchique">
          {monChemin.length === 0
            ? <span className="org-liaison-racine">Racine de l’organigramme</span>
            : monChemin.map((personne) => (
              <span key={personne.id} className="org-liaison-etape">
                <Avatar personne={personne} taille={20} />
                <span>{nomComplet(personne)}</span>
                <ChevronRight size={10} aria-hidden="true" />
              </span>
            ))}
          <span className="org-liaison-etape is-moi">{nomComplet(moi)}</span>
        </div>

        {erreur && <p className="org-liaison-erreur" role="alert">{erreur}</p>}
        {!erreur && message && <p className="org-liaison-message" role="status">{message}</p>}

        <div className="org-liaison-corps">
          {/* ── AU-DESSUS ─────────────────────────────────────────────── */}
          <section className={`org-liaison-section${sectionOuverte === 'dessus' ? ' is-ouverte' : ''}`}>
            <button type="button" className="org-liaison-section-titre" aria-expanded={sectionOuverte === 'dessus'} onClick={() => setSectionOuverte(sectionOuverte === 'dessus' ? '' : 'dessus')}>
              <span>1 · Au-dessus <small>De qui je dépends</small></span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {sectionOuverte === 'dessus' && (
              <div className="org-liaison-section-corps">
                <label className="org-liaison-champ">
                  <span>Responsable direct</span>
                  <select
                    aria-label="Responsable direct"
                    value={moi?.manager_employee_id || ''}
                    disabled={etat === 'saving'}
                    onChange={(evenement) => choisirChef(evenement.target.value)}
                  >
                    <option value="">Aucun · la personne est à la racine</option>
                    {candidatsChef.map((personne) => (
                      <option key={personne.id} value={personne.id}>
                        {nomComplet(personne)}{personne.position ? ` · ${personne.position}` : ''}
                        {personne.id === chef?.id ? ' · responsable actuel' : ''}
                        {creeraitUneBoucle(index, moi?.id, personne.id) ? ' · boucle impossible' : ''}
                      </option>
                    ))}
                  </select>
                </label>
                {chef
                  ? <p className="org-liaison-note"><Info size={12} aria-hidden="true" /> {nomComplet(chef)} est {libelleNiveau(Math.max(0, profondeurDe(index, chef) - 1)).toLocaleLowerCase('fr')} au-dessus de vous.</p>
                  : <p className="org-liaison-note"><Info size={12} aria-hidden="true" /> Sans responsable, cette personne ouvre sa propre colonne dans l’organigramme.</p>}
              </div>
            )}
          </section>

          {/* ── À CÔTÉ ────────────────────────────────────────────────── */}
          <section className={`org-liaison-section${sectionOuverte === 'cote' ? ' is-ouverte' : ''}`}>
            <button type="button" className="org-liaison-section-titre" aria-expanded={sectionOuverte === 'cote'} onClick={() => setSectionOuverte(sectionOuverte === 'cote' ? '' : 'cote')}>
              <span>2 · À côté <small>Mes pairs, et l’ordre</small></span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {sectionOuverte === 'cote' && (
              <div className="org-liaison-section-corps">
                {mesPairs.length === 0
                  ? <p className="org-liaison-vide">Aucun pair : cette personne est seule à son niveau.</p>
                  : (
                    <>
                      <p className="org-liaison-intro">Même responsable : {chef ? nomComplet(chef) : 'aucun'}. L’ordre s’applique au dessin.</p>
                      <ul className="org-liaison-liste">
                        {mesPairs.map((personne, position) => (
                          <li key={personne.id}>
                            <Avatar personne={personne} taille={30} />
                            <span className="org-liaison-liste-texte">
                              <strong>{nomComplet(personne)}</strong>
                              <small>{personne.position || 'Poste à préciser'}</small>
                            </span>
                            <span className="org-liaison-ordre">
                              <button type="button" aria-label={`Monter ${nomComplet(personne)}`} disabled={position === 0 || etat === 'saving'} onClick={() => deplacer(personne, -1)}><ArrowLeft size={13} /></button>
                              <span>{position + 1}</span>
                              <button type="button" aria-label={`Descendre ${nomComplet(personne)}`} disabled={position === mesPairs.length - 1 || etat === 'saving'} onClick={() => deplacer(personne, 1)}><ArrowRight size={13} /></button>
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
              </div>
            )}
          </section>

          {/* ── EN DESSOUS ────────────────────────────────────────────── */}
          <section className={`org-liaison-section${sectionOuverte === 'dessous' ? ' is-ouverte' : ''}`}>
            <button type="button" className="org-liaison-section-titre" aria-expanded={sectionOuverte === 'dessous'} onClick={() => setSectionOuverte(sectionOuverte === 'dessous' ? '' : 'dessous')}>
              <span>3 · En dessous <small>Qui dépend de moi</small></span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {sectionOuverte === 'dessous' && (
              <div className="org-liaison-section-corps">
                {mesGens.length === 0
                  ? <p className="org-liaison-vide">Personne ne dépend directement de cette personne.</p>
                  : (
                    <ul className="org-liaison-liste">
                      {mesGens.map((personne) => (
                        <li key={personne.id}>
                          <Avatar personne={personne} taille={30} />
                          <span className="org-liaison-liste-texte">
                            <strong>{nomComplet(personne)}</strong>
                            <small>{nombreEnDessous(personne.id) > 0
                              ? `${nombreEnDessous(personne.id)} sous lui`
                              : (personne.position || 'Poste à préciser')}</small>
                          </span>
                          <button type="button" className="org-liaison-retirer" disabled={etat === 'saving'} onClick={() => detacher(personne)} aria-label={`Détacher ${nomComplet(personne)}`}>
                            <X size={13} /> Détacher
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                <div className="org-liaison-ajout">
                  <select value={nouveauSubordonne} disabled={etat === 'saving' || !candidatsSousMoi.length} onChange={(evenement) => setNouveauSubordonne(evenement.target.value)} aria-label="Choisir une personne à rattacher sous soi">
                    <option value="">{candidatsSousMoi.length ? 'Rattacher une personne…' : 'Toutes les personnes sont déjà rattachées'}</option>
                    {candidatsSousMoi.map((personne) => (
                      <option key={personne.id} value={personne.id}>
                        {nomComplet(personne)}{personne.department ? ` · ${personne.department}` : ''}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="org-liaison-bouton" disabled={!nouveauSubordonne || etat === 'saving'} onClick={rattacherSousMoi}>
                    <Plus size={13} /> Rattacher
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* ── LE DÉPARTEMENT ────────────────────────────────────────── */}
          <section className={`org-liaison-section${sectionOuverte === 'departement' ? ' is-ouverte' : ''}`}>
            <button type="button" className="org-liaison-section-titre" aria-expanded={sectionOuverte === 'departement'} onClick={() => setSectionOuverte(sectionOuverte === 'departement' ? '' : 'departement')}>
              <span>Département <small>{monDepartement || 'Non renseigné'}</small></span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {sectionOuverte === 'departement' && (
              <div className="org-liaison-section-corps">
                {!cleMonDepartement ? (
                  <p className="org-liaison-note"><Info size={12} aria-hidden="true" /> Renseignez le département dans la fiche (onglet Identité) : il fait la colonne de l’organigramme.</p>
                ) : chefDeMonDepartement ? (
                  chefDeMonDepartement.id === moi?.id ? (
                    <>
                      <p className="org-liaison-note"><Info size={12} aria-hidden="true" /> Vous êtes le responsable désigné de <strong>{monDepartement}</strong>.</p>
                      {candidatsDuDepartement.length > 0 && (
                        <div className="org-liaison-proposition">
                          <p>{candidatsDuDepartement.length} personne{candidatsDuDepartement.length > 1 ? 's' : ''} de {monDepartement} n’a{candidatsDuDepartement.length > 1 ? 'ont' : ''} pas de responsable : {candidatsDuDepartement.map(nomComplet).join(', ')}.</p>
                          <button type="button" className="org-liaison-bouton" disabled={etat === 'saving'} onClick={rattacherAuDepartement}>
                            <GitBranch size={13} /> Les rattacher sous moi
                          </button>
                          <small>Aucun changement ne se fait tout seul : ce bouton est le seul à les rattacher.</small>
                        </div>
                      )}
                      <button type="button" className="org-liaison-lien-texte" disabled={etat === 'saving'} onClick={quitterLaDirectionDuDepartement}>
                        Retirer le rôle de responsable de département
                      </button>
                    </>
                  ) : (
                    <p className="org-liaison-note"><Info size={12} aria-hidden="true" /> <strong>{nomComplet(chefDeMonDepartement)}</strong> dirige déjà {monDepartement}.</p>
                  )
                ) : (
                  <div className="org-liaison-proposition">
                    <p>Personne ne dirige {monDepartement}. Le désigner est un rôle d’affichage : il ne change aucun rattachement à lui seul.</p>
                    <button type="button" className="org-liaison-bouton" disabled={etat === 'saving'} onClick={prendreLaDirectionDuDepartement}>
                      <GitBranch size={13} /> Désigner comme responsable de {monDepartement}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* ── LIENS FONCTIONNELS ────────────────────────────────────── */}
          <section className={`org-liaison-section${sectionOuverte === 'liens' ? ' is-ouverte' : ''}`}>
            <button type="button" className="org-liaison-section-titre" aria-expanded={sectionOuverte === 'liens'} onClick={() => setSectionOuverte(sectionOuverte === 'liens' ? '' : 'liens')}>
              <span>Autres liens <small>Fonctionnels, projet</small></span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {sectionOuverte === 'liens' && (
              <div className="org-liaison-section-corps">
                {mesLiens.length === 0
                  ? <p className="org-liaison-vide">Aucun lien fonctionnel.</p>
                  : (
                    <ul className="org-liaison-liste">
                      {mesLiens.map((lien) => {
                        const personne = index.parId.get(lien.manager_employee_id)
                        return (
                          <li key={lien.id}>
                            <Avatar personne={personne} taille={30} />
                            <span className="org-liaison-liste-texte">
                              <strong>{personne ? nomComplet(personne) : 'Personne retirée'}</strong>
                              <small>{TYPES_RELATION[lien.relationship_type] || lien.relationship_type}{lien.label ? ` · ${lien.label}` : ''}</small>
                            </span>
                            <button type="button" className="org-liaison-retirer" disabled={etat === 'saving'} onClick={() => retirerLien(lien)} aria-label={`Retirer le lien avec ${personne ? nomComplet(personne) : 'cette personne'}`}>
                              <X size={13} /> Retirer
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                <div className="org-liaison-ajout is-multiple">
                  <select value={nouveauLien.personne} disabled={etat === 'saving'} onChange={(evenement) => setNouveauLien({ ...nouveauLien, personne: evenement.target.value })} aria-label="Choisir une personne pour un lien fonctionnel">
                    <option value="">Ajouter un lien avec…</option>
                    {candidatsChef.map((personne) => <option key={personne.id} value={personne.id}>{nomComplet(personne)}</option>)}
                  </select>
                  <select value={nouveauLien.type} disabled={etat === 'saving'} onChange={(evenement) => setNouveauLien({ ...nouveauLien, type: evenement.target.value })} aria-label="Type de lien">
                    {Object.entries(TYPES_RELATION).map(([cle, libelle]) => <option key={cle} value={cle}>{libelle}</option>)}
                  </select>
                  <input value={nouveauLien.libelle} disabled={etat === 'saving'} onChange={(evenement) => setNouveauLien({ ...nouveauLien, libelle: evenement.target.value })} placeholder="Précision (facultatif)" aria-label="Précision du lien" />
                  <button type="button" className="org-liaison-bouton" disabled={!nouveauLien.personne || etat === 'saving'} onClick={ajouterLien}>
                    <Plus size={13} /> Ajouter
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* ── LE DESSIN, POUR VÉRIFIER ──────────────────────────────── */}
          <section className={`org-liaison-section${sectionOuverte === 'arbre' ? ' is-ouverte' : ''}`}>
            <button type="button" className="org-liaison-section-titre" aria-expanded={sectionOuverte === 'arbre'} onClick={() => setSectionOuverte(sectionOuverte === 'arbre' ? '' : 'arbre')}>
              <span>Vérifier sur le dessin <small>Deux étages autour de vous</small></span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>
            {sectionOuverte === 'arbre' && (
              <div className="org-liaison-section-corps">
                {chargement
                  ? <p className="org-liaison-vide"><LoaderCircle size={13} className="org-liaison-tourne" /> Lecture de l’organigramme…</p>
                  : <ArbreReduit personnes={personnes} moiId={moi?.id} onChoisir={(personne) => { if (personne.id !== moi?.id) choisirChef(personne.id) }} />}
                <p className="org-liaison-legende">Cliquez une tête pour en faire votre responsable direct.</p>
              </div>
            )}
          </section>
        </div>

        <footer className="org-liaison-pied">
          <button type="button" className="org-liaison-secondaire" onClick={onVoirOrganigramme}>
            Voir l’organigramme complet
          </button>
        </footer>
      </section>
    </div>
  )
}
