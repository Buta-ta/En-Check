// src/components/EnSavoirPlusDoc.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🔎 « EN SAVOIR PLUS » — LE REPLI D'ÉCRAN, ET SON LIEN VERS LA DOCUMENTATION
// ═══════════════════════════════════════════════════════════════════════════
//
// ⚠️ DEUX NIVEAUX, ET LA DIFFÉRENCE EST UN CHOIX, PAS UNE HABITUDE.
//
//   NIVEAU 1 — la phrase courte. Elle reste à l'écran, toujours visible : elle
//              dit ce qui se passe et, quand il y en a un, le geste à faire.
//              C'est elle qu'on lit en trois secondes.
//
//   NIVEAU 2 — la portée. Elle est REPLIÉE dans l'écran : ce que le produit
//              ne fait PAS. Elle n'est jamais supprimée — une phrase de portée
//              qu'on jette faute de place est exactement le défaut que ce
//              dépôt a mis plusieurs rounds à corriger — mais elle n'a pas à
//              occuper l'écran de travail tant qu'on n'en a pas besoin.
//
//   NIVEAU 3 — la note complète. Elle n'est PAS dans l'écran : elle vit sur la
//              page de documentation, à une adresse stable et partageable.
//
// ⚠️ LES DEUX LECTURES VIENNENT DU MÊME OBJET (`src/data/aide`).
//    Si la phrase de l'écran et la note de la page se contredisaient, ce serait
//    le même fichier qui mentirait deux fois — pas deux rédacteurs qui
//    divergent. C'est la raison d'être de ce découpage.
// ═══════════════════════════════════════════════════════════════════════════

import { ChevronDown, ExternalLink } from 'lucide-react'
import { constatAide, lienAide } from '../data/aide'
import './EnSavoirPlusDoc.css'

/**
 * @param {object} props
 * @param {object} props.entree      une entrée de `AIDE`
 * @param {string} [props.quand]     la situation à décrire (`aucun_point`, …)
 * @param {string} [props.resume]    force le résumé (cas d'un texte calculé)
 * @param {string} [props.portee]    force la portée
 * @param {string} [props.titre]     libellé du repli (défaut : « Ce que cela ne dit pas »)
 * @param {boolean} [props.documentation]  afficher le lien vers la page (défaut : oui)
 * @param {string} [props.className] l'habillage de l'écran hôte (il garde sa mise en page)
 */
/*  ⚠️ UN `<a href>` ORDINAIRE, PAS UN `<Link>` — ET C'EST UN CHOIX.
    Trois raisons, dans l'ordre de solidité :
      1. ce composant vit dans des écrans montés HORS routeur (tests de
         composant, fenêtre isolée) : un `<Link>` y lève `Cannot destructure
         property 'basename'` et fait tomber tout l'écran pour un lien ;
      2. le garde `useInRouterContext` ne suffit pas non plus : plusieurs tests
         simulent `react-router-dom` partiellement, et Vitest LÈVE au seul
         accès d'un export absent du mock ;
      3. la documentation est une page de RÉFÉRENCE : on y arrive par un lien
         qu'on peut copier, envoyer, ouvrir dans un document. Un rechargement
         complet y est sans conséquence — la page ne dépend d'aucun état de
         session en cours de saisie.
    Le lien est interne, ne télécharge rien, et n'ouvre aucun nouvel onglet. */

export default function EnSavoirPlusDoc({
  entree = null,
  quand = null,
  resume = null,
  portee = null,
  titre = 'Ce que cela ne dit pas',
  documentation = true,
  className = '',
  children = null,
}) {
  const constat = constatAide(entree, quand)
  const phrase = resume ?? constat?.resume ?? entree?.resume ?? null
  const limite = portee ?? constat?.portee ?? null

  /*  ⚠️ SANS PHRASE, ON N'AFFICHE RIEN — ET ON NE DEVINE PAS.
      Inventer un résumé de secours serait pire que le silence : ce serait une
      explication que personne n'a relue. Le silence rend le défaut visible à
      l'écran (et le test qui vérifie qu'une entrée existe le rattrape avant
      la production). */
  if (!phrase && !limite && !children) return null

  return (
    <div className={`espd-bloc ${className}`.trim()}>
      {phrase && <p className="espd-resume">{phrase}</p>}

      {(limite || children) && (
        <details className="espd-repli">
          <summary className="espd-resume-bouton">
            <ChevronDown size={12} aria-hidden="true" className="espd-chevron" />
            <span>{titre}</span>
          </summary>
          <div className="espd-texte">
            {limite && <p>{limite}</p>}
            {children}
          </div>
        </details>
      )}

      {documentation && entree?.id && (
        /*  ⚠️ LE LIEN PORTE L'ADRESSE EXACTE DE LA SECTION, pas la page en
            général : un lecteur qui clique doit tomber sur SA question, pas
            sur un sommaire à parcourir. */
        <a href={lienAide(entree.id)} className="espd-lien">
          Lire la note complète
          <ExternalLink size={11} aria-hidden="true" />
        </a>
      )}
    </div>
  )
}
