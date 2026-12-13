// src/pages/Documentation.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 📚 LA PAGE DE DOCUMENTATION — LÀ OÙ ATTERRIT « EN SAVOIR PLUS »
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ CE QUE CETTE PAGE N'EST PAS.
//
//   Ce n'est pas une aide générique écrite à part. Chaque section de cette
//   page est la MÊME explication que l'écran affiche, lue en entier depuis
//   `src/data/aide/index.js`. Si l'écran et la page se contredisaient un jour,
//   ce serait un seul et même fichier qui mentirait deux fois — pas deux
//   équipes qui divergent.
//
// ⚠️ POURQUOI UNE PAGE, ET PAS UN PANNEAU QUI GLISSE.
//
//   1. Un utilisateur qui cherche une réponse la cherche UNE fois. Il veut
//      pouvoir revenir à la page, l'envoyer à son comptable, l'imprimer.
//   2. Le repli sur place (`EnSavoirPlus`) est fait pour ce qui se lit en
//      trente secondes ; une note de méthode ne se lit pas en trente secondes.
//   3. La documentation est le seul endroit où l'on peut écrire la PORTÉE
//      complète d'un contrôle sans encombrer un écran de travail.
//
// ⚠️ ET TOUT CE QUI EST ÉCRIT ICI EST VRAI AUJOURD'HUI.
//
//   Une documentation qui décrit une fonctionnalité prévue est un mensonge
//   daté. Chaque phrase de cette page décrit un comportement qui existe et
//   qui est testé. Ce qui reste ouvert est écrit dans `docs/`, pas ici.
//
// ⚠️ L'ADRESSE EST PARTAGEABLE : `/documentation?article=contrat.verification`
//    ouvre directement la bonne section. C'est ce que `lienAide()` fabrique,
//    et c'est ce qu'un « En savoir plus » d'écran pose.
//
// ⚠️ LA PAGE NE PORTAIT PAS LA BARRE, ET C'ÉTAIT UN DÉFAUT, PAS UN CHOIX.
//
//    Dans ce dépôt, une page se rend ELLE-MÊME sous `<CoqueAdmin>` ; il n'y a
//    pas de route enveloppante. `Documentation` ne le faisait pas : elle
//    s'affichait donc pleine largeur, sans rail, sans sélecteur d'entreprise,
//    sans bouton de thème — une page orpheline au milieu du produit. Le
//    fondateur l'a vue avant moi (« tu n'as pas codé la sidebar »), et il
//    avait raison : ce n'était pas un oubli de maquette, c'était un oubli de
//    code.
//
//    ⚠️ RIEN N'EST RECOPIÉ ICI. La barre est `SidebarUnique`, la coque est
//    `CoqueAdmin`, les rubriques viennent de `sectionsNavAdmin` — les mêmes
//    objets que les pages voisines. Une seconde barre écrite à la main serait
//    une deuxième navigation à maintenir, et la première à diverger.
// ═══════════════════════════════════════════════════════════════════════════

import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, BookOpen, ChevronRight, FileText, Info, Map, Search } from 'lucide-react'
import CoqueAdmin from '../components/coque/CoqueAdmin'
import SidebarUnique from '../components/SidebarUnique'
import { sectionsNavAdmin } from '../components/coque/sectionsNavAdmin'
import { useTheme } from '../contexts/ThemeContext'
import { useEntrepriseActiveOptionnel } from '../contexts/EntrepriseActiveContext'
import { supabase } from '../lib/supabase'
import {
  AIDE,
  constatAide,
  domainesAide,
  entreesAide,
} from '../data/aide'
import { ECRANS, LIBELLE_ROLE } from '../data/aide/ecrans'
import './Documentation.css'

/** Le nom lisible d'un domaine. Un domaine sans nom tombe sur sa clé : on
 *  préfère un mot brut à une section qui disparaît. */
const NOM_DOMAINE = {
  contrat: 'Contrat de travail',
  'heures-complementaires': 'Heures complémentaires',
  //  ⚠️ Ajouté APRÈS coup : le domaine existait dans le référentiel mais pas
  //     ici, donc l'intertitre affichait la clé brute « heures-supplementaires »,
  //     tirets compris. Un domaine sans nom doit être une erreur de test, pas
  //     un mot technique montré à un employeur.
  'heures-supplementaires': 'Heures supplémentaires',
  notifications: 'Notifications',
  paie: 'Règles de paie',
  pages: 'Rôle de chaque écran',
}

const nomDomaine = (d) => NOM_DOMAINE[d] || d

export default function Documentation() {
  return (
    <CoqueDocumentation>
      <DocumentationContenu />
    </CoqueDocumentation>
  )
}

/*  ───────────────────────────────────────────────────────────────────────────
    LA COQUE — elle emprunte tout, elle n'écrit rien.

    ⚠️ `moduleActif: () => true` : le rail montre toutes les rubriques. C'est
    déjà la règle de la page Absences, et elle a une raison : la page voisine
    est gardée par SA propre porte (`AdminRoute`), pas par un grisage ici. Un
    rail qui déciderait du droit d'entrée serait une deuxième autorisation à
    tenir à jour — la première à mentir.
    ─────────────────────────────────────────────────────────────────────────── */
function CoqueDocumentation({ children }) {
  const { darkMode, toggleTheme } = useTheme()
  const { entrepriseId } = useEntrepriseActiveOptionnel()
  const [entreprises, setEntreprises] = useState([])
  const [admin, setAdmin] = useState(null)
  const navigate = useNavigate()

  /*  Le profil est lu dans le stockage local, comme le font les pages
      voisines : c'est déjà la copie que `AdminRoute` vient de vérifier contre
      la session Supabase. On ne refait pas la vérification ici. */
  useEffect(() => {
    try {
      const brut = localStorage.getItem('admin')
      if (brut) setAdmin(JSON.parse(brut))
    } catch { /* un profil illisible ne doit pas vider la page */ }
  }, [])

  /*  ⚠️ UNE SEULE ENTREPRISE POUR UN ADMIN, TOUTES POUR UN SUPER.
      Le filtre par identifiant n'est pas une optimisation : un `admin` n'a
      pas le droit de lire la table des entreprises, et demander `*` en force
      rendrait une erreur que le rail traduirait en « aucune entreprise ». */
  useEffect(() => {
    let annule = false
    const charger = async () => {
      try {
        const superAdmin = admin?.role === 'super_admin'
        const propre = entrepriseId || admin?.selectedEnterprise?.id || admin?.enterprise_id
        if (!superAdmin && !propre) return
        let requete = supabase.from('enterprises').select('*')
        requete = superAdmin
          ? requete.eq('is_active', true).order('name')
          : requete.eq('id', propre)
        const { data } = await requete
        if (!annule) setEntreprises(data || [])
      } catch { /* le rail reste utilisable sans la pastille d'entreprise */ }
    }
    charger()
    return () => { annule = true }
  }, [admin, entrepriseId])

  const nomAdmin = [admin?.first_name, admin?.last_name].filter(Boolean).join(' ').trim()
    || admin?.name || admin?.email || 'Administrateur'

  const sections = sectionsNavAdmin({ admin, moduleActif: () => true })

  const surDeconnexion = () => {
    localStorage.removeItem('admin')
    localStorage.removeItem('last_enterprise_id')
    navigate('/login')
  }

  return (
    <CoqueAdmin
      sidebar={
        <SidebarUnique
          admin={admin}
          sections={sections}
          nomAdmin={nomAdmin}
          initialeAdmin={(admin?.first_name || nomAdmin || 'A').charAt(0).toUpperCase()}
          darkMode={darkMode}
          surTheme={toggleTheme}
          surDeconnexion={surDeconnexion}
          entreprises={entreprises}
        />
      }
    >
      {children}
    </CoqueAdmin>
  )
}

/*  Le contenu — ce qui existait, habillé par la feuille. */
function DocumentationContenu() {
  const [params, setParams] = useSearchParams()
  const cible = params.get('article')
  const [filtre, setFiltre] = useState('')

  const entrees = useMemo(() => entreesAide(), [])
  const domaines = useMemo(() => domainesAide(), [])

  /*  ⚠️ LA SECTION DEMANDÉE EST DÉPLIÉE ET AMENÉE À L'ÉCRAN.
      Sans ce défilement, un lien « En savoir plus » ouvrirait la page en haut
      et la réponse serait trois écrans plus bas : l'utilisateur croirait que
      le lien ne mène à rien. */
  useEffect(() => {
    if (!cible) return undefined
    const t = setTimeout(() => {
      const el = document.getElementById(`aide-${cible}`)
      if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }, 60)
    return () => clearTimeout(t)
  }, [cible])

  const filtrees = useMemo(() => {
    const q = filtre.trim().toLowerCase()
    if (!q) return entrees
    return entrees.filter((e) =>
      e.titre.toLowerCase().includes(q)
      || (e.resume || '').toLowerCase().includes(q)
      || (e.detail || []).some((p) => p.toLowerCase().includes(q)))
  }, [entrees, filtre])

  return (
    <div className="doc-page">
      {/*  ═══ LA PLAQUE DE TITRE ═══
          Un objet posé, pas un bandeau qui traverse la page : c'est ce qui
          distingue une page de référence d'un écran de travail. Elle porte le
          double feutre, et le rabat de son coin bas-droit.

          ⚠️ LE TITRE PORTE SON DOUBLE TRAIT DE FEUTRE (4 px d'argile + 2 px
          d'encre décalés) et la barre suit le mot. Un trait qui traverserait
          la plaque entière sous deux mots serait un soulignement de tableur. */}
      <header className="doc-plaque">
        <div className="doc-plaque-haut">
          <div>
            <p className="doc-surtitre">Aide · le registre du produit</p>
            <h1 className="doc-titre">
              <BookOpen size={22} aria-hidden="true" /> Documentation
            </h1>
            <p className="doc-sous-titre">
              Chaque écran dit l’essentiel en une phrase. Vous trouverez ici la
              phrase en entier : ce que le produit vérifie, ce qu’il ne vérifie
              pas, et sur quel texte il s’appuie.
            </p>
          </div>
          <Link to="/heures-supplementaires" className="doc-retour">
            <ArrowLeft size={14} aria-hidden="true" /> Retour à la page
          </Link>
        </div>
      </header>

      {/*  ═══ LES TROIS TUILES ═══
          ⚠️ TROIS, ET CE SONT DES COMPTES VÉRIFIABLES : le nombre de sujets et
          le nombre d'écrans viennent du référentiel lui-même. Pas de tuile
          décorative « 100 % » : un chiffre qu'on affiche est un chiffre qu'on
          peut vérifier. */}
      <ul className="doc-tuiles">
        <li className="doc-tuile">
          <span className="doc-tuile-chiffre">{entrees.length}</span>
          <span className="doc-tuile-mot">sujets documentés</span>
        </li>
        <li className="doc-tuile">
          <span className="doc-tuile-chiffre">{ECRANS.length}</span>
          <span className="doc-tuile-mot">écrans situés</span>
        </li>
        <li className="doc-tuile">
          <span className="doc-tuile-chiffre">{domaines.length}</span>
          <span className="doc-tuile-mot">familles de règles</span>
        </li>
      </ul>

      {/*  ⚠️ CE QUE LA PAGE NE CONTIENT PAS, ET ELLE LE DIT.
          Un lecteur qui ne trouve pas une réponse doit savoir s'il n'a pas
          cherché au bon endroit, ou si la réponse n'existe pas encore. */}
      <p className="doc-avertissement" role="note">
        <Info size={14} aria-hidden="true" /> Cette page décrit ce que le
        produit fait <strong>aujourd’hui</strong>. Une règle qu’il n’a pas lue
        n’y est pas présentée comme connue : elle est dite « non lue », et
        l’écran concerné l’indique aussi.
      </p>

      <div className="doc-filtre">
        <label htmlFor="doc-recherche">Chercher un sujet</label>
        <Search
          size={15}
          aria-hidden="true"
          className="doc-filtre-loupe"
        />
        <input
          id="doc-recherche"
          type="search"
          value={filtre}
          onChange={(e) => setFiltre(e.target.value)}
          placeholder="contrat, heures complémentaires, notification…"
        />
      </div>

      {/*  🗺️ LE PARTAGE DES RESPONSABILITÉS.
          ⚠️ Il est en HAUT, avant les sujets, et il n'est pas replié.
          C'est la question qu'on se pose AVANT de chercher une explication :
          « est-ce que c'est bien cet écran ? ». Y répondre en bas serait
          répondre après coup. */}
      {!filtre && (
        <section className="doc-ecrans" aria-labelledby="doc-ecrans-titre">
          <h2 id="doc-ecrans-titre" className="doc-domaine-titre">
            <Map size={15} aria-hidden="true" /> À quoi sert chaque écran
          </h2>
          <p className="doc-ecrans-intro">
            Chaque écran traite une chose et laisse les autres aux écrans
            voisins. Ce qui suit n’est pas une liste de fonctions : c’est le
            partage, et surtout ce que chaque écran <strong>ne fait pas</strong>.
          </p>
          <ul className="doc-ecrans-liste">
            {ECRANS.map((e) => (
              <li key={e.route} className="doc-ecran">
                <div className="doc-ecran-tete">
                  <strong>{e.nom}</strong>
                  <span className={`doc-role doc-role-${e.role}`}>
                    {LIBELLE_ROLE[e.role]}
                  </span>
                </div>
                <p className="doc-ecran-traite">{e.traite}</p>
                <ul className="doc-ecran-laisse">
                  {e.laisse.map((l, i) => (
                    //  ⚠️ Index stable : cette liste est figée, ni triée ni filtrée.
                    <li key={i}>{l}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="doc-liste">
      {filtrees.length === 0 ? (
        <p className="doc-vide" role="status">
          Aucun sujet ne correspond à « {filtre} ».{' '}
          <button type="button" className="doc-lien" onClick={() => setFiltre('')}>
            Tout afficher
          </button>
        </p>
      ) : (
        domaines.map((domaine) => {
          const duDomaine = filtrees.filter((e) => e.domaine === domaine)
          if (!duDomaine.length) return null
          return (
            <section key={domaine} className="doc-domaine" aria-labelledby={`dom-${domaine}`}>
              <h2 id={`dom-${domaine}`} className="doc-domaine-titre">
                <FileText size={15} aria-hidden="true" /> {nomDomaine(domaine)}
              </h2>
              {duDomaine.map((entree) => (
                <ArticleAide
                  key={entree.id}
                  entree={entree}
                  ouverte={cible === entree.id}
                  onOuvrir={() => {
                    const p = new URLSearchParams(params)
                    if (cible === entree.id) p.delete('article')
                    else p.set('article', entree.id)
                    setParams(p, { replace: true })
                  }}
                />
              ))}
            </section>
          )
        })
      )}
      </div>

      {/*  ⚠️ LA PORTÉE DE LA PAGE ELLE-MÊME.
          Elle aussi a besoin de dire ce qu'elle ne fait pas : sinon on lui
          demandera un conseil juridique, et elle n'en donne pas. */}
      <p className="doc-pied">
        Cette documentation explique le comportement du produit. Elle ne
        remplace ni un texte de loi, ni l’avis d’un conseil : quand une règle
        n’a pas été lue, le produit le dit, et cette page ne la comble pas.
      </p>
    </div>
  )
}

/**
 * Un article : le titre, le résumé toujours visible, puis le détail déplié.
 *
 * ⚠️ LE RÉSUMÉ DE CHAQUE CONSTAT RESTE VISIBLE, MÊME REPLIÉ.
 *    C'est la différence entre une page qui cache sa réponse derrière un
 *    accordéon et une page qui montre d'abord ce qu'on est venu chercher.
 */
function ArticleAide({ entree, ouverte, onOuvrir }) {
  return (
    <article id={`aide-${entree.id}`} className={`doc-article${ouverte ? ' doc-article-ouverte' : ''}`}>
      <h3 className="doc-article-titre">
        <button
          type="button"
          className="doc-article-bouton"
          aria-expanded={ouverte}
          onClick={onOuvrir}
        >
          <ChevronRight
            size={14}
            aria-hidden="true"
            className={`doc-chevron${ouverte ? ' doc-chevron-ouvert' : ''}`}
          />
          {entree.titre}
        </button>
      </h3>

      {entree.resume && <p className="doc-resume">{entree.resume}</p>}

      {/*  ⚠️ LES CONSTATS SONT TOUJOURS LÀ, PAS SEULEMENT À L'OUVERTURE.
          Un utilisateur qui arrive ici par un lien direct doit comprendre la
          situation qu'il vient de voir à l'écran sans avoir à déplier. */}
      <dl className="doc-constats">
        {entree.constats.map((c) => (
          <div key={c.quand} className="doc-constat">
            <dt>{c.resume}</dt>
            {c.portee && <dd>{c.portee}</dd>}
          </div>
        ))}
      </dl>

      {ouverte && (
        <>
          {entree.detail?.length > 0 && (
            <div className="doc-detail">
              <h4>Pourquoi, et jusqu’où</h4>
              {entree.detail.map((p, i) => (
                //  ⚠️ L'index est stable ici : ces paragraphes viennent d'un
                //     tableau figé, ils ne sont ni filtrés ni réordonnés.
                <p key={i}>{p}</p>
              ))}
            </div>
          )}

          {entree.sources?.length > 0 && (
            <div className="doc-sources">
              <h4>Sur quel texte</h4>
              <ul>
                {entree.sources.map((s, i) => (
                  <li key={i}>
                    {s.texte}
                    {s.source ? <span className="doc-source-ref"> — {s.source}</span> : null}
                  </li>
                ))}
              </ul>
              <p className="doc-sources-note">
                Une source citée sans référence n’est pas une preuve : quand on
                ne sait pas d’où vient une règle, le produit ne l’invoque pas.
              </p>
            </div>
          )}

          <p className="doc-verifie">
            <span className="doc-verifie-titre">Ce que le produit fait, vérifié par :</span>{' '}
            les écrans qui affichent ce constat. Une phrase de cette page qui ne
            correspondrait plus à un écran serait un défaut, pas une nuance.
          </p>
        </>
      )}
    </article>
  )
}

//  Exporté pour les tests : ils vérifient chaque entrée, pas seulement la page.
export { constatAide, AIDE }
