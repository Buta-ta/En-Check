import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  GitBranch,
  GripVertical,
  Info,
  Download,
  Link2,
  LoaderCircle,
  Mail,
  MessageCircle,
  Network,
  Pencil,
  Rows3,
  Search,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { lienWhatsApp } from '../../lib/employee360'
import { construireArbreEquipes } from '../../lib/organigrammeEquipes'
import { getTeams } from '../../services/teamService'
import {
  cleDepartement,
  comparerPersonnes,
  construireArbre,
  construireIndex,
  descendantsDe,
  initialesDe,
  libelleNiveau,
  nomComplet as nom,
} from '../../lib/organigrammeArbre'
import { ecrireOrganigrammePdf, nomFichierOrganigramme } from '../../lib/organigrammePdf'
import TitreEditable from './TitreEditable'
import './OrganigrammeVue.css'

// ═══════════════════════════════════════════════════════════════════════════
// L'ORGANIGRAMME — « l'arbre par les personnes, le département comme cadre »
//                   (12/12/2026)
//
//   LA DEMANDE, TELLE QUELLE.
//     « Désormais chaque poste va être rattaché seulement à un département et
//       il y a déjà département/service dans le modal "fiche de l'employé" donc
//       tu peux seulement le réutiliser […] Ainsi l'organigramme rendra
//       simplement la vue. »
//     « On doit pouvoir déplacer chaque collaborateur dans un organigramme,
//       échanger l'ordre d'un à l'autre. »
//     « enlève moi cette partie, on ne comprend rien » → l'onglet
//       « Responsabilités / Unités & niveaux » est supprimé.
//
//   CE QUE CET ÉCRAN NE FAIT PLUS.
//     · il n'écrit AUCUN rattachement : le responsable se règle dans la fiche
//       employé, par le bouton liaison. Ici, on lit ;
//     · plus de mode « Organiser », plus de bande de formulaire ;
//     · plus d'onglet « Unités & niveaux ».
//
//   CE QU'IL FAIT ENCORE, ET QUI N'EST PAS UN RATTACHEMENT.
//     · réordonner deux personnes de même niveau — préférence d'AFFICHAGE, pas
//       une hiérarchie : au glisser, ou aux flèches (tactile et clavier) ;
//     · ouvrir la fiche d'un clic sur une carte.
//
//   ⚠️ LES POINTILLÉS NE SONT PLUS DESSINÉS. Entre deux cartes voisines, le
//   tracé mesurait 3 px de long : une poussière à l'écran, illisible sur la
//   capture du 12/12. L'information vit dans la fiche, pas dans un trait qu'on
//   ne voit pas.
// ═══════════════════════════════════════════════════════════════════════════

const personneVide = null
const equipesVides = []

function Carte({
  noeud,
  chefAilleurs,
  responsableDirect,
  portail,
  onOuvrir,
  onLiaison,
  onDeplacer,
  optionsPour,
  glisser,
  idsCibles,
  personneGlissee,
  onTitre,
  repliee = false,
  onDeplier,
}) {
  const personne = noeud.personne
  const telephone = String(personne.phone || '').trim()
  const whatsapp = lienWhatsApp(telephone)
  const email = typeof personne.email === 'string' ? personne.email.trim() : ''
  const options = optionsPour(personne)
  const peutReordonner = Boolean(options) && !repliee
  const cible = idsCibles.has(personne.id) && personneGlissee?.id !== personne.id
  const survole = glisser.surId === personne.id
  const carteRef = useRef(null)
  const profilRef = useRef(null)
  const timerFermeture = useRef(null)
  const [profilVisible, setProfilVisible] = useState(false)
  const [positionProfil, setPositionProfil] = useState(null)
  const profilId = `org-profil-${personne.id}`

  const ouvrirProfil = () => {
    if (timerFermeture.current) window.clearTimeout(timerFermeture.current)
    timerFermeture.current = null
    setProfilVisible(true)
  }
  const fermerProfil = () => {
    if (timerFermeture.current) window.clearTimeout(timerFermeture.current)
    timerFermeture.current = window.setTimeout(() => {
      const elementActif = document.activeElement
      if (carteRef.current?.contains(elementActif) || profilRef.current?.contains(elementActif)) {
        timerFermeture.current = null
        return
      }
      setProfilVisible(false)
      setPositionProfil(null)
      timerFermeture.current = null
    }, 140)
  }

  useEffect(() => () => {
    if (timerFermeture.current) window.clearTimeout(timerFermeture.current)
  }, [])

  useLayoutEffect(() => {
    if (!profilVisible) return undefined
    const actualiserPosition = () => {
      const ancre = carteRef.current?.getBoundingClientRect()
      const profil = profilRef.current
      if (!ancre || !profil) return

      const rectangle = profil.getBoundingClientRect()
      const marge = 12
      const largeur = rectangle.width || Math.min(320, window.innerWidth - marge * 2)
      const hauteur = rectangle.height || 220
      const gauche = Math.max(marge, Math.min(
        ancre.left + (ancre.width - largeur) / 2,
        window.innerWidth - largeur - marge,
      ))
      let haut = ancre.bottom + 8
      if (haut + hauteur > window.innerHeight - marge) haut = ancre.top - hauteur - 8
      haut = Math.max(marge, Math.min(haut, window.innerHeight - hauteur - marge))
      setPositionProfil((courant) => courant?.haut === haut && courant?.gauche === gauche
        ? courant
        : { haut, gauche })
    }

    actualiserPosition()
    window.addEventListener('resize', actualiserPosition)
    window.addEventListener('scroll', actualiserPosition, true)
    return () => {
      window.removeEventListener('resize', actualiserPosition)
      window.removeEventListener('scroll', actualiserPosition, true)
    }
  }, [profilVisible, personne.id])

  return (
    <li className="org-branche">
      <div
        className={`org-noeud${cible ? ' is-cible' : ''}${survole ? ' is-survol' : ''}`}
        onDragOver={cible ? (evenement) => { evenement.preventDefault(); glisser.sur(personne.id) } : undefined}
        onDragLeave={cible ? () => glisser.sur('') : undefined}
        onDrop={cible ? (evenement) => { evenement.preventDefault(); glisser.deposer(personne) } : undefined}
      >
        <article
          ref={carteRef}
          className={`org-carte${!repliee && noeud.enfants.length ? ' org-carte--parent' : ''}${repliee ? ' org-carte--repliee' : ''}`}
          data-profondeur={noeud.profondeur}
          onMouseEnter={ouvrirProfil}
          onMouseLeave={(evenement) => {
            if (!profilRef.current?.contains(evenement.relatedTarget)) fermerProfil()
          }}
          onFocusCapture={ouvrirProfil}
          onBlurCapture={(evenement) => {
            if (!evenement.currentTarget.contains(evenement.relatedTarget)) fermerProfil()
          }}
        >
          <button
            type="button"
            className="org-carte-identite"
            onClick={() => onOuvrir?.(personne)}
            aria-label={`Ouvrir la fiche de ${nom(personne)}`}
            aria-describedby={profilVisible ? profilId : undefined}
            draggable={peutReordonner}
            onDragStart={peutReordonner
              ? (evenement) => {
                evenement.dataTransfer.effectAllowed = 'move'
                evenement.dataTransfer.setData('text/plain', personne.id)
                glisser.debut(personne)
              }
              : undefined}
            onDragEnd={peutReordonner ? () => glisser.fin() : undefined}
          >
            <span className="org-avatar">
              {personne.photo_url ? <img src={personne.photo_url} alt="" /> : initialesDe(personne) || <UserRound size={19} />}
            </span>
            <span className="org-identite-texte">
              <strong>{nom(personne)}</strong>
              <span>{repliee ? `${noeud.enfants.length} en dessous · replié` : personne.position || 'Poste à préciser'}</span>
            </span>
            {peutReordonner && <GripVertical size={13} className="org-poignee" aria-hidden="true" />}
          </button>

          {repliee ? (
            <button type="button" className="org-replier" onClick={() => onDeplier?.(personne.id)} aria-label={`Déplier ${nom(personne)}`} aria-expanded="false">
              <ChevronRight size={13} />
            </button>
          ) : (
            <>
              {/*  Le chef est dans un autre département : la carte le dit. */}
              {chefAilleurs && (
                <p className="org-rattache-ailleurs">
                  <GitBranch size={10} aria-hidden="true" /> {nom(chefAilleurs)}
                </p>
              )}

              <div className="org-carte-bas">
                <TitreEditable
                  valeur={personne.org_title}
                  automatique={libelleNiveau(noeud.profondeur)}
                  peutModifier={Boolean(onTitre)}
                  onEnregistrer={onTitre ? (titre) => onTitre(personne, titre) : undefined}
                  nom={nom(personne)}
                />
                {(noeud.nbEnfants ?? noeud.enfants.length) > 0
                  ? <span className="org-effectif"><Users size={12} aria-hidden="true" /> {noeud.nbEnfants ?? noeud.enfants.length} direct{(noeud.nbEnfants ?? noeud.enfants.length) > 1 ? 's' : ''}</span>
                  : <span className="org-effectif org-effectif--vide">Sans subordonné</span>}
              </div>

              {options && (
                <span className="org-ordre">
                  <button type="button" onClick={() => onDeplacer(personne, -1)} disabled={!options.monte} aria-label={`Monter ${nom(personne)}`}><ArrowLeft size={12} /></button>
                  <span>{options.rang}</span>
                  <button type="button" onClick={() => onDeplacer(personne, 1)} disabled={!options.descend} aria-label={`Descendre ${nom(personne)}`}><ArrowRight size={12} /></button>
                </span>
              )}
            </>
          )}
        </article>
        {profilVisible && createPortal(
          <aside
            ref={profilRef}
            id={profilId}
            className="org-profil-survol"
            role="group"
            aria-label={`Profil de ${nom(personne)}`}
            onMouseEnter={ouvrirProfil}
            onMouseLeave={fermerProfil}
            onBlurCapture={(evenement) => {
              if (!evenement.currentTarget.contains(evenement.relatedTarget)) fermerProfil()
            }}
            style={{
              top: positionProfil?.haut ?? 0,
              left: positionProfil?.gauche ?? 0,
              visibility: positionProfil ? 'visible' : 'hidden',
            }}
          >
            <div className="org-profil-entete">
              <span className="org-profil-avatar">
                {personne.photo_url
                  ? <img src={personne.photo_url} alt="" />
                  : initialesDe(personne) || <UserRound size={18} aria-hidden="true" />}
              </span>
              <span className="org-profil-identite">
                <strong>{nom(personne)}</strong>
                <span className="org-profil-poste">{personne.position || 'Poste à préciser'}</span>
                <span className="org-profil-departement">
                  <Building2 size={11} aria-hidden="true" />
                  <span>{personne.department || 'Département non renseigné'}</span>
                </span>
              </span>
            </div>
            <dl className="org-profil-coordonnees">
              <div className="org-profil-coordonnee org-profil-coordonnee--whatsapp">
                <dt><MessageCircle size={13} aria-hidden="true" /> WhatsApp</dt>
                <dd>
                  {telephone
                    ? whatsapp
                      ? <a href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`Écrire à ${nom(personne)} sur WhatsApp`}>{telephone}</a>
                      : <span>{telephone}</span>
                    : <span className="org-profil-valeur-absente">Non renseigné</span>}
                </dd>
              </div>
              <div className="org-profil-coordonnee org-profil-coordonnee--email">
                <dt><Mail size={13} aria-hidden="true" /> E-mail</dt>
                <dd>
                  {email
                    ? <a href={`mailto:${email}`} aria-label={`Envoyer un e-mail à ${nom(personne)}`}>{email}</a>
                    : <span className="org-profil-valeur-absente">Non renseigné</span>}
                </dd>
              </div>
            </dl>
            <div className="org-profil-responsable">
              <span className="org-profil-responsable-titre">Responsable direct</span>
              {responsableDirect ? (
                <div className="org-profil-responsable-personne">
                  <span className="org-profil-responsable-avatar" aria-hidden="true">
                    {responsableDirect.photo_url
                      ? <img src={responsableDirect.photo_url} alt="" />
                      : initialesDe(responsableDirect) || <UserRound size={15} />}
                  </span>
                  <span className="org-profil-responsable-identite">
                    <strong>{nom(responsableDirect)}</strong>
                    <span>{responsableDirect.position || 'Poste à préciser'}</span>
                  </span>
                </div>
              ) : (
                <p className="org-profil-responsable-absent">
                  <UserRound size={14} aria-hidden="true" />
                  {personne.manager_employee_id ? 'Non disponible' : 'Non renseigné'}
                </p>
              )}
            </div>
          </aside>,
          portail?.current || document.body,
        )}
        {onLiaison && !repliee && (
          <button type="button" className="org-carte-liaison" onClick={() => onLiaison(personne)} aria-label={`Rattacher ${nom(personne)}`} title="Rattachement">
            <Link2 size={12} aria-hidden="true" />
          </button>
        )}
        {/*  ⚠️ Ici se ferme `.org-noeud`, AVANT les enfants. Ce div est un
            flex en ligne (carte + bouton liaison) : si la liste des enfants
            restait dedans, la descendance se poserait À CÔTÉ de la carte au
            lieu de dessous, et la pyramide redeviendrait une rangée. La
            branche (`.org-branche`, en colonne) porte les deux. */}
      </div>
      {!repliee && noeud.enfants.length > 0 && (
        <ul className="org-enfants">
          {noeud.enfants.map((enfant) => (
            <Carte
              key={enfant.personne.id}
              noeud={enfant}
              chefAilleurs={null}
              responsableDirect={personne}
              portail={portail}
              onOuvrir={onOuvrir}
              onLiaison={onLiaison}
              onDeplacer={onDeplacer}
              optionsPour={optionsPour}
              glisser={glisser}
              idsCibles={idsCibles}
              personneGlissee={personneGlissee}
              onTitre={onTitre}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

const texteLienEquipe = (equipe, equipesParId) => {
  const lien = equipe.lienHierarchique?.type
  if (lien === 'liee') return `Rattachée à ${equipesParId.get(equipe.parentEquipeId)?.name || 'une autre équipe'} par le responsable direct.`
  if (lien === 'ambigue') {
    const noms = (equipe.lienHierarchique.equipesCandidates || [])
      .map((id) => equipesParId.get(id)?.name)
      .filter(Boolean)
    return `Lien non affiché : plusieurs équipes possibles${noms.length ? ` (${noms.join(', ')})` : ''}.`
  }
  if (lien === 'sans-responsable') return 'Responsable d’équipe non renseigné.'
  if (lien === 'responsable-indisponible') return 'Fiche du responsable indisponible : aucun lien déduit.'
  if (lien === 'boucle-ecartee') return 'Lien écarté : boucle détectée dans les responsables.'
  if (lien === 'sans-equipe-superieure') return 'Aucune équipe active dirigée par le responsable direct.'
  return 'Aucun responsable direct enregistré pour le chef d’équipe.'
}

function CarteEquipeOrganigramme({ equipe, equipesParId }) {
  const membres = equipe.members || []
  const responsable = equipe.leader
  const identifiantResponsable = equipe.leader_employee_id || responsable?.id
  const effectif = Number.isFinite(equipe.member_count) ? equipe.member_count : membres.length

  return (
    <li className="org-equipe-branche" aria-label={`Équipe ${equipe.name || 'sans nom'}`}>
      <article
        className={`org-equipe-carte${equipe.enfants.length ? ' org-equipe-carte--parent' : ''}`}
        style={{ '--org-equipe-accent': equipe.color || 'var(--charte-texte)' }}
      >
        <header className="org-equipe-tete">
          <span className="org-equipe-signet" aria-hidden="true"><Users size={15} /></span>
          <span className="org-equipe-nom">
            <strong>{equipe.name || 'Équipe sans nom'}</strong>
            <small>{equipe.description || 'Aucune description'}</small>
          </span>
          <span className="org-equipe-effectif">{effectif} membre{effectif === 1 ? '' : 's'}</span>
        </header>

        <div className={`org-equipe-responsable${responsable ? '' : ' is-vide'}`}>
          <span className="org-equipe-avatar">
            {responsable?.photo_url
              ? <img src={responsable.photo_url} alt="" />
              : initialesDe(responsable) || <UserRound size={16} aria-hidden="true" />}
          </span>
          <span className="org-equipe-responsable-texte">
            <small>Responsable d’équipe</small>
            <strong>{responsable ? nom(responsable) : identifiantResponsable ? 'Fiche indisponible' : 'Non désigné'}</strong>
            {responsable?.position && <span>{responsable.position}</span>}
          </span>
        </div>

        {membres.length > 0 ? (
          <ul className="org-equipe-membres" aria-label={`Membres de ${equipe.name}`}>
            {membres.slice(0, 4).map((membre) => {
              const personne = membre.employee || membre
              const id = personne.id || membre.employee_id || membre.id
              const estResponsable = id === identifiantResponsable
              return (
                <li key={id} title={`${nom(personne)}${estResponsable ? ' — responsable' : ''}`}>
                  <span className="org-equipe-avatar org-equipe-avatar--petit">
                    {personne.photo_url
                      ? <img src={personne.photo_url} alt="" />
                      : initialesDe(personne) || <UserRound size={12} aria-hidden="true" />}
                  </span>
                  <span>{nom(personne)}{estResponsable ? ' · responsable' : ''}</span>
                </li>
              )
            })}
            {membres.length > 4 && <li className="org-equipe-plus">+{membres.length - 4} autres</li>}
          </ul>
        ) : (
          <p className="org-equipe-sans-membre">Aucun membre actif chargé.</p>
        )}

        <p className={`org-equipe-lien org-equipe-lien--${equipe.lienHierarchique.type}`}>
          <GitBranch size={12} aria-hidden="true" />
          <span>{texteLienEquipe(equipe, equipesParId)}</span>
        </p>
      </article>
      {equipe.enfants.length > 0 && (
        <ul className="org-equipe-enfants">
          {equipe.enfants.map((enfant) => (
            <CarteEquipeOrganigramme key={enfant.id} equipe={enfant} equipesParId={equipesParId} />
          ))}
        </ul>
      )}
    </li>
  )
}

export default function OrganigrammeVue({
  employes = [],
  enterpriseId,
  /*  Le nom part dans l'en-tête du PDF et dans le nom du fichier. Facultatif :
      sans lui, l'organigramme reste lisible, il n'est juste plus daté. */
  nomEntreprise = '',
  onEdit,
  onLiaison,
  modal = false,
  onClose,
  initialEmployeeId = '',
  onChanged,
}) {
  const [search, setSearch] = useState('')
  const [departement, setDepartement] = useState('all')
  /*  Trois façons de lire les données existantes : l'arbre des personnes,
   *  les colonnes de départements et les équipes (liens déduits des seuls
   *  responsables directs déjà enregistrés). Le choix survit à la fermeture. */
  const [modeVue, setModeVue] = useState(() => {
    try {
      const modeMemorise = window.localStorage.getItem('encheck-organigramme-mode')
      return ['colonnes', 'equipes'].includes(modeMemorise) ? modeMemorise : 'pyramide'
    } catch {
      return 'pyramide'
    }
  })

  const choisirMode = (mode) => {
    setModeVue(mode)
    try { window.localStorage.setItem('encheck-organigramme-mode', mode) } catch { /* mode privé */ }
  }
  const [collapsedIds, setCollapsedIds] = useState(() => new Set())
  const [sectionsRepliees, setSectionsRepliees] = useState(() => new Set())
  const [survolId, setSurvolId] = useState('')
  const [personneGlissee, setPersonneGlissee] = useState(personneVide)
  const [etat, setEtat] = useState('saved')
  const [erreur, setErreur] = useState('')
  const [, setFicheCible] = useState('')
  const [donnees, setDonnees] = useState(null)
  const [chargement, setChargement] = useState(Boolean(enterpriseId))
  const [lectureImpossible, setLectureImpossible] = useState(false)
  const [lectureEquipesImpossible, setLectureEquipesImpossible] = useState(false)
  const portailRef = useRef(null)

  //  ⚠️ La liste `employes` est lue par une référence, pas par la dépendance :
  //  la page Employés la remplace à chaque rechargement, et la mettre dans les
  //  dépendances relancerait la lecture en boucle.
  const employesRef = useRef(employes)
  useEffect(() => { employesRef.current = employes }, [employes])

  useEffect(() => {
    const surEchap = (evenement) => {
      if (evenement.key !== 'Escape') return
      evenement.stopPropagation()
      onClose?.()
    }
    document.addEventListener('keydown', surEchap, true)
    return () => document.removeEventListener('keydown', surEchap, true)
  }, [onClose])

  useEffect(() => {
    if (initialEmployeeId) setFicheCible(initialEmployeeId)
  }, [initialEmployeeId])

  //  L'organigramme lit l'entreprise ENTIÈRE : la page Employés filtre parfois
  //  la liste (recherche, page courante), et un arbre bâti sur trois fiches
  //  déclarerait chef absent quelqu'un qui existe.
  useEffect(() => {
    if (!enterpriseId) { setChargement(false); return undefined }
    let annule = false
    setChargement(true)
    ;(async () => {
      const [employesResultat, lignesResultat, chefsResultat, equipesResultat] = await Promise.all([
        supabase.from('employees')
          .select('id, first_name, last_name, position, department, phone, email, photo_url, manager_employee_id, org_sort_order, enterprise_id, is_active, org_title')
          .eq('enterprise_id', enterpriseId),
        supabase.from('employee_reporting_lines')
          .select('id, employee_id, manager_employee_id, relationship_type, label')
          .eq('enterprise_id', enterpriseId),
        supabase.from('enterprise_department_leads')
          .select('id, department, employee_id')
          .eq('enterprise_id', enterpriseId),
        getTeams(enterpriseId, { includeMembers: true }).catch((error) => ({ data: null, error })),
      ])
      if (annule) return
      //  ⚠️ Si la lecture des personnes échoue, on ne fabrique PAS un arbre
      //  avec la liste de la page : cette liste est filtrée par sa recherche,
      //  sa pagination et son entreprise. Un organigramme bâti dessus déclare
      //  « racine » quelqu'un dont le chef existe — pire qu'une erreur, une
      //  erreur qui a l'air juste. On le dit.
      setLectureEquipesImpossible(Boolean(equipesResultat.error))
      if (employesResultat.error) {
        setLectureImpossible(true)
        setDonnees({
          personnes: [],
          liens: [],
          chefs: [],
          equipes: equipesResultat.error ? [] : equipesResultat.data || [],
        })
        setChargement(false)
        return
      }
      setLectureImpossible(false)
      setDonnees({
        personnes: (employesResultat.data || []).filter((personne) =>
          personne.is_active !== false && personne.enterprise_id === enterpriseId),
        liens: lignesResultat.error ? [] : lignesResultat.data || [],
        chefs: chefsResultat.error ? [] : chefsResultat.data || [],
        equipes: equipesResultat.error ? [] : equipesResultat.data || [],
      })
      setChargement(false)
    })().catch(() => {
      if (annule) return
      setLectureImpossible(true)
      setLectureEquipesImpossible(true)
      setChargement(false)
    })
    return () => { annule = true }
  }, [enterpriseId])

  const personnes = useMemo(
    () => (donnees?.personnes || []).slice().sort(comparerPersonnes),
    [donnees],
  )
  const chefsDepartements = donnees?.chefs || []
  const index = useMemo(() => construireIndex(personnes), [personnes])
  const equipes = donnees?.equipes || equipesVides
  const arbreEquipes = useMemo(() => construireArbreEquipes(equipes), [equipes])
  const equipesParId = useMemo(() => new Map(equipes.map((equipe) => [equipe.id, equipe])), [equipes])

  const departements = useMemo(() => {
    const vus = new Map()
    personnes.forEach((personne) => {
      const cle = cleDepartement(personne.department)
      if (!cle || vus.has(cle)) return
      vus.set(cle, String(personne.department).trim())
    })
    return [...vus.values()].sort((a, b) => a.localeCompare(b, 'fr'))
  }, [personnes])

  /*  Le périmètre d'un filtre de département : le département demandé, et lui
      seul. On ne remonte PAS chercher les chefs.
      Pourquoi : une carte dit déjà « rattaché à X » quand son chef est ailleurs
      (voir `rattacheAilleurs`). Faire venir le chef par la force transformait
      le filtre « Ressources humaines » en « tout le monde », et la carte se
      contredisait elle-même. Le filtre cache ; la carte explique. */
  const perimetre = useMemo(() => {
    if (departement === 'all') return personnes
    const cle = cleDepartement(departement)
    return personnes.filter((personne) => cleDepartement(personne.department) === cle)
  }, [personnes, departement])

  const recherche = search.trim().toLocaleLowerCase('fr')
  const perimetreFiltre = useMemo(() => {
    if (!recherche) return perimetre
    const gardes = new Set()
    perimetre.forEach((personne) => {
      const texte = [nom(personne), personne.position, personne.department]
        .filter(Boolean).join(' ').toLocaleLowerCase('fr')
      if (!texte.includes(recherche)) return
      gardes.add(personne.id)
      descendantsDe(index, personne).forEach((descendant) => gardes.add(descendant.id))
      let courant = index.parId.get(personne.manager_employee_id)
      while (courant && !gardes.has(courant.id)) {
        gardes.add(courant.id)
        courant = index.parId.get(courant.manager_employee_id)
      }
    })
    return perimetre.filter((personne) => gardes.has(personne.id))
  }, [perimetre, recherche, index])

  const { sections, sansDepartement } = useMemo(
    () => construireArbre(perimetreFiltre, { grouperParDepartement: true }),
    [perimetreFiltre],
  )
  const sectionsVisibles = useMemo(
    () => sections.filter((section) => section.noeuds.length > 0),
    [sections],
  )

  /*  ═══ LA PYRAMIDE (13/12/2026) ═════════════════════════════════════════
   *
   *  « LA VUE N'EST PAS UNE PYRAMIDE. »
   *
   *  Le classement par département fait des COLONNES : deux personnes de
   *  deux départements différents se retrouvent côte à côte, même quand
   *  l'une dépend de l'autre. Hippo (INFORMATIQUE) et Emma (INFORMATIQUE
   *  CHOQUE) s'affichaient ainsi frère et sœur alors qu'Emma est sous Hippo.
   *
   *  La pyramide ne groupe RIEN : elle plante un seul arbre, toutes
   *  personnes mêlées, et la descendance fait la pente. Le département
   *  reste sur la carte (l'étiquette en bas) — il continue de décrire la
   *  personne, il ne découpe plus l'écran.
   *
   *  ⚠️ Les deux vues lisent le MÊME modèle (`construireArbre`), avec
   *  seulement `grouperParDepartement: false`. Aucune règle de hiérarchie
   *  n'est dupliquée : une correction dans le modèle vaut pour les deux.
   */
  //  ⚠️ L'index doit porter sur LA MÊME LISTE que l'arbre. Passer l'index de
  //  tout le monde ferait croire qu'une personne filtrée a encore son chef,
  //  et la carte dirait « rattaché à X » pour un X absent de l'écran.
  const arbreGlobal = useMemo(
    () => construireArbre(perimetreFiltre, { grouperParDepartement: false }).arbre,
    [perimetreFiltre],
  )

  /*  ═══ LE PDF ══════════════════════════════════════════════════════════════
   *  `arbreGlobal` est l'arbre COMPLET, filtres appliqués : c'est celui de la
   *  pyramide. En mode colonnes, le bouton exporte donc la pyramide — le même
   *  contenu, sous la forme qui se lit sur une feuille. Le dire dans le titre
   *  du bouton vaut mieux que laisser croire à une capture de l'écran.
   *
   *  ⚠️ LE RENDU EST SYNCHRONE, ET C'EST VOLONTAIRE. jsPDF dessine en
   *  quelques millisecondes sur une entreprise de trente personnes ; passer
   *  par un `import()` dynamique ajouterait un état « préparation » que rien
   *  ne justifie, et un test de plus à écrire. Le drapeau ci-dessous n'existe
   *  que pour empêcher le double clic. */
  const [exportEnCours, setExportEnCours] = useState(false)
  /*  ⚠️ LE TITRE S'ÉCRIT DANS `employees`, PAS DANS UN ÉTAT LOCAL.
   *  Il part dans le PDF et dans la fiche : un titre qui ne vivrait que
   *  dans la session serait perdu à la fermeture, et le document envoyé en
   *  réunion porterait l'ancien libellé.
   *
   *  `.select('id')` n'est pas décoratif : une modification refusée par une
   *  règle de sécurité revient SANS erreur et avec ZÉRO ligne touchée. On
   *  rend donc le refus visible plutôt que d'afficher un titre qui n'existe
   *  pas en base (constat du 10/12/2026, réutilisé ici).
   */
  const enregistrerTitre = async (personne, titre) => {
    const valeur = titre ? String(titre).trim().slice(0, 60) : null
    const precedente = personnes.find((item) => item.id === personne.id)?.org_title ?? null
    //  Rien à écrire : on rend « vrai » pour que le champ se referme.
    if (valeur === precedente) return true

    const { data, error } = await supabase.from('employees')
      .update({ org_title: valeur })
      .eq('id', personne.id)
      .eq('enterprise_id', enterpriseId)
      .select('id')
    if (error) {
      setErreur(`Le titre n’a pas été enregistré : ${error.message}. Rien n’a changé.`)
      return false
    }
    if (!data?.length) {
      setErreur('Le titre n’a pas été enregistré : vos droits sur cette entreprise ne le permettent pas. Rien n’a changé.')
      return false
    }
    //  L'état s'appelle `donnees` : `personnes` n'est qu'une vue triée.
    setDonnees((courant) => (courant ? {
      ...courant,
      personnes: courant.personnes.map((item) =>
        item.id === personne.id ? { ...item, org_title: valeur } : item),
    } : courant))
    setErreur('')
    onChanged?.()
    return true
  }

  const telechargerPdf = () => {
    if (!arbreGlobal.length) return
    setExportEnCours(true)
    try {
      const doc = ecrireOrganigrammePdf(arbreGlobal, {
        entreprise: nomEntreprise,
        editeLe: new Date().toLocaleDateString('fr-FR'),
        filtre: departement === 'all' ? '' : `Departement : ${departement}`,
      })
      doc.save(nomFichierOrganigramme(nomEntreprise))
    } catch (erreurPdf) {
      //  Un PDF qui échoue en silence laisserait croire à un clic perdu.
      setErreur(`Le PDF n’a pas pu être produit : ${erreurPdf.message}`)
    } finally {
      setExportEnCours(false)
    }
  }

  const total = personnes.length
  const rattaches = personnes.filter((personne) => Boolean(
    personne.manager_employee_id && index.parId.has(personne.manager_employee_id),
  )).length

  const optionsPour = (personne) => {
    const groupe = index.parChef.get(personne.manager_employee_id) || []
    if (groupe.length < 2) return null
    const position = groupe.findIndex((autre) => autre.id === personne.id)
    return {
      rang: position + 1,
      monte: position > 0,
      descend: position < groupe.length - 1,
    }
  }

  const appliquerOrdre = async (reordonne) => {
    const ordres = new Map(reordonne.map((autre, position) => [autre.id, (position + 1) * 10]))
    setEtat('saving')
    setErreur('')
    setDonnees((courant) => courant ? {
      ...courant,
      personnes: courant.personnes.map((personne) =>
        ordres.has(personne.id) ? { ...personne, org_sort_order: ordres.get(personne.id) } : personne),
    } : courant)

    //  L'ordre n'est pas une donnée métier : si l'écriture échoue, on recharge
    //  le tri d'avant et on le dit. Une préférence perdue en silence serait
    //  pire qu'un message d'erreur.
    const resultats = await Promise.all(reordonne.map((autre) =>
      supabase.from('employees')
        .update({ org_sort_order: ordres.get(autre.id) })
        .eq('id', autre.id)
        .eq('enterprise_id', enterpriseId)
        .select('id')))
    const refus = resultats.find((resultat) => resultat.error) || resultats.find((resultat) => !resultat.data?.length)
    if (!refus) {
      setEtat('saved')
      onChanged?.()
      return
    }
    setEtat('error')
    setErreur('L’ordre n’a pas été enregistré : vos droits sur cette entreprise ne le permettent pas. Rien n’a changé.')
    //  On relit la base au lieu de « défaire » à la main : une écriture a pu
    //  passer et une autre non, et seule la base dit la vérité.
    const { data } = await supabase.from('employees')
      .select('id, first_name, last_name, position, department, phone, email, photo_url, manager_employee_id, org_sort_order, enterprise_id, is_active, org_title')
      .eq('enterprise_id', enterpriseId)
    if (Array.isArray(data) && data.length) {
      setDonnees((courant) => courant ? { ...courant, personnes: data.filter((personne) => personne.is_active !== false) } : courant)
    }
  }

  const deplacer = (personne, direction) => {
    const groupe = (index.parChef.get(personne.manager_employee_id) || []).slice().sort(comparerPersonnes)
    const depart = groupe.findIndex((autre) => autre.id === personne.id)
    const cible = depart + direction
    if (depart < 0 || cible < 0 || cible >= groupe.length) return
    const reordonne = groupe.slice()
    reordonne.splice(depart, 1)
    reordonne.splice(cible, 0, personne)
    appliquerOrdre(reordonne)
  }

  const glisser = {
    surId: survolId,
    debut: (personne) => { setPersonneGlissee(personne); setErreur('') },
    sur: (identifiant) => setSurvolId(identifiant),
    fin: () => { setSurvolId(''); setPersonneGlissee(personneVide) },
    deposer: (cible) => {
      const personne = personneGlissee
      setSurvolId('')
      setPersonneGlissee(personneVide)
      if (!personne || personne.id === cible.id) return

      //  ⚠️ Un glisser ne change JAMAIS un responsable. Lâcher sur quelqu'un
      //  d'un autre étage ne fait rien, et l'écran l'explique au lieu de
      //  deviner — deviner reviendrait à modifier la hiérarchie par accident.
      const memeNiveau = (personne.manager_employee_id || null) === (cible.manager_employee_id || null)
      if (!memeNiveau) {
        setEtat('error')
        setErreur('On ne déplace qu’entre deux personnes de même niveau. Pour changer de responsable : ouvrez la fiche, bouton liaison.')
        return
      }
      const groupe = (index.parChef.get(cible.manager_employee_id) || []).slice().sort(comparerPersonnes)
      const reordonne = groupe.filter((autre) => autre.id !== personne.id)
      const position = reordonne.findIndex((autre) => autre.id === cible.id)
      reordonne.splice(position, 0, personne)
      appliquerOrdre(reordonne)
    },
  }

  const idsCibles = useMemo(() => {
    if (!personneGlissee) return new Set()
    return new Set(personnes
      .filter((personne) => (personne.manager_employee_id || null) === (personneGlissee.manager_employee_id || null))
      .map((personne) => personne.id))
  }, [personneGlissee, personnes])

  const replier = (identifiant) => setCollapsedIds((courant) => {
    const suivant = new Set(courant)
    if (suivant.has(identifiant)) suivant.delete(identifiant)
    else suivant.add(identifiant)
    return suivant
  })

  const basculerSection = (cle) => setSectionsRepliees((courant) => {
    const suivant = new Set(courant)
    if (suivant.has(cle)) suivant.delete(cle)
    else suivant.add(cle)
    return suivant
  })

  const idsNoeuds = useMemo(() => {
    const liste = []
    const marcher = (noeuds) => noeuds.forEach((noeud) => {
      liste.push(noeud.personne.id)
      marcher(noeud.enfants)
    })
    sectionsVisibles.forEach((section) => marcher(section.noeuds))
    marcher(sansDepartement.noeuds)
    return liste
  }, [sectionsVisibles, sansDepartement])
  const toutReplie = idsNoeuds.length > 0 && idsNoeuds.every((identifiant) => collapsedIds.has(identifiant))

  const rendreCarte = (noeud) => (
    <Carte
      key={noeud.personne.id}
      noeud={noeud}
      chefAilleurs={noeud.rattacheAilleurs ? index.parId.get(noeud.personne.manager_employee_id) : null}
      responsableDirect={index.parId.get(noeud.personne.manager_employee_id) || null}
      portail={portailRef}
      onOuvrir={onEdit}
      onLiaison={onLiaison}
      onDeplacer={deplacer}
      optionsPour={optionsPour}
      glisser={glisser}
      idsCibles={idsCibles}
      personneGlissee={personneGlissee}
      onTitre={enregistrerTitre}
      repliee={collapsedIds.has(noeud.personne.id)}
      onDeplier={replier}
    />
  )

  const rendreColonne = (section, { sans = false } = {}) => {
    const cle = sans ? '__sans__' : section.cle
    const repliee = sectionsRepliees.has(cle)
    const chefLigne = sans ? null : chefsDepartements
      .find((ligne) => cleDepartement(ligne.department) === section.cle)
    const chef = chefLigne ? index.parId.get(chefLigne.employee_id) : null
    return (
      <section className={`org-colonne${sans ? ' org-colonne--sans' : ''}`} key={cle} aria-label={sans ? 'Sans département' : `Département ${section.titre}`}>
        <header className="org-colonne-tete">
          <button
            type="button"
            className="org-colonne-plier"
            onClick={() => basculerSection(cle)}
            aria-expanded={!repliee}
            aria-label={`${repliee ? 'Déplier' : 'Replier'} ${sans ? 'les personnes sans département' : `le département ${section.titre}`}`}
          >
            <Building2 size={13} aria-hidden="true" />
            <strong>{sans ? 'Sans département' : section.titre}</strong>
            <span className="org-colonne-effectif">{section.noeuds.length}</span>
            <ChevronDown size={13} className={repliee ? 'is-ferme' : ''} aria-hidden="true" />
          </button>
          {sans
            ? <p className="org-colonne-chef is-avertissement">À renseigner dans la fiche</p>
            : chef
              ? <p className="org-colonne-chef" title={`Responsable du département ${section.titre}`}><GitBranch size={11} aria-hidden="true" />{nom(chef)}</p>
              : <p className="org-colonne-chef is-avertissement">Responsable à désigner</p>}
        </header>
        {!repliee && <ul className="org-racines">{section.noeuds.map(rendreCarte)}</ul>}
      </section>
    )
  }

  return (
    <div ref={portailRef} className={modal ? 'org-modal-backdrop' : undefined} role={modal ? 'presentation' : undefined} onClick={modal ? onClose : undefined}>
      <section
        className={`org-vue${modal ? ' org-vue--modal' : ''}`}
        aria-label="Organigramme de l’entreprise"
        role={modal ? 'dialog' : undefined}
        aria-modal={modal ? 'true' : undefined}
        onClick={modal ? (evenement) => evenement.stopPropagation() : undefined}
      >
        <header className="org-entete">
          <h2 className="org-titre-court">
            <Network size={17} aria-hidden="true" />
            Organigramme
          </h2>
          <div className="org-entete-droite">
            <span className={`org-save-status org-save-status--${etat}`} aria-live="polite">
              {etat === 'saving'
                ? <><LoaderCircle size={13} className="org-spin" /> Enregistrement…</>
                : etat === 'error'
                  ? 'À vérifier'
                  : <><Check size={13} /> À jour</>}
            </span>
            {modal && <button type="button" className="org-modal-close" aria-label="Fermer l’organigramme" onClick={onClose}><X size={19} /></button>}
          </div>
        </header>

        <div className="org-outils">
          {modeVue !== 'equipes' && (
            <>
              <label className="org-recherche">
                <Search size={15} aria-hidden="true" />
                <input value={search} onChange={(evenement) => setSearch(evenement.target.value)} placeholder="Rechercher une personne, un poste…" aria-label="Rechercher dans l’organigramme" />
              </label>
              <label className="org-filtre">
                Département
                <select value={departement} onChange={(evenement) => setDepartement(evenement.target.value)} aria-label="Filtrer par département">
                  <option value="all">Tous</option>
                  {departements.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
            </>
          )}
          <div className="org-modes" role="group" aria-label="Mode de vue de l’organigramme">
            <button
              type="button"
              className={`org-mode${modeVue === 'pyramide' ? ' is-actif' : ''}`}
              onClick={() => choisirMode('pyramide')}
              aria-pressed={modeVue === 'pyramide'}
              title="Pyramide : un seul arbre, tous les départements mêlés"
            >
              <Network size={13} aria-hidden="true" /> Pyramide
            </button>
            <button
              type="button"
              className={`org-mode${modeVue === 'colonnes' ? ' is-actif' : ''}`}
              onClick={() => choisirMode('colonnes')}
              aria-pressed={modeVue === 'colonnes'}
              title="Colonnes : un cadre par département"
            >
              <Rows3 size={13} aria-hidden="true" /> Départements
            </button>
            <button
              type="button"
              className={`org-mode${modeVue === 'equipes' ? ' is-actif' : ''}`}
              onClick={() => choisirMode('equipes')}
              aria-pressed={modeVue === 'equipes'}
              title="Équipes : liens déduits des responsables directs existants"
            >
              <Users size={13} aria-hidden="true" /> Équipes
            </button>
          </div>
          {modeVue !== 'equipes' && (
            <>
              <button type="button" className="org-action-secondaire" disabled={!idsNoeuds.length} onClick={() => setCollapsedIds(toutReplie ? new Set() : new Set(idsNoeuds))}>
                {toutReplie ? 'Tout déplier' : 'Tout replier'}
              </button>
              <button
                type="button"
                className="org-action-secondaire"
                disabled={!arbreGlobal.length}
                onClick={telechargerPdf}
                title="Télécharger l’organigramme en PDF, arbre complet"
              >
                <Download size={13} aria-hidden="true" /> {exportEnCours ? 'Préparation…' : 'PDF'}
              </button>
            </>
          )}
        </div>

        {erreur && <p className="org-config-error" role="alert">{erreur}</p>}

        <p className={`org-note-lecture${modeVue === 'equipes' ? ' org-note-lecture--equipes' : ''}`}>
          <Info size={12} aria-hidden="true" />
          {modeVue === 'equipes'
            ? 'Lecture seule : un lien d’équipe apparaît seulement si le responsable direct de son chef dirige une autre équipe active. Aucun parent d’équipe n’est inventé ni enregistré.'
            : 'Lecture seule : le responsable se règle dans la fiche, bouton liaison. Ici on range et on ouvre.'}
        </p>

        {chargement ? (
          <div className="org-vide"><LoaderCircle size={24} className="org-spin" /><h3>Lecture de l’organisation…</h3></div>
        ) : modeVue === 'equipes' ? (
          lectureEquipesImpossible ? (
            <div className="org-vide">
              <Info size={24} />
              <h3>Les équipes n’ont pas pu être lues</h3>
              <p>Vérifiez votre connexion ou vos droits d’accès, puis rouvrez la fenêtre. Aucune hiérarchie n’est déduite sans ces données.</p>
            </div>
          ) : arbreEquipes.total === 0 ? (
            <div className="org-vide"><Users size={25} /><h3>Aucune équipe active à afficher</h3><p>Les équipes actives de cette entreprise apparaîtront ici.</p></div>
          ) : (
            <div className="org-equipes" aria-label="Hiérarchie des équipes">
              <ul className="org-equipes-racines">
                {arbreEquipes.racines.map((equipe) => (
                  <CarteEquipeOrganigramme key={equipe.id} equipe={equipe} equipesParId={equipesParId} />
                ))}
              </ul>
            </div>
          )
        ) : lectureImpossible ? (
          <div className="org-vide">
            <Info size={24} />
            <h3>L’organigramme n’a pas pu être lu</h3>
            <p>Vérifiez votre connexion, puis rouvrez la fenêtre. L’arbre n’est pas affiché à moitié : une personne dont le chef manque passerait pour un chef.</p>
          </div>
        ) : total === 0 ? (
          <div className="org-vide"><Network size={25} /><h3>Aucun collaborateur à afficher</h3><p>Les collaborateurs actifs de cette entreprise apparaîtront ici.</p></div>
        ) : perimetreFiltre.length === 0 ? (
          <div className="org-vide"><Search size={23} /><h3>Aucun résultat</h3><p>Essayez un autre nom, ou retirez le filtre de département.</p></div>
        ) : modeVue === 'pyramide' ? (
          /*  ═══ LA PYRAMIDE ═══════════════════════════════════════════════
           *  Un seul arbre : le sommet en haut, la descendance en dessous.
           *  Pas de cadre de département — il collait deux inconnus côte à
           *  côte et séparait un chef de son subordonné quand ils étaient
           *  dans deux départements. La colonne reste disponible par le
           *  bouton « Départements », juste au-dessus. */
          <div className="org-pyramide">
            <ul className="org-racines org-racines--pyramide">
              {arbreGlobal.map((noeud) => (
                <Carte
                  key={noeud.personne.id}
                  noeud={noeud}
                  chefAilleurs={noeud.rattacheAilleurs ? index.parId.get(noeud.personne.manager_employee_id) : null}
                  responsableDirect={index.parId.get(noeud.personne.manager_employee_id) || null}
                  portail={portailRef}
                  onOuvrir={onEdit}
                  onLiaison={onLiaison}
                  onDeplacer={deplacer}
                  optionsPour={optionsPour}
                  glisser={glisser}
                  idsCibles={idsCibles}
                  personneGlissee={personneGlissee}
                  onTitre={enregistrerTitre}
                />
              ))}
            </ul>
          </div>
        ) : (
          <div className="org-colonnes">
            {sectionsVisibles.map((section) => rendreColonne(section))}
            {sansDepartement.noeuds.length > 0 && rendreColonne(sansDepartement, { sans: true })}
          </div>
        )}

        <footer className="org-pied">
          {modeVue === 'equipes' ? (
            <>
              <span>{arbreEquipes.total} équipe{arbreEquipes.total === 1 ? '' : 's'} active{arbreEquipes.total === 1 ? '' : 's'}</span>
              <span aria-hidden="true">·</span>
              <span>{arbreEquipes.liens} lien{arbreEquipes.liens === 1 ? '' : 's'} déduit{arbreEquipes.liens === 1 ? '' : 's'} des responsables directs</span>
              <span className="org-pied-aide"><Info size={11} aria-hidden="true" /> Aucune relation écrite</span>
            </>
          ) : (
            <>
              <span>{total} collaborateur{total > 1 ? 's' : ''}</span>
              <span aria-hidden="true">·</span>
              <span>{rattaches} rattaché{rattaches > 1 ? 's' : ''} à un responsable</span>
              <span className="org-pied-aide"><Pencil size={11} aria-hidden="true" /> Une carte ouvre la fiche</span>
            </>
          )}
        </footer>
      </section>
    </div>
  )
}
