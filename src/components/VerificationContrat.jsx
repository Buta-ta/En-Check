// src/components/VerificationContrat.jsx
// ═══════════════════════════════════════════════════════════════════════════
// ⚖️ ROUGE 4 — VÉRIFIER LE CONTRAT SAISI, PAS GÉNÉRER UN DOCUMENT
// ═══════════════════════════════════════════════════════════════════════════
//
// CE QUE CE COMPOSANT NE FAIT PAS, ET NE FERA PAS
// ───────────────────────────────────────────────────────────────────────────
// Il ne produit aucun contrat type, aucun modèle à imprimer. Un document
// généré par le produit aurait l'air d'un contrat — et un contrat qui n'est
// pas le vôtre est pire qu'aucun contrat : il engage, il se signe, et il
// contient des clauses que personne n'a choisies.
//
// Ce qu'il fait : il CONFRONTE ce qui est saisi (type, terme, essai, durée)
// à la règle de la fiche pays, et il DIT ce qui manque ou ce qui dépasse, en
// citant l'article. En-Check vérifie.
//
// ⚠️ LE SILENCE N'EST JAMAIS UNE CONFORMITÉ ICI.
//    · Un pays sans règle lue → « aucune règle connue », pas « conforme ».
//    · Un champ non enregistré (l'existence d'un écrit) → « non vérifié »,
//      pas « vérifié ».
//    · Un contrôle qui n'a pas pu être fait faute de donnée → dit comme tel.
// ═══════════════════════════════════════════════════════════════════════════

import { controlerContrat, TYPES_CONTRAT } from '../lib/contratTravail'
import './VerificationContrat.css'

const NIVEAUX = {
  manque: { libelle: 'À corriger', classe: 'vc-manque' },
  depassement: { libelle: 'Hors limite', classe: 'vc-depassement' },
  attention: { libelle: 'À vérifier', classe: 'vc-attention' },
  inconnu: { libelle: 'Non vérifié', classe: 'vc-inconnu' },
  a_calculer: { libelle: 'À calculer', classe: 'vc-a-calculer' },
}

export default function VerificationContrat({
  codePays = null,
  contrat = {},
  categorie = null,
}) {
  const resultat = controlerContrat({
    codePays,
    //  ⚠️ `categorie` est le vocabulaire de la CCT ; `classification` celui de
    //     la fiche. Le module `contratTravail` fait le pont — on lui passe les
    //     deux, il choisit.
    contrat: { ...contrat, categorie: categorie ?? contrat.categorie },
  })

  const type = resultat.type
  const lignes = [
    ...resultat.manques.map((m) => ({ ...m, niveau: 'manque' })),
    ...resultat.alertes.map((a) => ({ ...a, niveau: a.niveau || 'attention' })),
  ]

  //  ⚠️ Le cas « rien à dire » garde sa phrase : l'absence de remarque n'est
  //     pas une attestation de conformité, et l'écran doit le rappeler.
  const aDesRemarques = lignes.length > 0

  return (
    <section
      className="fiche-v2-field vc-bloc"
      aria-labelledby="vc-titre"
    >
      <h4 id="vc-titre" className="vc-titre">
        Vérification du contrat
      </h4>

      <p className="vc-soustitre">
        Le produit ne rédige pas de contrat : il confronte ce que vous avez
        saisi aux textes, et cite l’article quand il parle.
      </p>

      {type?.libelle && (
        <p className="vc-type">
          <strong>{type.libelle}</strong>
          {type.source ? ` — ${type.source}` : ''}
        </p>
      )}

      {aDesRemarques ? (
        <ul className="vc-liste">
          {lignes.map((ligne, i) => {
            const niveau = NIVEAUX[ligne.niveau] || NIVEAUX.attention
            return (
              <li key={`${ligne.niveau}-${i}`} className={niveau.classe}>
                <span className="vc-pastille">{niveau.libelle}</span>
                <span className="vc-texte">{ligne.texte}</span>
                {/*  ⚠️ LE NOM DU CHAMP, PAS SEULEMENT SON EXPLICATION.
                    Le texte dit « un CDD suppose un terme » ; sans le nom du
                    champ (`contract_end_date`), l'employeur doit deviner
                    lequel, dans une fiche qui en compte vingt. */}
                {ligne.champ && (
                  <span className="vc-champ">champ : {ligne.champ}</span>
                )}
                {ligne.article && (
                  <span className="vc-article">{ligne.article}</span>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        /*
         * 🔴 LA PHRASE LA PLUS IMPORTANTE DE CE COMPOSANT.
         *
         * Un écran qui, faute de remarque, afficherait « contrat conforme »
         * mentirait sur deux choses : il n'a pas lu le document (il n'existe
         * pas dans le produit), et il ne connaît pas les clauses. Écrire
         * « aucun point relevé » est vrai ; écrire « conforme » ne l'est pas.
         */
        <p className="vc-rien">
          Aucun point relevé sur les champs saisis. Ce n’est pas une
          attestation de conformité du contrat : le produit ne lit pas le
          document signé, il ne vérifie que les données de cette fiche.
        </p>
      )}

      {resultat.sourceLue === false && (
        <p className="vc-inconnu">
          Aucune règle de contrat n’est connue pour ce pays : le produit ne
          contrôle rien. C’est une ignorance, pas une autorisation.
        </p>
      )}
    </section>
  )
}

//  Exporté pour les tests et pour l'écran qui voudrait lister les types lus.
export { TYPES_CONTRAT }
