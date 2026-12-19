// ═══════════════════════════════════════════════════════════
// 📕 LA SIDEBAR — une seule, pour toute l'application
//
// Sa décision du 24/11 : « il faut refaire toute la sidebar. la sidebar
// de production doit etre refaite. Le modèle de rail est celui de la page
// employée, le dépliage est le registre qui se ferme. »
//
// Donc : le rail ivoire de la page Employés (cartes 2 px, ombre nette,
// actif en cartouche argile), et le panneau qui se comprime PAR PALIERS.
//
// ⚠️ Ce composant remplace DEUX barres qui vivaient en parallèle :
// SidebarRail + nav-panel (tableau de bord) et nav3-rail (page Employés,
// écrit en dur dans Employes.jsx). C'était la cause du « rien ne se
// passe » : le rail de la page Employés n'avait aucun panneau à dérouler.
//
// ⚠️ Il accepte une prop `encadre` : sur le tableau de bord la barre est
// posée dans la page (deux cartes), sur la page Employés elle vit dans
// une coque qui défile — les rayons et le fond diffèrent.
// ═══════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChevronDown, ChevronLeft, ChevronRight, LogOut, Moon, Search, Sun, Users } from 'lucide-react'
import EnCheckSearchTrigger from './EnCheckSearchTrigger'
import RegistreRepli from './RegistreRepli'
import SelecteurEntreprise from './SelecteurEntreprise'
import { useSidebarRepliee } from '../hooks/useSidebarRepliee.jsx'
import { useLibellesNavigation } from '../hooks/useLibellesNavigation'
import { appliquerLibelles } from '../services/libellesNavigation'
import RenommerOnglet from './RenommerOnglet'
import { useEntrepriseActiveOptionnel } from '../contexts/EntrepriseActiveContext'
import './SidebarUnique.css'

const LARGEUR_PANNEAU = 254

export default function SidebarUnique({
  sections = [],
  nomAdmin = '',
  initialeAdmin = '',
  darkMode = false,
  surTheme = () => {},
  surDeconnexion = () => {},
  vues = null,
  vueActive = '',
  surVue = () => {},
  entreprises = [],
  /* L'entreprise active provient désormais du contexte partagé
     (EntrepriseActiveProvider). La prop `entrepriseActive` est ignorée :
     une seule source de vérité pour toutes les pages. */
  entrepriseActive = null,
  surEntreprise = () => {},
  vueConsolidee = true,
  /** Le rôle décide du crayon : `admin` (le client) et `super_admin`. */
  admin = null,
}) {
  const { repliee, basculer, deplier, replier } = useSidebarRepliee()
  const { entrepriseId, setEntrepriseId } = useEntrepriseActiveOptionnel()

  /*  L'ENTREPRISE ACTIVE, résolue dans cet ordre :
        ① le contexte partagé, quand il porte un choix (PR #511, 09/12) ;
        ② la prop `entrepriseActive`, sinon — les pages qui ne sont pas encore
           passées au contexte gardent leur sélection. Sans ce repli, le rail
           affichait « Toutes » sur Configuration Pointeuse alors que la page,
           elle, savait quelle entreprise était ouverte : deux sources, deux
           réponses, et le client voit la mauvaise.
      Le repli disparaîtra quand toutes les pages écriront le contexte. */
  // Le dashboard transmet normalement la liste chargée depuis la base. En
  // superadmin, l’objet de session contient aussi cette liste : s’appuyer sur
  // ce repli évite de faire disparaître le sélecteur lors d’un rendu où la prop
  // est momentanément vide (navigation/rechargement).
  const entreprisesDisponibles = entreprises.length > 0
    ? entreprises
    : (admin?.role === 'super_admin' && Array.isArray(admin?.entreprises) ? admin.entreprises : [])
  const activeDuContexte = entreprisesDisponibles.find((e) => e && e.id === entrepriseId) || null
  /*  Si la PAGE change de choix (son propre sélecteur, la barre du haut), le
      contexte reste sur l'ancien et gagnerait toujours : on le réaligne. Le
      contexte est la mémoire ; il ne doit pas être une opinion figée. */
  useEffect(() => {
    const idPage = entrepriseActive?.id || null
    if (idPage && idPage !== entrepriseId && typeof setEntrepriseId === 'function') {
      setEntrepriseId(idPage)
    }
  }, [entrepriseActive?.id, entrepriseId, setEntrepriseId])
  const entrepriseActiveDuContexte = activeDuContexte || entrepriseActive || null

  /*  LES NOMS PERSONNALISÉS DE L'ENTREPRISE OUVERTE.
      La barre est le SEUL endroit qui affiche les libellés de navigation :
      c'est donc ici, et seulement ici, qu'ils doivent être appliqués. Les
      douze pages passent leur `sections` déjà construite ; si chacune devait
      penser à renommer, il suffirait d'une page qui l'oublie pour que le mot
      change d'une page à l'autre — et le client croirait le renommage perdu.
      Le chargement est NON BLOQUANT : la barre s'affiche d'abord avec les
      noms du produit, les noms personnalisés arrivent ensuite. */
  const { libelles, relire: relireLibelles } = useLibellesNavigation(entrepriseActiveDuContexte?.id || null)
  const sectionsAffichees = appliquerLibelles(sections, libelles)

  /*  QUI A LE DROIT DE RENOMMER — le crayon n'apparaît que pour eux.
      Le serveur tranche pour de bon (`admin_has_access_to_enterprise`), mais
      montrer un crayon à un employé qui se verrait refuser serait une fausse
      promesse. C'est le vocabulaire de TOUTE l'entreprise : un geste de
      responsable, pas un réglage personnel.
      Pas de crayon non plus dans la barre SANS entreprise (l'accueil super-
      admin) : il n'y aurait rien à renommer. */
  const peutRenommer = Boolean(entrepriseActiveDuContexte?.id)
    && (admin?.role === 'admin' || admin?.role === 'super_admin')

  /*  SUR TÉLÉPHONE, LE PIED QUITTE LA RANGÉE POUR LE PANNEAU.
      Mesure à 390 px : la rangée fait 374 px, l'entreprise 152, les six
      rubriques 252 — les trois actions de compte (thème, espace employé,
      déconnexion) et le profil tombaient 300 px hors de vue. On ne cache
      rien et on ne rétrécit pas les touches : ces actions descendent dans
      le panneau, qui est fait pour ça. La rangée garde la navigation. */
  const [ecranEtroit, setEcranEtroit] = useState(
    () => typeof window !== 'undefined' && window.innerWidth <= 820,
  )
  useEffect(() => {
    const suivre = () => setEcranEtroit(window.innerWidth <= 820)
    window.addEventListener('resize', suivre)
    return () => window.removeEventListener('resize', suivre)
  }, [])
  const piedDansLePanneau = ecranEtroit
  const racine = useRef(null)

  // ⚠️ UN CLIC DANS LE VIDE RABAT LA SIDEBAR — son choix du 24/11.
  // Le mécanisme existait dans DashboardExperience, mais il pilotait un état
  // LOCAL que cette barre n'écoute plus : il ne faisait donc rien. Il vit
  // ici, une fois, pour toutes les pages.
  // Il ne s'applique que si le panneau est ouvert ET sur un écran large :
  // sur téléphone, la barre est une rangée basse et n'a rien à rabattre.
  useEffect(() => {
    if (repliee) return undefined
    if (typeof window === 'undefined' || window.innerWidth <= 820) return undefined
    const clicDansLeVide = (evenement) => {
      if (racine.current && !racine.current.contains(evenement.target)) replier()
    }
    document.addEventListener('mousedown', clicDansLeVide)
    return () => document.removeEventListener('mousedown', clicDansLeVide)
  }, [repliee, replier])
  const { pathname } = useLocation()

  /*  SUR TÉLÉPHONE, LE PANNEAU SE REFERME QUAND ON CHANGE DE PAGE.
      Il est posé par-dessus la page et couvre presque tout l'écran : le
      laisser ouvert après un clic obligerait à le refermer à la main à
      chaque fois. Sur un grand écran, il reste ouvert — c'est une colonne,
      pas un volet. */
  useEffect(() => {
    if (typeof window === 'undefined') return
    // on ne dépend QUE du chemin : refermer au premier rendu sur mobile
    // est voulu, mais on ne veut pas rejouer l'effet à chaque état.
    if (window.innerWidth <= 820) replier()
  }, [pathname])
  const [filtre, setFiltre] = useState('')
  const [groupesReplies, setGroupesReplies] = useState({})

  const rubriques = sectionsAffichees.filter((s) => s && s.show !== false)
  const estActive = (section) => (section.items || []).some(
    (item) => item && item.show !== false && item.path === pathname,
  )

  // Le filtre ne s'applique que si on a tapé quelque chose : sinon tout est là.
  const terme = filtre.trim().toLowerCase()
  const correspond = (texte) => !terme || String(texte).toLowerCase().includes(terme)

  const ouvrirSurRubrique = (sectionId) => {
    if (repliee) deplier()
    // on déplie le groupe pour que sa rubrique soit visible
    setGroupesReplies((etat) => ({ ...etat, [sectionId]: false }))
    window.setTimeout(() => {
      const cible = document.querySelector(`.sb-groupe[data-rubrique="${sectionId}"]`)
      // ⚠️ scrollIntoView n'existe pas partout (jsdom, vieux navigateurs) :
      // sans ce garde-fou, un test ou un appareil ancien plante ici.
      if (cible && typeof cible.scrollIntoView === 'function') {
        cible.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      }
    }, 230)
  }

  return (
    <div ref={racine} className={`sb${repliee ? ' sb--repliee' : ''}`}>
      {/* ═══ LE RAIL : permanent, jamais animé ═══ */}
      <aside className="sb-rail" aria-label="Rubriques">
        {/* ═══ LA BANDE D'ENTREPRISE — le dos du registre ═══
            Son nom s'écrit à la verticale. Un clic fait SORTIR la liste du
            cadre, et la navigation reste fermée. */}
        <span className="sb-rail-logo sb-rail-logo--search">
          <EnCheckSearchTrigger size={26} plaque />
        </span>
        {entreprisesDisponibles.length > 0 && (
          <SelecteurEntreprise
            entreprises={entreprisesDisponibles}
            active={entrepriseActiveDuContexte}
            multi={entreprisesDisponibles.length > 1 || !entrepriseActiveDuContexte}
            vueConsolidee={vueConsolidee}
            surChoix={(entreprise) => {
              /*  09/12 — PR #511 a fait du contexte la source de vérité, mais a
                  oublié de prévenir la PAGE. Les écrans qui tiennent encore leur
                  propre choix (Administrateurs, et son écriture `admin` en
                  localStorage) ne recevaient plus rien : le geste était avalé.
                  On écrit le contexte, PUIS l'on prévient la page — l'un ne
                  remplace pas l'autre. L'écriture du contexte est mise à l'abri
                  d'un contexte incomplet : un rail ne doit pas casser la page. */
              if (typeof setEntrepriseId === 'function') {
                setEntrepriseId(entreprise?.id || null)
              }
              surEntreprise(entreprise)
            }}
          />
        )}
        <span className="sb-rail-sep" aria-hidden="true" />

        {rubriques.map((section) => {
          const Icone = section.icon
          const active = estActive(section)
          return (
            <button
              key={section.id}
              type="button"
              className={`sb-rail-item${active ? ' is-actif' : ''}`}
              aria-current={active ? 'true' : undefined}
              aria-label={section.label}
              title={section.label}
              onClick={() => ouvrirSurRubrique(section.id)}
            >
              {Icone ? <Icone size={18} aria-hidden="true" /> : null}
            </button>
          )
        })}

        {/* les vues de la page courante (ex. Équipes / Tâches sur Employés) :
            elles vivaient dans le rail de la page, elles vivent ici. */}
        {vues && vues.length > 0 && (
          <div className="sb-rail-vues" role="group" aria-label="Vues de la page">
            {vues.map((vue) => {
              const Icone = vue.icon
              const active = vueActive === vue.id
              return (
                <button
                  key={vue.id}
                  type="button"
                  className={`sb-rail-item sb-rail-sous${active ? ' is-actif' : ''}`}
                  aria-label={`Vue ${vue.label}`}
                  aria-current={active ? 'page' : undefined}
                  title={vue.label}
                  onClick={() => surVue(vue.id)}
                >
                  {Icone ? <Icone size={15} aria-hidden="true" /> : null}
                </button>
              )
            })}
          </div>
        )}

        {/*  LE PIED DE LA RANGÉE — actions de compte.
             Sur téléphone, la rangée n'a la place que pour la navigation
             et l'entreprise : ces trois actions passent dans le panneau
             (voir `piedDansLePanneau`), où on les cherche naturellement. */}
        <div className={`sb-rail-pied${piedDansLePanneau ? ' sb-pied-ranguee' : ''}`}>
          {!piedDansLePanneau && (
            <>
              <button
                type="button"
                className="sb-rail-item"
                onClick={surTheme}
                title={darkMode ? 'Passer en mode clair' : 'Passer en mode sombre'}
                aria-label={darkMode ? 'Passer en mode clair' : 'Passer en mode sombre'}
                aria-pressed={darkMode}
              >
                {darkMode ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
              </button>
              <a
                className="sb-rail-item"
                href="/employee/login"
                target="_blank"
                rel="noreferrer"
                title="Espace employé"
                aria-label="Espace employé (s'ouvre dans un nouvel onglet)"
              >
                <Users size={18} aria-hidden="true" />
              </a>
              <button
                type="button"
                className="sb-rail-item"
                onClick={surDeconnexion}
                title="Déconnexion"
                aria-label="Déconnexion"
              >
                <LogOut size={18} aria-hidden="true" />
              </button>
              {/* le compte mène au profil, comme dans l'ancienne barre */}
              <Link
                className="sb-rail-compte sidebar-profile-link"
                to="/admins"
                title={`${nomAdmin} — administrateur`}
                aria-label={`${nomAdmin} — ouvrir la page Administrateurs`}
              >
                {(initialeAdmin || nomAdmin || 'A').trim().charAt(0).toUpperCase()}
              </Link>
            </>
          )}
        </div>
      </aside>

      {/* ═══ LE REGISTRE : se comprime par paliers (son choix C) ═══ */}
      <RegistreRepli ferme={repliee} largeur={LARGEUR_PANNEAU} className="sb-panneau">
        <div className="sb-panneau-inner" style={{ width: `${LARGEUR_PANNEAU}px` }}>
          <header className="sb-tete">
            <span className="sb-tete-marque">
              <EnCheckSearchTrigger size={22} plaque />
            </span>
            <span className="sb-tete-copy">
              <strong>En-Check</strong>
              <em>On gère !</em>
            </span>
            <button
              type="button"
              className="sb-plier"
              onClick={basculer}
              aria-label="Réduire la barre de navigation en icônes"
              title="Barre en icônes"
            >
              <ChevronLeft size={15} aria-hidden="true" />
            </button>
          </header>

          <label className="sb-recherche">
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              value={filtre}
              onChange={(e) => setFiltre(e.target.value)}
              placeholder="Filtrer la navigation"
              aria-label="Filtrer la navigation"
            />
          </label>

          <nav
            className="sb-groupes"
            aria-label="Navigation principale"
            style={{ '--sb-pile': Math.max(1, (rubriques || []).length - 1) }}
          >
            {rubriques.map((section, rang) => {
              const items = (section.items || []).filter(
                (item) => item && item.show !== false && item.path && correspond(item.label),
              )
              if (!items.length) return null
              const replieGroupe = Boolean(groupesReplies[section.id])
              const etendu = !replieGroupe
              return (
                <section
                  key={section.id}
                  className={`sb-feuillet${etendu ? ' est-etendu' : ''}`}
                  data-rubrique={section.id}
                  style={{ '--etage': rang }}
                >
                  <button
                    type="button"
                    className="sb-feuillet-titre"
                    aria-expanded={etendu}
                    onClick={() => setGroupesReplies((e) => ({ ...e, [section.id]: !e[section.id] }))}
                  >
                    <span>{section.label}</span>
                    <ChevronDown size={13} aria-hidden="true" />
                  </button>
                  {etendu && (
                    <ul className="sb-feuillet-liste">
                      {items.map((item) => {
                        const Icone = item.icon
                        const actif = item.path === pathname
                        return (
                          <li key={item.path} className="sb-onglet">
                            <Link
                              to={item.path}
                              className={`sb-lien${actif ? ' is-actif' : ''}`}
                              aria-current={actif ? 'page' : undefined}
                              /*  Un onglet renommé garde son nom d'origine
                                  en infobulle : le client qui cherche
                                  « Employés » retrouve « Collaborateurs ». */
                              title={item.libelleOrigine ? `${item.label} (${item.libelleOrigine})` : undefined}
                            >
                              {Icone ? <Icone size={15} aria-hidden="true" /> : null}
                              <span>{item.label}</span>
                            </Link>
                            {/*  LE CRAYON — il n'existe qu'au survol (et au
                                clavier, via `:focus-visible`). Il vit HORS du
                                `<Link>` : un bouton dans un lien est invalide,
                                et un clic dedans déclencherait la navigation.
                                ⚠️ `label` est le mot AFFICHÉ, `libelleOrigine`
                                le mot du produit : c'est ce dernier qu'on
                                rétablit, et c'est lui que nomme l'infobulle. */}
                            {peutRenommer && (
                              <RenommerOnglet
                                entrepriseId={entrepriseActiveDuContexte?.id}
                                cle={item.path}
                                label={item.label}
                                origine={item.libelleOrigine || item.label}
                                renomme={Boolean(libelles[item.path])}
                                surEnregistre={relireLibelles}
                              />
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>
              )
            })}
          </nav>

          {/*  LE PIED DU PANNEAU — les actions de compte, sur téléphone.
               Elles quittent la rangée (trop étroite pour elles) sans
               disparaître : ce sont les mêmes, avec leur libellé. */}
          {piedDansLePanneau && (
            <div className="sb-panneau-pied">
              <button
                type="button"
                className="sb-panneau-action"
                onClick={surTheme}
                aria-pressed={darkMode}
              >
                {darkMode ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
                <span>{darkMode ? 'Mode clair' : 'Mode sombre'}</span>
              </button>
              <a className="sb-panneau-action" href="/employee/login" target="_blank" rel="noreferrer">
                <Users size={15} aria-hidden="true" />
                <span>Espace employé</span>
              </a>
              <Link className="sb-panneau-action" to="/admins">
                <span className="sb-panneau-initiale">
                  {(initialeAdmin || nomAdmin || 'A').trim().charAt(0).toUpperCase()}
                </span>
                <span>{nomAdmin || 'Administrateur'}</span>
              </Link>
              <button
                type="button"
                className="sb-panneau-action sb-panneau-action--sortie"
                onClick={surDeconnexion}
              >
                <LogOut size={15} aria-hidden="true" />
                <span>Déconnexion</span>
              </button>
            </div>
          )}
        </div>
      </RegistreRepli>
    </div>
  )
}
