// ═══════════════════════════════════════════════════════════════════════════
//  ⚖️ LE PANNEAU DE DROIT — ce que la règle change pour VOUS, puis les textes
//
//  ⚠️ AUCUN TEXTE DE LOI N'EST ÉCRIT ICI.
//     Les deux cartes du bas lisent les sources déclarées par la fiche du pays
//     (`src/data/pays/<code>.js`) et affichent leur NIVEAU DE PREUVE tel que
//     la fiche le déclare. Recopier une citation dans un composant, c'est la
//     faire survivre à la correction de la fiche — et citer un texte lu à côté
//     d'un texte qu'on n'a jamais ouvert rend la règle « prouvée » par
//     contagion. Le niveau affiché est celui de LA SOURCE, jamais une moyenne.
//
//  Ordre d'affichage, décidé après la revue de la page du 09/12 :
//    1. ce que ça change pour vous (l'explication, en clair) ;
//    2. le verdict (une icône ET un mot — jamais la couleur seule, C7) ;
//    3. les textes du pays, avec leur preuve ;
//    4. ce que les textes ne disent pas.
//  L'ordre inverse — l'article d'abord — est exactement ce qui rendait la page
//  illisible.
// ═══════════════════════════════════════════════════════════════════════════

import { useMemo } from 'react'
import { ExternalLink } from 'lucide-react'
import FenetreModale from './FenetreModale'
import { Balance } from './MarqueurDroit'
import { Horloge } from './MarqueurCalcul'
import { PREUVE, NATURE } from '../lib/socleJuridique'
import { fichePays, sourcesDeLObligation } from '../data/pays'
import './PanneauDroit.css'

const APPARENCE_PREUVE = {
  [PREUVE.LU]: { mot: 'Texte lu', ton: 'ok', dit: 'Le texte a été ouvert et lu en entier.' },
  [PREUVE.LU_PARTIELLEMENT]: {
    mot: 'Lu partiellement',
    ton: 'partiel',
    dit: 'Certains articles seulement ont été ouverts.',
  },
  [PREUVE.RESUME_SEULEMENT]: {
    mot: 'Résumé seulement',
    ton: 'faible',
    dit: 'Connu par un résumé officiel, pas par le texte.',
  },
  [PREUVE.NON_LU]: {
    mot: 'Texte non lu',
    ton: 'faible',
    dit: 'Son existence est certaine, son contenu n’a jamais été vu.',
  },
}

/**  Le titre court d'une source. La fiche porte sa référence COMPLÈTE (« Loi
    n° 98-004 du 27 janvier 1998 portant Code du travail en République du
    Bénin ») : en titre de carte, ça prend trois lignes. On nomme donc le TYPE
    de texte, qui est ce qu'un dirigeant cherche, et la référence complète
    reste en pied de carte. */
const TITRE_PAR_NATURE = {
  [NATURE.LOI]: 'Code du travail',
  [NATURE.DECRET]: 'Décret',
  [NATURE.ARRETE]: 'Arrêté',
  [NATURE.CONVENTION]: 'Convention collective',
}

/** Le nom du pays lisible : « Bénin », pas « BJ ». */
export function nomDuPays(code) {
  return fichePays(code)?.nom || code || 'pays inconnu'
}

/**
 * Les sources qui portent un domaine, avec leur apparence de preuve.
 * La carte n'est rendue que si la fiche déclare au moins une source résolue.
 */
export function sourcesDuDomaine(code, domaine) {
  const fiche = fichePays(code)
  const obligation = (fiche?.obligations || []).find(o => o.domaine === domaine)
  if (!obligation) return { sources: [], introuvables: [] }
  const { resolues, introuvables } = sourcesDeLObligation(code, obligation)
  return {
    sources: resolues.map(s => ({
      ...s,
      titreCourt: TITRE_PAR_NATURE[s.nature]
        || (s.reference || '').split(/[,.(]/)[0].trim()
        || 'Texte applicable',
      apparence: APPARENCE_PREUVE[s.preuve] || APPARENCE_PREUVE[PREUVE.NON_LU],
    })),
    introuvables,
  }
}

export default function PanneauDroit({
  titre,
  domaine = 'heures_supplementaires',
  pays,
  article,
  sourcesRegle = [],
  verdict,
  ton = 'alerte',
  explication,
  consequence,
  neDitPas,
  /*  ⚠️ `sansSources` : le panneau du CALCUL n'a pas de texte de loi à citer.
      Afficher les sources du domaine dans une explication de calcul ferait
      croire que le calcul est prévu par la loi — il ne l'est pas : la loi fixe
      des majorations, pas la mécanique de décompte du produit. */
  sansSources = false,
  icone = 'droit',
  articleSurSources = true,
  children,
  surFermer,
}) {
  const { sources, introuvables } = useMemo(
    () => (pays ? sourcesDuDomaine(pays, domaine) : { sources: [], introuvables: [] }),
    [pays, domaine],
  )

  const idTitre = 'panneau-droit-titre'

  return (
    <FenetreModale
      titre={titre}
      labelledBy={idTitre}
      eyebrow={pays ? `${nomDuPays(pays)} · ${article || 'le droit applicable'}` : 'Le droit applicable'}
      surFermer={surFermer}
      pied={
        <>
          <span className="pd-pied-note">{icone === 'calcul' ? 'Le calcul dépend des données disponibles.' : 'Consulter une règle n’engage rien.'}</span>
          <button type="button" className="pd-valider" onClick={surFermer}>
            J’ai compris
          </button>
        </>
      }
    >
      <div className="pd-corps">
        {verdict && (
          <p className={`pd-verdict pd-verdict--${ton}`}>
            {icone === 'calcul' ? <Horloge taille={15} epaisseur={2} /> : <Balance taille={15} epaisseur={2} />}
            <span>{verdict}</span>
          </p>
        )}

        {explication && <p className="pd-explication">{explication}</p>}
        {consequence && <p className="pd-consequence">{consequence}</p>}

        {sourcesRegle.length > 0 && (
          <section className="pd-textes" aria-label="Provenance propre à chaque règle">
            <h3 className="pd-section-titre">Liens documentaires par règle</h3>
            {sourcesRegle.map((item) => (
              <article className="pd-carte" key={item.ruleKey}>
                <strong>{item.label || item.ruleKey}</strong>
                {item.links?.length ? item.links.map((link, index) => (
                  <p className="pd-consequence" key={`${link.sourceKey || link.sourceId || 'source'}-${index}`}>
                    {link.sourceKey || link.sourceId || 'Source non résolue'} · {link.role || 'rôle inconnu'}
                    {link.article && ` · ${link.article}`}
                    {` · preuve ${link.proofStatus || link.preuve || 'inconnue'}`}
                    {` · applicabilité ${link.applicability || item.applicabilite || 'inconnue'}`}
                    {link.sourceVersion && ` · version ${link.sourceVersion}`}
                    {link.statutAttribution && ` · attribution ${link.statutAttribution}`}
                  </p>
                )) : <p className="pd-consequence">Aucun lien explicite enregistré pour cette règle.</p>}
              </article>
            ))}
          </section>
        )}

        {children}

        {!sansSources && sources.length > 0 && (
          <section className="pd-textes">
            <h3 className="pd-section-titre">
              {/*  ⚠️ LE PAYS SE DIT UNE FOIS, PAS DEUX. La formule précédente
                  composait « les textes de » + « du Bénin » et imprimait
                  « les textes de du Bénin » sur chaque panneau (le Congo est
                  nommé « Congo (Brazzaville) », donc la préposition composée
                  reste juste pour les deux fiches du dépôt). */}
              Sources déclarées pour ce domaine (pas nécessairement ce fondement)
            </h3>
            <p className="pd-consequence">Ces sources viennent de la fiche du domaine. Elles ne sont pas attribuées automatiquement à la règle affichée; consulter ci-dessus ses liens propres, s’ils existent.</p>
            {sources.map((s) => (
              <article className="pd-carte" key={s.cle}>
                <header className="pd-carte-tete">
                  <strong className="pd-carte-titre">{s.titreCourt || s.reference}</strong>
                  <span className={`pd-preuve pd-preuve--${s.apparence.ton}`} title={s.apparence.dit}>
                    {s.apparence.mot}
                  </span>
                  {article && articleSurSources && <span className="pd-article">{article}</span>}
                </header>
                {/*  ⚠️ AUCUNE CITATION INVENTÉE. La fiche ne stocke pas le
                    texte des articles : elle en donne la référence et dit ce
                    qui en a été lu (`s.lu`). On affiche donc la référence,
                    jamais une paraphrase présentée comme une citation. */}
                {s.lu && <p className="pd-extrait">{s.lu}</p>}
                <footer className="pd-carte-pied">
                  <span className="pd-reference">{s.reference}</span>
                  {s.url && (
                    <a
                      className="pd-lien"
                      href={s.url}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      Consulter le texte <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  )}
                </footer>
              </article>
            ))}
            {/*  Une source déclarée mais introuvable n'est pas ignorée : c'est
                une citation sans preuve, et c'est exactement ce qu'il faut
                voir. */}
            {introuvables.length > 0 && (
              <p className="pd-introuvable">
                {introuvables.length} source(s) citée(s) par la fiche n’ont pas pu être
                résolues : la preuve est incomplète.
              </p>
            )}
          </section>
        )}

        {neDitPas?.length > 0 && (
          <section className="pd-non-dit">
            <h3 className="pd-section-titre">Ce que les textes ne disent pas</h3>
            {neDitPas.map((n) => (
              <p key={n.cle || n.libelle}>
                <strong>{n.libelle} :</strong> {n.motif}
              </p>
            ))}
          </section>
        )}
      </div>
    </FenetreModale>
  )
}
