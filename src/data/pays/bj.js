import { CALENDRIER_BJ } from './calendriers/bj'

/**
 * LE BÉNIN — sa fiche, ses formes, ses textes
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * ⚠️ CE FICHIER EST DE LA DONNÉE, PAS DE LA LOGIQUE.
 *
 *   Il ne calcule rien. Il DÉCLARE ce que le Bénin exige, sous quelle forme,
 *   d'après quel texte, et avec quel niveau de preuve. Le socle
 *   (`src/lib/socleJuridique.js`) sait quoi faire de ces déclarations.
 *
 *   Conséquence directe : ajouter le Congo ne demandera pas de toucher à ce
 *   fichier, ni d'en copier un autre. Ce sera un `cg.js` à côté.
 *
 * ⚠️ CE QUI EST PROPRE AU BÉNIN, ET QUI NE SE TRANSPOSE PAS
 *
 *   · La déclaration sociale s'appelle CNSS et a 5 + 13 colonnes.
 *     Au Congo les cotisations s'appellent PVID, PF, AT_MP, CAMU — et le
 *     format sera autre. C'est pour cela que le format est ICI, pas dans le
 *     code.
 *
 *   · L'accident se déclare en 48 heures, à DEUX destinataires (l'inspecteur
 *     du travail ET la Caisse). Ce n'est pas une constante universelle.
 *
 *   · Le registre d'employeur a trois fascicules. C'est un arrêté béninois.
 */

import {
  PREUVE, NATURE, ETAT_PAYS, FORME_DECLARATION, PERIODICITE,
  DECLENCHEUR, TYPES_CHAMP,
} from '../../lib/socleJuridique'

/** Le pays. Ces quatre champs suffisent à interpréter tous les montants. */
export const BJ = Object.freeze({
  pays: 'BJ',
  nom: 'Bénin',
  devise: 'XOF',
  langue: 'fr',
})

// ═══════════════════════════════════════════════════════════════════════════
// LES SOURCES — chaque texte avec ce qu'on en a RÉELLEMENT fait
// ═══════════════════════════════════════════════════════════════════════════

export const SOURCES_BJ = Object.freeze([
  {
    cle: 'code_travail',
    nature: NATURE.LOI,
    reference: 'Loi n° 98-004 du 27 janvier 1998 portant Code du travail en République du Bénin',
    preuve: PREUVE.LU,
    //  ⚠️ ROUND 172 — LE PDF DU MINISTÈRE S'ARRÊTE À L'ARTICLE 132.
    //     Il ne contient pas les articles 141-173, pourtant déclarés lus.
    //     La source qui porte réellement le texte complet est celle-ci.
    url: 'https://anssfd.bj/wp-content/uploads/2023/12/Benin-Code-du-travail.pdf',
    url_secours: 'https://preprodmtfp.gouv.bj/pprod-sitewebapi/storage/docs/2411050055-881pdf.pdf',
    editeur: 'Ministère du Travail et de la Fonction publique (Bénin)',
    /*  🚧 ROUND 187 — LA LECTURE VA JUSQU'À L'ARTICLE 222, PAS 180.

        ⚠️ CE QUI MANQUAIT, ET CE QUE ÇA COÛTAIT.
           La fiche déclarait avoir lu « articles 1 à 180 ». Les articles 221
           et 222 — la PÉRIODICITÉ DE PAIEMENT et le DÉLAI DE HUIT JOURS —
           sont au-delà. Ils n'étaient donc nulle part dans le produit, et
           une entreprise qui paie le 15 du mois suivant violait la loi sans
           qu'aucun écran ne le lui dise. C'est le même défaut que le plafond
           journalier du round 185 : une règle qui existe, que le produit
           ignore, et que personne ne signale.

        ⚠️ DEUX PDF, DEUX MOITIÉS DU TEXTE, ET C'EST DIT.
           Le PDF anssfd.bj porte 141-173 verbatim mais s'arrête avant la fin.
           Le PDF déposé à l'Assemblée nationale (legibenin) porte 1 à 222 en
           entier. Les deux ont été lus ; là où ils se recouvrent, ils sont
           d'accord — ce qui est rare et vaut d'être noté.

        ⚠️ DEUX ARTICLES DU TITRE 5 CHANGENT UNE DÉCISION DE PRODUIT.
           L'article 222 interdit de reporter au mois suivant le paiement de
           ce qui est exigible au titre du mois. La solution « on décale la
           période de paie » est donc ILLÉGALE, et elle a été écartée. Voir
           src/lib/rappelCloturePaie.js, qui porte l'interprétation retenue. */
    lu:
      'Articles 1 à 222. Les articles 141 à 173 sont cités VERBATIM dans le PDF '
      + 'anssfd.bj : durée du travail (141-152), travail de nuit (153-155), repos '
      + 'hebdomadaire et jours fériés (156-157), congés payés (158-165), femmes et '
      + 'enfants (166-173). Les articles 207 à 222 (titre 5, « Du salaire ») sont '
      + 'lus dans le PDF déposé à l’Assemblée nationale : détermination du salaire '
      + '(207-214), retenues (215-219), PAIEMENT DU SALAIRE (220-222).',
    url_texte_complet: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf',
    ne_dit_pas: [
      "L'article 167 ne relève pas du droit béninois : c'est le comité de sécurité et "
        + "d'hygiène du code de la RDC. Le registre d'employeur est à l'article 285.",
      "L'affichage des horaires n'est pas à l'article 142 mais à l'article 141.",
      'Aucune durée maximale journalière pour les jeunes : elle renvoie à des décrets.',
      "L'article 157 renvoie les JOURS FÉRIÉS à « une loi spécifique » : le code du "
        + 'travail ne les fixe pas, et ce produit ne les déduit pas de lui.',
      //  ⚠️ Deux erreurs de sources secondaires, corrigées par le texte.
      "Les majorations d'ancienneté des congés sont de 2 / 4 / 6 jours après 20, 25 "
        + 'et 30 ans (art. 158, al. 3). Plusieurs sites annoncent « 15 / 20 / 25 ans » : '
        + "c'est faux, et un calcul de solde bâti dessus serait faux de cinq ans.",
      "Le supplément « mères de famille » n'est PAS réservé aux moins de 21 ans dans "
        + "sa seconde branche : au-delà de 21 ans il s'applique « à compter du "
        + 'quatrième enfant à charge » (art. 158, al. 4).',
      //  ⚠️ ROUND 172 — CONTRADICTION NON ARBITRÉE SUR LE DÉCOMPTE DES HS.
      //     La règle `decompte: 'hebdomadaire'` de la fiche 147 repose sur
      //     l'article 147 TEL QUE RECOPIÉ par nos sources secondaires
      //     (AfricaPaieRH, CCT art. 66, blogs paie). Une de ces recopies
      //     contient une phrase qui CHANGERAIT la règle :
      //         « Les heures supplémentaires sont décomptées à la semaine
      //           OU LE JOUR. »
      //     Si cette phrase est dans le texte, le décompte au jour n'est pas
      //     un écart à la loi : c'est une des deux bases légales possibles.
      //     Nous ne l'avons PAS lue dans un texte officiel : le PDF du
      //     ministère s'arrête à l'art. 132, et NATLEX a migré son webtext.
      //     Tant que ce n'est pas tranché, `decompteConforme()` compare à
      //     'hebdomadaire' — donc la fiche NE DOIT PAS être présentée comme
      //     un fait établi, mais comme la lecture majoritaire, à confirmer.
      //  ⚠️ ROUND 172 — TRANCHÉ PAR LA LECTURE, PAS PAR LE DOUTE.
      //     Plusieurs sites attribuent à l'article 147 la phrase « Les heures
      //     supplémentaires sont décomptées à la semaine OU LE JOUR ». ELLE
      //     N'Y EST PAS. L'article 147 se lit, dans le PDF ci-dessus :
      //
      //        « a) Heures supplémentaires de jour : 12 % du taux horaire de
      //          la 41e à la 48e heure ; 35 % du taux horaire au-delà de la
      //          48e heure ; 50 % du taux horaire les dimanches et jours
      //          fériés. b) Heures supplémentaires de nuit : 50 % du taux
      //          horaire en semaine ; 100 % les dimanches et jours fériés. »
      //
      //     La phrase « à la semaine ou le jour » est un copier-coller : elle
      //     apparaît MOT POUR MOT sur les pages d'autres pays du même site
      //     (Guinée notamment). C'est une recopie inter-pays, pas du droit
      //     béninois.
      //
      //     Reste que l'article 147 ne dit pas lui-même « à la semaine » : le
      //     décompte hebdomadaire se DÉDUIT de l'article 142 (durée légale
      //     PAR SEMAINE) dont la numérotation 41e-48e suit les paliers.
      'Vérifié au texte (round 172) : l’article 147 ne porte pas la phrase '
        + '« décomptées à la semaine ou le jour » que plusieurs sites lui '
        + 'attribuent. Cette phrase est une recopie inter-pays du même éditeur '
        + '(elle apparaît mot pour mot sur sa fiche Guinée).',
      'Le décompte hebdomadaire n’est pas écrit dans l’article 147 : il se '
        + 'déduit de l’article 142, qui fixe la durée légale PAR SEMAINE, que '
        + 'la numérotation « 41e à 48e heure » vient découper.',
      //  🚧 ROUND 187 — CE QUE LA LOI NE TRANCHE PAS, ET QU'IL NE FAUT PAS INVENTER.
      "Aucun article ne règle la SEMAINE À CHEVAL sur deux mois. L'article 147 "
        + "compte à la semaine, l'article 222 exige le paiement dans les huit "
        + 'jours du mois travaillé : quand une semaine traverse la fin du mois, '
        + 'les deux ne peuvent pas être satisfaits ensemble. Le produit retient '
        + 'un provisoire puis un solde, et le PRÉSENTE COMME UNE INTERPRÉTATION '
        + '(src/lib/rappelCloturePaie.js) — jamais comme un texte.',
      "L'article 222 fixe un DÉLAI (huit jours), pas une DATE. Une entreprise "
        + 'qui paie le 28 du mois travaillé est en avance ; une entreprise qui '
        + 'paie le 5 du mois suivant est dans les délais ; le 15 du mois suivant '
        + 'est hors délai. Le produit doit calculer, pas supposer.',
      "L'article 221 réserve des « usages établis » de périodicité différente, "
        + '« déterminés par arrêté du ministre chargé du travail ». Cet arrêté '
        + "n'a pas été lu : le produit applique la règle générale (un mois) et "
        + "ne prétend pas qu'aucune dérogation n'existe.",
      //  ⚠️ MANQUE TROUVÉ EN LISANT L'ARTICLE 145 EN ENTIER.
      'L’article 145, alinéa 1, PRORATISE le contingent de 240 h : « Pour les '
        + 'salariés employés à durée déterminée une partie de l’année '
        + 'seulement, ce nombre est réduit proportionnellement à leur temps de '
        + 'présence dans l’entreprise. » La fiche ne porte pas encore cette '
        + 'règle : un CDD de six mois n’a pas 240 h de contingent, il en a 120.',
    ],
  },
  {
    cle: 'registre_employeur_2004',
    nature: NATURE.ARRETE,
    reference:
      "Arrêté n° 470/MFPTRA/DC/SGM/DGT/DNT/SRT du 31 décembre 2004 fixant le modèle "
      + "et le contenu du registre d'employeur",
    preuve: PREUVE.RESUME_SEULEMENT,
    url: 'https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=78902',
    editeur: 'OIT — NATLEX (BEN-2004-R-78902)',
    lu: 'Résumé NATLEX : trois fascicules. Articles 1 à 4 reproduits par le PGMO (octobre 2025).',
    ne_dit_pas: [
      "Le contenu détaillé de chaque fascicule n'est pas confirmé : les analogues "
        + 'camerounais et sénégalais ne sont pas béninois.',
      "La conservation de cinq ans et l'obligation de faire coter et parapher le "
        + 'registre ne sont PAS confirmées pour le Bénin.',
    ],
  },
  {
    /**
     * ⚠️ LE TEXTE QUE LA FICHE IGNORAIT — trouvé au round 190.
     *
     *    Pendant deux rounds, `non_fixe_par_la_loi` disait : « la loi 2017-05 ne
     *    dit RIEN du taux de majoration des heures complémentaires ». C'est
     *    exact — de la LOI. Ce n'est pas exact du DROIT : cet arrêté organise
     *    le travail à temps partiel, et son article 5 pose un plafond.
     *
     *    ⚠️ PREUVE = RESUME_SEULEMENT, et pas autre chose. L'arrêté lui-même
     *       n'a pas été ouvert : il est reproduit article par article dans le
     *       tableau des textes applicables du PGMO du ministère du Numérique
     *       (octobre 2025), et son existence est confirmée par NATLEX
     *       (BEN-2004-R-78901). Faire monter la preuve à LU sans ouvrir le
     *       texte serait exactement la faute que ce dépôt interdit.
     */
    cle: 'arrete_temps_partiel_2004',
    nature: NATURE.ARRETE,
    reference:
      'Arrêté n° 469/MFPTRA/DC/SGM/DGT/DNT/SRT du 31 décembre 2004 fixant les '
      + 'dispositions relatives au travail à temps partiel',
    preuve: PREUVE.RESUME_SEULEMENT,
    url: 'https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=78901',
    editeur: 'OIT — NATLEX (BEN-2004-R-78901) ; article 5 reproduit par le PGMO du ministère du Numérique (octobre 2025)',
    lu:
      "Résumé NATLEX et article 5 reproduit INTÉGRALEMENT par le PGMO (version "
      + "d'octobre 2025, tableau IX des principaux textes du travail). Les "
      + "articles 1 à 4 et 6 à dernier ne sont PAS lus.",
    ne_dit_pas: [
      "⚠️ Il ne fixe AUCUN taux de majoration des heures complémentaires. Il "
        + "plafonne leur nombre, il ne dit pas ce qu'elles valent. Le taux "
        + "relève de la convention collective de branche — c'est un paramètre "
        + "d'ENTREPRISE, jamais une règle nationale.",
      "Le délai de prévenance de sept jours (art. 5) concerne la MODIFICATION "
        + "DE LA RÉPARTITION des horaires, pas la demande d'heures "
        + 'complémentaires elle-même. Ne pas confondre les deux.',
      "Aucune sanction n'est lue dans ce que nous avons : le texte pose des "
        + 'limites, il ne dit pas ce qui arrive quand elles sont franchies.',
    ],
    articles: [
      {
        article: 'art. 5',
        dit:
          "Le contrat à temps partiel est constaté par écrit ; à défaut d'écrit, "
          + 'il est réputé à temps plein et à durée indéterminée. Il détermine '
          + "les limites dans lesquelles peuvent être effectuées des heures "
          + 'complémentaires.',
        consequence:
          "🔴 LA SANCTION EST DANS LA NATURE DU CONTRAT. Une entreprise qui "
          + "n'écrit pas le contrat ne peut pas se plaindre qu'il soit requalifié "
          + "en temps plein : le texte le dit d'avance. Le produit doit donc "
          + "savoir si l'écrit existe — ce qu'il ne stocke pas encore.",
      },
      {
        article: 'art. 5',
        dit:
          "Le nombre d'heures complémentaires d'une même semaine ou d'un même "
          + 'mois ne peut être supérieur au dixième de la durée hebdomadaire ou '
          + 'mensuelle prévue au contrat.',
        consequence:
          'Le plafond est le DIXIÈME de la durée contractuelle, pas un nombre '
          + "d'heures fixe : 2 h pour un contrat de 20 h, 3 h pour 30 h. Un "
          + 'plafond calculé, jamais un plafond saisi.',
      },
      {
        article: 'art. 5',
        dit:
          'Les heures complémentaires ne peuvent avoir pour effet de porter la '
          + 'durée du travail au niveau de la durée légale ou de la durée fixée '
          + 'conventionnellement.',
        consequence:
          'La durée légale de 40 h est un MUR, pas seulement un seuil de '
          + "déclenchement : un temps partiel ne doit jamais l'atteindre par "
          + "accumulation d'heures complémentaires.",
      },
      {
        article: 'art. 5',
        dit:
          "Le refus d'effectuer les heures complémentaires proposées au-delà des "
          + 'limites fixées par le contrat ne constitue pas une faute ou un motif '
          + 'de licenciement.',
        consequence:
          'Le produit ne doit jamais présenter ces heures comme dues. Elles se '
          + 'proposent, elles ne se somment pas.',
      },
    ],
  },
  {
    cle: 'bulletin_paie_2003',
    nature: NATURE.ARRETE,
    reference:
      'Arrêté n° 155/MFPTRA/DC/SGM/DGT/DNT/SRT du 12 juin 2003 fixant la contexture '
      + 'du bulletin de paie individuel',
    preuve: PREUVE.LU,
    url: 'https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=78886',
    editeur: 'Direction Générale du Travail — Code social et jurisprudence (2012)',
    lu:
      'L\'arrêté entier : articles 1er à 6, et les quinze indications de l\'article 3. '
      + 'Lu le 24/10/2026 dans le recueil de la Direction Générale du Travail.',
    ne_dit_pas: [
      "L'arrêté ne fixe AUCUN modèle graphique : il énumère des indications, pas "
        + 'un formulaire. Le produit peut donc établir un bulletin conforme sans '
        + 'reproduire un imprimé officiel — il n\'y en a pas.',
      "L'arrêté ne prévoit PAS de mention du genre ni de la situation de famille "
        + 'au-delà de la « situation matrimoniale » (art. 3). Une donnée de santé '
        + 'ou de grossesse n\'a rien à faire sur un bulletin de paie.',
      "L'arrêté ne dit rien de la DURÉE de conservation du bulletin ni de sa "
        + 'remise dématérialisée : le texte de 2003 suppose un support papier '
        + 'émargé (art. 4).',
    ],
  },
  {
    cle: 'decret_98_368',
    nature: NATURE.DECRET,
    reference:
      'Décret n° 98-368 du 4 septembre 1998 fixant les heures d\'équivalence dans '
      + 'les entreprises régies par le Code du travail',
    preuve: PREUVE.LU,
    url: 'https://sgg.gouv.bj/doc/decret-1998-368/',
    //  ⚠️ ROUND 173 — L'URL PRÉCÉDENTE ÉTAIT CELLE D'UN AUTRE TEXTE.
    //     Elle pointait vers natlex p3_isn=78886, la MÊME adresse que
    //     `bulletin_paie_2003` et `arrete_travaux_interdits_2000`. Trois
    //     textes différents ne peuvent pas avoir une seule fiche pour
    //     source : au moins deux des trois étaient faux.
    //     Le Secrétariat général du Gouvernement publie le décret lui-même.
    editeur: 'Direction Générale du Travail — Code social et jurisprudence (2012)',
    lu:
      'Le décret entier : articles 1er à 8, et le tableau des sept secteurs '
      + 'd\'équivalence. Lu le 24/10/2026 dans le recueil de la Direction '
      + 'Générale du Travail.',
    ne_dit_pas: [
      "L'équivalence n'est PAS une dérogation à 40 heures : elle définit ce que "
        + 'vaut UNE HEURE dans un métier où le travail est intermittent. Travailler '
        + '48 heures en hôtellerie ne fait pas 8 heures supplémentaires.',
      "Le décret ne règle PAS l'amplitude journalière : il plafonne la durée "
        + 'EFFECTIVE (art. 7), il ne dit pas sur quelle plage horaire elle se '
        + 'répartit. L\'amplitude reste non fixée.',
      "L'article 4 protège l'avantage acquis : une entreprise qui pratique MIEUX "
        + "que l'équivalence ne peut pas s'aligner sur elle. C'est un plancher "
        + 'dans les deux sens.',
    ],
  },
  {
    cle: 'arrete_travaux_interdits_2000',
    nature: NATURE.ARRETE,
    reference:
      'Arrêté interministériel n° 132/MFPTRA/MSP/DC/SGM/DT/SST du 7 novembre 2000 '
      + 'fixant la nature des travaux et les catégories d\'entreprises interdites '
      + 'aux femmes, aux femmes enceintes et aux jeunes gens, et l\'âge limite '
      + 'auquel s\'applique l\'interdiction',
    preuve: PREUVE.LU,
    url: 'https://natlex.ilo.org/dyn/natlex2/r/natlex/fe/details?p3_isn=78886',
    editeur: 'Direction Générale du Travail — Code social et jurisprudence (2012)',
    lu:
      'Les articles 1er à 11 : charges maximales (art. 4), travaux interdits aux '
      + 'femmes (art. 5-6), produits interdits aux femmes enceintes (art. 7), '
      + 'produits interdits aux femmes enceintes et allaitantes (art. 8), '
      + 'rayonnements ionisants (art. 9), milieu hyperbare (art. 10), jeunes '
      + 'travailleurs (art. 11). Lu le 24/10/2026.',
    /**
     * ⚠️⚠️ CE TEXTE EST ABROGÉ EN ENTIER — ET LE TEXTE QUI L'ABROGE LE DIT.
     *
     *     L'arrêté 2021-096 a été LU au round 160, en PDF natif, sur le site du
     *     ministère de l'Économie et des Finances. Son article 24 est sans
     *     ambiguïté :
     *
     *       « abroge toutes dispositions antérieures contraires notamment
     *         celles de l'Arrêté N°132/… du 07 novembre 2000 »
     *
     *     Ce n'est donc PAS une abrogation partielle des articles 4 à 6, comme
     *     on l'avait d'abord déduit d'un résumé de la Banque mondiale. Ce résumé
     *     ne citait que 4, 5 et 6 parce que ce sont les articles qui posaient
     *     problème ; l'acte, lui, emporte le texte entier.
     *
     *     Conséquence : plus AUCUNE règle ne peut être fondée sur ce texte. Il
     *     reste enregistré — pour que la fiche sache ce qui a été remplacé et
     *     par quoi — mais il ne cite plus rien.
     */
    abroge_par: {
      cle: 'arrete_travaux_interdits_2021',
      reference:
        'Arrêté interministériel n° 2021-096/MPMEPE/MTFP/MS/DC/SGM/DGT/DSSMST/DPEE/SA/'
        + '012 SGG21 du 26 août 2021',
      preuve: PREUVE.LU,
      articles_remplaces: 'TOUS',
      article_abrogatif: 'art. 24',
    },
    ne_dit_pas: [
      "⚠️ CE TEXTE EST ENTIÈREMENT ABROGÉ par l'arrêté 2021-096 (art. 24). "
        + 'Aucune de ses règles ne peut plus être invoquée comme du droit en '
        + 'vigueur : ni les charges maximales (art. 4), ni les travaux interdits '
        + 'aux femmes (art. 5).',
      "Ce qui a DISPARU en 2021 : les charges maximales différentes par sexe "
        + '(25 kg pour le personnel féminin de 18 ans et plus) et l\'interdiction '
        + 'faite à TOUTES les femmes de certains travaux. Le titre de l\'arrêté de '
        + '2021 ne parle plus que de femmes ENCEINTES et ALLAITANTES.',
      "⚠️ La fiche garde ce texte pour MÉMOIRE, pas pour usage : savoir ce qui a "
        + "été remplacé évite de le reciter par inadvertance. Un texte abrogé "
        + "s'enregistre, il ne se cite pas.",
    ],
  },
  {
    cle: 'arrete_travaux_interdits_2021',
    nature: NATURE.ARRETE,
    reference:
      'Arrêté interministériel n° 2021-096/MPMEPE/MTFP/MS/DC/SGM/DGT/DSSMST/DPEE/SA/'
      + '012 SGG21 du 26 août 2021 fixant la nature des travaux et les catégories '
      + "d'entreprises interdites aux femmes enceintes, aux femmes allaitantes et "
      + "aux jeunes gens et l'âge limite auquel s'applique l'interdiction",
    preuve: PREUVE.LU,
    url:
      'https://finances.bj/wp-content/uploads/2021/09/'
      + 'Arrete-interministeriel-fixant-la-nature-des-travaux-interdites-aux-femmes-1.pdf',
    editeur: "Ministère de l'Économie et des Finances (Bénin) — PDF public",
    lu:
      "L'arrêté entier : 24 articles, les trois chapitres, et l'article 24 "
      + 'abrogatif. Lu le 24/10/2026 en PDF natif (texte non océrisé).',
    ne_dit_pas: [
      "⚠️ LES FEMMES EN SONT SORTIES. Le chapitre II s'intitule « Travaux "
        + 'interdits aux femmes enceintes et aux femmes allaitantes » : il n\'y a '
        + 'plus aucune interdiction fondée sur le seul sexe. Le Bénin a aligné '
        + "son droit sur la convention 111 de l'OIT.",
      "L'article 4 ne fixe PLUS de charges maximales : il pose un principe — "
        + '« les jeunes travailleurs, les femmes enceintes et les femmes '
        + 'allaitantes ne peuvent être affectés qu\'à des travaux qui ne sont pas '
        + "susceptibles de porter préjudice à leur sécurité, leur santé, leur "
        + 'développement et leur progéniture ». Aucun kilogramme.',
      'Le texte couvre aussi les SERVICES PUBLICS (art. 1er), pas seulement les '
        + "entreprises privées : c'est plus large que le code du travail seul.",
      "⚠️ Un seuil chiffré, et un seul : l'exposition aux rayonnements ionisants "
        + "d'une femme enceinte doit rester SOUS 1 mSv pendant la grossesse "
        + '(art. 6). Pour une femme allaitante, le retrait est exigé dès qu\'il '
        + "existe un risque d'exposition INTERNE.",
      "L'article 8 impose l'immunité pour la rubéole et la toxoplasmose : à "
        + "défaut, l'affectation est interdite. Le produit ne connaît pas le "
        + 'statut immunitaire — il ne peut donc pas contrôler cette règle, '
        + 'seulement la décrire.',
      "L'arrêté a été pris après avis de la Commission Nationale de Sécurité et "
        + 'de Santé au Travail en sa session du 08 octobre 2012 — neuf ans avant '
        + "sa signature. Ce délai n'est pas une erreur de lecture.",
    ],
  },
  {
    cle: 'code_securite_sociale',
    nature: NATURE.LOI,
    reference:
      'Loi n° 98-019 du 21 mars 2003 portant Code de sécurité sociale en République du Bénin',
    preuve: PREUVE.LU_PARTIELLEMENT,
    url: 'https://cnss.bj/wp-content/uploads/2019/11/Benin-Code-securite-sociale-2003-MAJ-2007.pdf',
    editeur: 'CNSS Bénin (version à jour 2007)',
    lu: 'Articles 20, 22, 23, 24, 25, 26, 27, 28, 57, 59.',
    ne_dit_pas: [
      "L'article 28 n'impose pas l'imprimé de la Caisse : il autorise « des documents "
        + 'produits par le cotisant ».',
      "Les taux ne sont pas dans la loi : l'article 24 renvoie à un décret non lu.",
    ],
  },
  {
    cle: 'cct_2005',
    nature: NATURE.CONVENTION,
    reference:
      'Convention collective générale du travail du 30 décembre 2005 (privé et para-public)',
    preuve: PREUVE.LU_PARTIELLEMENT,
    url: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/',
    editeur: 'Transcription secondaire en ligne; la notice OIT NATLEX identifie la convention, mais ne vaut pas lecture de ses articles.',
    lu: 'Le 08/11/2026, lecture de la transcription pour les art. 1–6, 9, 47–54 et 66. Art. 66 reprend les minima de l’art. 147 du Code, et ajoute le diviseur 173,33 et un décompte par semaine; ce n’est pas une reproduction identique. Texte signé/certifié, indépendance éditoriale, modifications/dénonciations postérieures et état en vigueur restent à vérifier.',
    ne_dit_pas: [
      "La transcription ne prouve pas à elle seule qu'un arrêté d'extension existe ou n'existe pas; la recherche de l'extension et de son champ reste à confirmer.",
      'La convention ne peut pas déroger aux dispositions d’ordre public selon le Code du travail, art. 122; son applicabilité se détermine selon la portée, l’adhésion/extension et la situation concernée.',
    ],
  },
  {
    cle: 'cnss_listes_nominatives',
    nature: NATURE.PRATIQUE_ORGANISME,
    reference: 'CNSS Bénin — « Les listes nominatives » (format officiel de fichier)',
    preuve: PREUVE.LU,
    url: 'https://cnss.bj/les-listes-nominatives/',
    editeur: 'Caisse nationale de sécurité sociale du Bénin',
    lu: 'Format : 5 colonnes d\'en-tête, puis 13 colonnes (A à M) par travailleur.',
    ne_dit_pas: [
      "Ce n'est pas un texte réglementaire : c'est le format demandé par la Caisse. "
        + 'Il peut changer sans décret.',
    ],
  },
  {
    cle: 'cnss_declaration_paiement',
    nature: NATURE.PRATIQUE_ORGANISME,
    reference: 'CNSS Bénin — « Déclaration et paiement »',
    preuve: PREUVE.LU,
    url: 'https://cnss.bj/declaration-et-paiement/',
    editeur: 'Caisse nationale de sécurité sociale du Bénin',
    lu:
      'Mensuel pour ≥ 20 salariés, trimestriel en dessous. Cotisations dans les '
      + '15 jours suivant la période. Majoration de 1,50 % par mois de retard.',
    ne_dit_pas: [
      'Le délai diffère selon les pages de la CNSS elle-même (15 jours / 10 du mois '
        + 'suivant) : divergence signalée, non tranchée.',
    ],
  },
  {
    cle: 'taux_cnss',
    nature: NATURE.PRATIQUE_ORGANISME,
    reference:
      'Taux de cotisation publiés par la Caisse Nationale de Sécurité Sociale du '
      + "Bénin, en application de l'article 24 de la loi n° 98-019 du 21 mars 2003",
    preuve: PREUVE.LU,
    url: 'https://cnss.bj/procedure-de-recouvrement-des-cotisations/',
    editeur: 'CNSS Bénin — site officiel, rubrique Recouvrement',
    lu:
      'La page « Procédure de recouvrement des cotisations », section « Taux de '
      + 'cotisation » : 9 % · 1 à 4 % · 10 % dont 6,4 % et 3,6 %. Lue le '
      + '24/10/2026.',
    /**
     * ⚠️ CE N'EST PAS UN DÉCRET, ET C'EST LA DIFFÉRENCE QUI COMPTE.
     *
     *    L'article 24 de la loi 98-019 dit : « les taux de cotisations sont
     *    fixés par DÉCRET pris en conseil des ministres après avis du conseil
     *    d'administration ». Ce décret n'a pas été trouvé.
     *
     *    Mais la Caisse elle-même publie ses taux sur son site officiel. Ce
     *    n'est pas la même chose : un organisme qui APPLIQUE un taux n'est pas
     *    le texte qui le FIXE. La preuve passe de NON_LU à LU — on a lu quelque
     *    chose d'officiel — et la NATURE devient PRATIQUE_ORGANISME : l'autorité
     *    n'est plus celle d'un décret, c'est celle de la Caisse.
     *
     *    ⚠️ Conséquence directe : ces taux ne peuvent pas être présentés comme
     *       « fixés par décret » dans un bulletin ou une déclaration. Ils sont
     *       ceux qu'applique la Caisse, ce qui suffit pour CALCULER — pas pour
     *       affirmer un fondement réglementaire.
     */
    ce_qui_manque:
      "Le décret d'application de l'article 24 n'a pas été trouvé. Les taux sont "
      + "ceux publiés par la Caisse, pas ceux d'un texte réglementaire lu.",
    /**
     * ⚠️ ROUND 167 — UNE PISTE, PAS UNE PREUVE. LA DIFFÉRENCE EST TOUT.
     *
     *    En cherchant le décret, on est tombé sur un « décret n° 96-488 du
     *    30 octobre 1996 PORTANT TRANSMISSION à l'Assemblée nationale du
     *    PROJET de code de sécurité sociale ». Dans le texte du projet
     *    transmis figurent EXACTEMENT les trois taux publiés aujourd'hui par
     *    la Caisse : 9 % de prestations familiales, 1 à 4 % de risques
     *    professionnels, 10 % de pensions dont 3,60 % salarié et 6,40 %
     *    employeur.
     *
     *    ⚠️ CE QUE CELA NE PROUVE PAS. Un projet de loi transmis en 1996 n'est
     *       pas un décret d'application pris en 2026. Le fait que les mêmes
     *       chiffres réapparaissent vingt ans plus tard ne dit pas si un décret
     *       les a repris, ou si la Caisse applique toujours la grille du projet
     *       initial. On ne peut pas trancher sans le décret.
     *
     *    ⚠️ CE QUE CELA PROUVE QUAND MÊME : la grille n'est pas sortie de nulle
     *       part, elle a un ancêtre écrit et daté. Et cela renforce la règle
     *       déjà posée — ne jamais écrire « taux fixé par décret » tant que le
     *       décret n'est pas lu.
     */
    piste_documentaire:
      "Les mêmes taux figurent dans le projet de code de sécurité sociale "
      + 'transmis par le décret n° 96-488 du 30 octobre 1996 '
      + '(sgg.gouv.bj/doc/decret-1996-488/download). Piste à instruire, pas une '
      + "preuve : un projet de 1996 n'est pas un décret d'application.",
    taux: [
      {
        branche: 'Prestations familiales',
        taux: 9,
        unite: '% des rémunérations',
        a_charge_de: 'employeur',
        note: "comprend les prestations en espèces de l'assurance maternité",
      },
      {
        branche: 'Risques professionnels',
        taux_min: 1,
        taux_max: 4,
        unite: '% des rémunérations',
        a_charge_de: 'employeur',
        //  ⚠️ Le taux exact dépend de la nomenclature d'activité de
        //     l'entreprise. Un chiffre unique par pays est forcément faux pour
        //     au moins une entreprise : c'est pour cela que la FOURCHETTE est
        //     déclarée, jamais une moyenne.
        note: "le taux varie selon la nature de l'activité de l'entreprise",
      },
      {
        branche: 'Pensions (vieillesse, invalidité, survivants)',
        taux: 10,
        unite: '% des rémunérations',
        repartition: [
          { a_charge_de: 'employeur', taux: 6.4 },
          { a_charge_de: 'salarie', taux: 3.6 },
        ],
      },
    ],
    total_maximum: 23,
    ne_dit_pas: [
      '⚠️ Ces taux sont publiés par la CAISSE, pas fixés par un décret lu. '
        + "L'article 24 de la loi 98-019 exige un décret : il n'a pas été "
        + 'trouvé. La nature de la source est donc PRATIQUE_ORGANISME, pas '
        + 'DECRET — et le produit ne doit pas écrire « taux fixé par décret ».',
      "Le taux « risques professionnels » dépend de la nomenclature d'activité : "
        + 'un chiffre unique par pays est forcément faux pour une entreprise au '
        + "moins. C'est une fourchette de 1 à 4 %, jamais un taux moyen.",
      "La Caisse ne publie AUCUN plafond d'assiette sur cette page. Les sources "
        + 'secondaires annoncent 600 000 FCFA : ce chiffre n\'est adossé à aucun '
        + 'texte lu, et il ne doit pas servir à plafonner un calcul.',
      'La loi 98-019 (art. 25) met les prestations familiales et les risques '
        + "professionnels à la charge EXCLUSIVE de l'employeur. Ce n'est pas une "
        + "pratique de paie : c'est le texte.",
    ],
  },

  // ═════════════════════════════════════════════════════════════════════════
  //  L'ORDRE SUPRANATIONAL — ce qui vient d'ailleurs et s'impose au Bénin
  // ═════════════════════════════════════════════════════════════════════════
  //
  //  ⚠️ POURQUOI CES TROIS SOURCES ARRIVENT MAINTENANT (round 164).
  //
  //     L'OHADA n'est pas une organisation de droit du travail : elle a reçu
  //     mandat sur le droit des AFFAIRES. Elle ne dit rien de l'embauche, des
  //     congés, du SMIG ni des heures supplémentaires — et il ne faut pas lui
  //     faire dire ce qu'elle ne dit pas.
  //
  //     Mais elle dit deux choses qui TOUCHENT le salaire, et qui manquaient :
  //       1. COMMENT on saisit une rémunération (procédure, obligations de
  //          l'employeur tiers saisi) — la fiche Bénin parlait de « retenues
  //          pour cessions ou saisies-arrêts » sans jamais dire de quel régime
  //          il s'agit ;
  //       2. CE QUE DEVIENT LA CRÉANCE DE SALAIRE quand l'employeur est en
  //          procédure collective — un super-privilège, mais un super-privilège
  //          dont le MONTANT renvoie au droit national, qui n'a pas été lu.
  //
  //     ⚠️ ET UN PIÈGE DE VERSION, qui explique pourquoi ces sources arrivent
  //        si tard : l'AUPSRVE a été RÉVISÉ le 17 octobre 2023, en vigueur le
  //        16 février 2024. Tout ce qu'on lit couramment sur « l'article 177 »
  //        décrit le texte ABROGÉ de 1998. Les références ci-dessous sont
  //        celles de la version 2023, vérifiées une par une.
  {
    cle: 'aupsrve_2023',
    nature: NATURE.SUPRANATIONAL,
    reference:
      'Acte uniforme portant organisation des procédures simplifiées de '
      + "recouvrement et des voies d'exécution (AUPSRVE), révisé, adopté à "
      + 'Kinshasa le 17 octobre 2023',
    preuve: PREUVE.LU,
    url: 'https://www.ohada.com/textes-ohada/actes-uniformes.html',
    editeur: 'OHADA — Secrétariat Permanent',
    lu:
      "Articles 174 et 188 dans la version révisée de 2023, en vigueur depuis "
      + 'le 16 février 2024 (art. 338 ; art. 9 du Traité OHADA). Lus le '
      + '24/10/2026.',
    /**
     * ⚠️ LE TEXTE OFFICIEL DU SECRÉTARIAT PERMANENT EST DERRIÈRE UNE
     *    AUTHENTIFICATION. Les deux articles ont donc été lus dans une base
     *    qui reproduit la version 2023 et date chaque article (« en vigueur
     *    depuis le 16 février 2024 »), avec la mention expresse qu'elle n'a
     *    pas valeur officielle. C'est un cran en dessous du Journal officiel,
     *    et ce cran est déclaré ici plutôt que tu.
     */
    source_secondaire:
      "Reproduction de la version 2023 dans la base LexCI : le PDF du "
      + "Secrétariat Permanent exige une authentification.",
    portee:
      "S'applique de plein droit au Bénin, État partie, nonobstant toute "
      + "disposition contraire de droit interne, antérieure ou postérieure "
      + "(art. 10 du Traité OHADA).",
    ne_dit_pas: [
      "QUELLE FRACTION DU SALAIRE EST SAISISSABLE. L'article 174 pose la "
        + 'procédure, pas le montant : la proportion est renvoyée aux lois et '
        + "règlements de chaque État partie. L'OHADA ne fixe aucun taux.",
      "Le montant de la quotité béninoise : l'article 218 du code du travail "
        + "renvoie à un décret pris en conseil des ministres, qui n'a pas été lu.",
      "Rien sur l'embauche, le contrat, la durée du travail, les congés, le "
        + "SMIG ni les heures supplémentaires : ce n'est pas le domaine de "
        + "l'OHADA.",
    ],
    articles: [
      {
        article: 'art. 174',
        dit:
          "La saisie des sommes dues à titre de rémunération, quel qu'en soit "
          + "le montant, ne peut être pratiquée qu'après une tentative de "
          + 'conciliation devant le président de la juridiction compétente du '
          + 'domicile du débiteur ou le juge délégué par lui.',
      },
      {
        article: 'art. 188',
        dit:
          "L'employeur, tiers saisi, adresse tous les mois au greffe le montant "
          + 'des sommes retenues sur la rémunération du saisi, sans excéder la '
          + 'portion saisissable, et joint à chaque versement une note '
          + 'indiquant les noms des parties, le montant versé, la date et les '
          + "références de l'acte de saisie.",
      },
    ],
  },

  {
    cle: 'aupcap_2015',
    nature: NATURE.SUPRANATIONAL,
    reference:
      "Acte uniforme portant organisation des procédures collectives "
      + "d'apurement du passif (AUPCAP), révisé, adopté à Grand-Bassam le "
      + '10 septembre 2015',
    preuve: PREUVE.LU,
    url:
      'https://asso.alternaweb.org/cjlpbenin/wp-content/uploads/sites/291/2018/05/'
      + 'AUPCAP-REVISE-OHADA-fr.pdf',
    editeur: 'OHADA — texte intégral reproduit (fac-similé du Journal officiel)',
    lu:
      "Articles 9, 15, 96 et 166-167 lus le 24/10/2026 dans le texte révisé de "
      + '2015, en vigueur depuis le 24 décembre 2015.',
    portee:
      "S'applique au Bénin, État partie. Ne s'applique qu'aux entreprises en "
      + 'procédure collective : conciliation, règlement préventif, redressement '
      + 'judiciaire, liquidation des biens.',
    ne_dit_pas: [
      'LE MONTANT DU SUPER-PRIVILÈGE. Il est plafonné « à la fraction '
        + 'insaisissable définie par les lois et règlements de chaque État '
        + 'partie » : sans le décret béninois, le plafond reste inconnu.',
      "Ce qui se passe si l'employeur disparaît sans procédure collective : "
        + "l'AUPCAP ne s'applique que s'il y a une procédure.",
      'Rien sur la relation de travail elle-même : le contrat, le salaire dû, '
        + 'les congés restent régis par le droit béninois.',
    ],
    articles: [
      {
        article: 'art. 9',
        dit:
          "La décision d'ouverture du règlement préventif suspend ou interdit "
          + "les poursuites individuelles, « à l'exception des créances de "
          + "salaires et d'aliments ».",
        consequence:
          'Un salarié peut poursuivre son employeur en règlement préventif '
          + 'alors que les autres créanciers sont arrêtés.',
      },
      {
        article: 'art. 15',
        dit:
          'Les créanciers de salaires ne peuvent consentir aucune remise, ni '
          + "se voir imposer un délai qu'ils n'ont pas consenti eux-mêmes ; "
          + "les délais homologués n'excèdent pas un an pour eux.",
        consequence:
          "Le concordat ne peut pas étaler la dette de salaire contre l'avis "
          + 'du salarié.',
      },
      {
        article: 'art. 96',
        dit:
          "Au plus tard dans les dix jours qui suivent la décision d'ouverture, "
          + 'le syndic paie toutes les créances super privilégiées des '
          + 'travailleurs, sous déduction des acomptes déjà perçus.',
        consequence: 'Ce délai de dix jours est un droit, pas une faveur.',
      },
      {
        article: 'art. 166 et 167',
        dit:
          'Dans la distribution du prix des immeubles comme des meubles, les '
          + 'salaires super privilégiés passent avant les créanciers '
          + 'hypothécaires, gagistes et chirographaires — après les frais de '
          + 'justice.',
        consequence:
          'Un salaire impayé prime une banque garantie par hypothèque, dans la '
          + 'limite de la fraction insaisissable et des douze derniers mois.',
      },
    ],
  },

  {
    /**
     * ⚠️ CE N'EST PAS UNE SOURCE DE DROIT, ET ELLE EXISTE QUAND MÊME.
     *
     *    La question du round 164 était : « regarde du côté de l'UEMOA ». La
     *    réponse est non, et une réponse négative doit être PROUVÉE, sinon le
     *    prochain round la repose.
     *
     *    L'UEMOA a un pouvoir normatif — ses règlements sont directement
     *    applicables — mais ce pouvoir ne couvre pas le contrat de travail.
     *    Ses textes sociaux portent sur les mutuelles sociales et la
     *    protection sociale, et sa stratégie 2026-2035 est une stratégie, pas
     *    un acte obligatoire. Aucun de ces textes ne dit combien on paie, quand
     *    on embauche, ni combien d'heures on travaille.
     */
    cle: 'uemoa_absent_du_droit_du_travail',
    nature: NATURE.SUPRANATIONAL,
    reference:
      "Droit dérivé de l'UEMOA — règlements et directives sociaux examinés "
      + 'pour la période 2009-2026',
    preuve: PREUVE.NON_LU,
    url: 'https://www.uemoa.int',
    editeur: 'UEMOA',
    lu: '',
    ce_qui_manque:
      "Aucun acte de l'UEMOA n'a été trouvé qui fixe une règle de contrat de "
      + "travail, de salaire, de durée du travail, de congé ou de rupture. "
      + "Cette absence est le résultat de la recherche, pas un oubli.",
    portee:
      "Ne fonde rien. Elle est enregistrée pour que l'absence soit vérifiable "
      + "et ne soit pas rejouée à chaque round.",
    ne_dit_pas: [
      "Ne fixe à peu près aucune règle de contrat de travail, de salaire, de "
        + 'durée du travail ou de congé.',
      'La libre circulation des ressortissants de la zone relève du protocole '
        + "de la CEDEAO, pas du droit du travail de l'UEMOA.",
      'Le règlement n° 07/2009/CM/UEMOA sur la mutualité sociale est un texte '
        + 'de protection sociale complémentaire : il ne touche pas au contrat.',
      'La stratégie régionale de protection sociale 2026-2035 est une '
        + 'stratégie, sans effet obligatoire.',
    ],
    pourquoi_quand_meme:
      "Parce qu'une absence prouvée vaut mieux qu'une question rouverte : si "
      + "un acte de l'UEMOA touche un jour le contrat de travail, il se "
      + "déclare ici, avec sa nature — et la fiche n'a pas à être réécrite.",
  },

  // ═════════════════════════════════════════════════════════════════════════
  //  LA LOI 2017-05 — LE TEXTE QUI DÉPLACE LE DROIT DU LICENCIEMENT
  // ═════════════════════════════════════════════════════════════════════════
  //
  //  ⚠️ ROUND 165. Le fondateur a déposé le PDF. Il est SCANNÉ : aucune couche
  //     de texte, pas d'OCR disponible ici. Le texte a donc été lu dans la
  //     reproduction intégrale du ministère, et CHAQUE chiffre a été recoupé
  //     sur deux sources indépendantes :
  //       - le texte reproduit en ligne ;
  //       - une revue à comité de lecture (Bulletin de droit comparé du
  //         travail et de la sécurité sociale, n° 3/2017) ;
  //       - un commentaire article par article (BEC/UAC).
  //     La preuve est LU_PARTIELLEMENT — et pas LU — parce que le PDF déposé
  //     n'a pas pu être ouvert.
  //
  //  ⚠️ ET SURTOUT : L'ARTICLE FINAL ABROGE LA LOI 90-004 DU 15 MAI 1990.
  //     La fiche ne la citait pas — vérifié, aucune occurrence. Mais c'est le
  //     genre de texte qui réapparaît dans un commentaire, et il ne fonde plus
  //     rien depuis le 29 août 2017.
  {
    cle: 'loi_2017_05',
    nature: NATURE.LOI,
    reference:
      "Loi n° 2017-05 du 29 août 2017 fixant les conditions et la procédure "
      + "d'embauche, de placement de la main-d'œuvre et de résiliation du "
      + 'contrat de travail en République du Bénin',
    preuve: PREUVE.LU,
    url: 'https://sgg.gouv.bj/doc/loi-2017-05/download',
    editeur: 'Secrétariat général du Gouvernement du Bénin — publication officielle',
    lu:
      'Les 64 articles relus sur le document du portail officiel SGG le 08/11/2026; vérification des articles 14, 24, 29, 60 et 64. L’art. 64 abroge des dispositions antérieures contraires, et l’art. 60 rend la loi applicable aux contrats en cours. La lecture n’établit pas à elle seule l’absence d’une modification postérieure au 08/11/2026 ni la qualification des faits individuels.',
    /**
     * ⚠️ CE QUI A CHANGÉ AU ROUND 166, ET POURQUOI.
     *
     *    Le PDF du Drive reste un scan illisible — cela n'a pas changé. Ce
     *    qui a changé, c'est qu'il existe un AUTRE fichier : le PDF officiel
     *    de l'Assemblée nationale, à la même référence, avec une couche de
     *    texte. Il a été ouvert article par article. La preuve passe donc de
     *    LU_PARTIELLEMENT à LU — sur ce fichier-là, pas sur celui du Drive.
     *
     *    ⚠️ PIÈGE ÉCARTÉ EN CHEMIN : le premier résultat de recherche sur la
     *       quotité cessible donnait un « décret n° 2014-370 du 18 juin
     *       2014 » aux taux très précis (33 % saisissable, 35 à 57 % par
     *       tranches). Il est IVOIRIEN — il se termine par « publié au
     *       Journal officiel de la République de Côte d'Ivoire ». Ces taux
     *       n'entrent PAS dans la fiche béninoise.
     */
    source_secondaire:
      "Le PDF du Drive (« L.2017-05.pdf ») reste un scan image, sans couche "
      + 'de texte. Il n\'a pas resservi : la lecture intégrale vient du PDF '
      + "officiel de l'Assemblée nationale (documentation-anbenin.org, "
      + 'média 281), dont le texte est natif.',
    portee:
      "Régit les relations entre employeurs et travailleurs exerçant au Bénin. "
      + "Abroge « toutes dispositions antérieures contraires, notamment celles "
      + "de l'article 56 de la loi portant organisation judiciaire et la loi "
      + "n° 90-004 du 15 mai 1990 ». Ce dernier texte ne fonde donc plus rien.",
    ne_dit_pas: [
      'Ne fixe NI le SMIG, NI les congés. Elle REPREND, en revanche, la durée '
        + 'du travail à son article 39 (40 h/semaine, 8 h/jour, 2 400 h/an '
        + 'dans les exploitations agricoles) — mais avec les chiffres exacts '
        + 'des articles 142 et 143 du code du travail, sans en changer un '
        + 'seul. La version antérieure de cette fiche affirmait le contraire : '
        + 'elle était fausse, et la lecture intégrale l\'a montré.',
      'Ne dit rien du bulletin de paie ni des cotisations sociales.',
      'Ne prévoit aucune sanction pénale : les litiges passent par la '
        + 'conciliation préalable puis la juridiction du travail.',
    ],
    articles: [
      {
        article: 'art. 13',
        dit:
          'Le contrat à durée déterminée « peut être renouvelé indéfiniment ». '
          + 'Mais à partir du QUATRIÈME terme, toute décision de non-'
          + "renouvellement est précédée d'un préavis.",
        consequence:
          'Une entreprise qui enchaîne les CDD sans préavis au quatrième terme '
          + 'est en infraction, même si aucun texte ne limite le nombre de '
          + 'renouvellements.',
      },
      {
        article: 'art. 24',
        dit:
          "La modification du contrat est notifiée par écrit ; l'autre partie "
          + 'dispose de huit jours francs pour réfléchir.',
        consequence:
          'Aucune modification ne peut être imposée du jour au lendemain. Huit '
          + 'jours francs : le délai se compte sans le jour de la notification '
          + 'ni le dernier jour.',
      },
      {
        article: 'art. 28',
        dit:
          'Le licenciement ne peut intervenir que pour un motif légitime. Il '
          + "est notifié par écrit avec indication du motif. Aucune décision ne "
          + "peut être prise sans que le travailleur ait pu s'exprimer — SAUF "
          + 'licenciement collectif pour motif économique.',
        consequence:
          "C'est l'ordre des trois actes qui compte : entendre, écrire, "
          + 'motiver. Un licenciement notifié sans que le salarié ait été '
          + 'entendu est irrégulier même si le motif est bon.',
      },
      {
        article: 'art. 29',
        dit:
          'Le licenciement motivé mais irrégulier en la forme « ne peut être '
          + 'considéré comme abusif ». Le juge alloue une indemnité qui ne peut '
          + "excéder DEUX MOIS de salaire brut, et qui n'est due qu'à compter "
          + "d'UN AN de travail effectif.",
        consequence:
          "Deux conséquences pratiques : un salarié de moins d'un an ne touche "
          + 'rien pour un vice de forme ; et un employeur qui se trompe de '
          + "forme ne bascule pas dans l'abusif — le plafond est de deux mois.",
      },
      {
        article: 'art. 30 et 31',
        dit:
          'Tout licenciement abusif ouvre réparation. La charge de la preuve du '
          + "motif légitime incombe à l'EMPLOYEUR. La réparation est comprise "
          + 'entre TROIS et NEUF mois de salaire brut, calculés sur la moyenne '
          + 'des douze derniers mois.',
        consequence:
          'Un plancher de trois mois n\'est pas une fourchette indicative : '
          + "c'est un minimum que le juge ne peut pas descendre. Cette "
          + "réparation ne se confond ni avec l'indemnité de préavis, ni avec "
          + 'celle de licenciement.',
      },
      {
        article: 'art. 34',
        dit:
          "La fermeture de l'entreprise, sauf force majeure, ne libère pas "
          + "l'employeur de l'obligation de respecter le préavis et de verser "
          + "l'indemnité de licenciement.",
        consequence:
          "Fermer n'efface pas la dette de rupture. Une fermeture « pour "
          + 'raisons économiques » ne dispense de rien.',
      },
    ],
    /**
     * ⚠️ DEUX CONTRADICTIONS AVEC LE CODE DE 1998, ET ELLES SE RÈGLENT
     *    PAR LA DATE.
     *
     *    La loi est postérieure au code du travail de dix-neuf ans. Son
     *    article 64 abroge « toutes dispositions antérieures contraires ».
     *    Quand les deux textes disent autre chose, c'est donc la loi de 2017
     *    qui s'applique — sans qu'aucune des deux phrases ne disparaisse.
     */
    avertissements: [
      "⚠️ CONTRADICTION SUR LA DURÉE DU CDD. Le code du travail (art. 13) "
        + 'plafonne le CDD à « deux ans renouvelables une fois » ; la loi '
        + "2017-05 (art. 13) dit qu'il « peut être renouvelé indéfiniment ». "
        + 'Les deux textes sont lus, et ils ne disent pas la même chose. La '
        + 'loi étant postérieure et son article 64 abrogeant les dispositions '
        + 'antérieures contraires, c\'est le renouvellement illimité qui '
        + "s'applique. En-Check n'applique AUCUNE des deux limites : le "
        + 'nombre de renouvellements ne conditionne aucune règle du produit.',
      "⚠️ LA LOI TOUCHE À LA DURÉE DU TRAVAIL, contrairement à ce que la "
        + 'fiche a écrit pendant un round. Son article 39 fixe 40 heures par '
        + 'semaine et 8 heures par jour, 2 400 heures par an dans les '
        + 'exploitations agricoles. Mais il ne donne AUCUN chiffre nouveau : '
        + 'ce sont exactement ceux des articles 142 et 143 du code du '
        + 'travail. Aucune règle de la fiche n\'est donc modifiée.',
      "L'article 39 ouvre aussi une dérogation à la journée de 8 heures par "
        + '« décret pris en Conseil des ministres ou par les conventions '
        + 'collectives ». Cette dérogation n\'est pas lue : le produit ne '
        + "s'en sert pas et n'affirme pas que les 8 heures sont absolues.",
    ],
  },

  {
    cle: 'decret_2020_458_syndicats',
    nature: NATURE.DECRET,
    reference:
      "Décret n° 2020-458 du 23 septembre 2020 portant différentes formes "
      + "d'organisations syndicales de travailleurs et critères de leur "
      + 'représentativité en République du Bénin',
    preuve: PREUVE.LU,
    url: 'https://sgg.gouv.bj/doc/decret-2020-458/download',
    editeur: 'Secrétariat général du Gouvernement du Bénin — dépôt officiel',
    lu:
      'Les 13 articles lus intégralement sur le PDF publié au portail officiel SGG le 08/11/2026. '
      + 'L’article 5 fixe le seuil de 20 %; l’article 7 sépare les secteurs public et privé; l’article 13 abroge le décret 2013-552. La lecture confirme le texte et les renvois de ces articles, pas une mise à jour juridique postérieure à la date de consultation ni l’applicabilité à une situation donnée.',
    /**
     * La première copie secondaire consultée était mal nommée et ne suffisait
     * pas à établir l'identifiant. Le portail officiel SGG publie le texte
     * comme décret 2020-458; l'arrêté 2020-024 est un texte distinct et reste
     * hors de cette source. La copie SGG a été relue le 08/11/2026.
     */
    portee:
      "S'applique aux organisations syndicales de travailleurs. Abroge le "
      + 'décret n° 2013-552 du 30 décembre 2013 et toutes dispositions '
      + 'antérieures contraires.',
    ne_dit_pas: [
      'Ne dit RIEN du contrat de travail individuel : ni salaire, ni congé, ni '
        + 'licenciement. Son objet est la représentation collective.',
      "Ne traite ni des délégués du personnel, ni du comité d'entreprise, ni de "
        + 'la convention collective : c\'est le code du travail qui les porte.',
      'La représentativité ne vaut que pour le secteur où elle est mesurée : '
        + 'les scrutins des secteurs public et privé sont séparés (art. 7).',
    ],
    articles: [
      {
        article: 'art. 5',
        dit:
          'Pour être représentatif, un syndicat de base doit obtenir au moins '
          + '20 % des suffrages exprimés aux élections professionnelles. Idem '
          + 'pour les centrales et confédérations.',
        consequence:
          "C'est un seuil, pas une présomption : en dessous de 20 %, le "
          + "syndicat existe mais n'est pas représentatif.",
      },
      {
        article: 'art. 6',
        dit:
          'Le syndicat majoritaire est celui qui obtient le plus grand nombre '
          + 'de voix des votants.',
        consequence:
          '« Majoritaire » et « représentatif » ne sont pas synonymes : on peut '
          + 'être représentatif à 20 % et minoritaire.',
      },
      {
        article: 'art. 11',
        dit:
          "Seul le caractère représentatif ouvre droit à l'appui financier de "
          + "l'État, de l'entreprise ou de l'établissement.",
        consequence:
          'Une entreprise qui subventionne un syndicat non représentatif sort '
          + 'du cadre prévu par ce décret.',
      },
    ],
  },
])


// ═══════════════════════════════════════════════════════════════════════════
// LES OBLIGATIONS — ce que le Bénin exige, et sous quelle forme
// ═══════════════════════════════════════════════════════════════════════════

/**
 * ⚠️ CHAQUE OBLIGATION PORTE SA FORME. C'est le point de l'architecture :
 *    le socle ne présuppose aucun format. `champs` décrit la forme béninoise.
 *    Le Congo déclarera la sienne, et les deux cohabiteront sans se connaître.
 */
// ═══════════════════════════════════════════════════════════════════════════
//  LES QUATRE DOMAINES AJOUTÉS AU ROUND 156 — lus verbatim, pas résumés
// ═══════════════════════════════════════════════════════════════════════════
//
//  ⚠️ CES QUATRE OBLIGATIONS EXISTAIENT DÉJÀ DANS LE DROIT BÉNINOIS. Elles
//     n'existaient pas dans la FICHE — et une règle qu'on ne déclare pas ne
//     protège personne. Le produit savait calculer une heure supplémentaire
//     (`reglesPays.js` porte l'art. 147 depuis le round 148) mais ne savait
//     pas dire à l'employeur QUE la loi l'impose, ni depuis quand.
//
//  ⚠️ TOUS LES ARTICLES CI-DESSOUS ONT ÉTÉ LUS DANS LE PDF anssfd.bj, qui
//     porte le texte jusqu'à l'article 180. Les renvois sont verbatim.

const OBLIGATIONS_CONDITIONS_BJ = [
  // ── La durée du travail ──────────────────────────────────────────────────
  {
    cle: 'temps_travail_bj',
    domaine: 'temps_travail',
    libelle: 'Durée légale du travail et durée maximale',
    etat: ETAT_PAYS.PLANCHER_LEGAL,
    autorite: NATURE.LOI,
    //  ⚠️ `decret_98_368` est cité ICI : c'est lui qui fixe les heures
    //     d'équivalence, et sans lui le plafond de 40 h est faux pour sept
    //     secteurs entiers (hôtellerie 48 h, gardiennage 56 h, coiffure 50 h).
    sources: ['code_travail', 'decret_98_368'],
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      regles: [
        {
          cle: 'duree_hebdomadaire', libelle: 'Durée légale hebdomadaire',
          valeur: 40, unite: 'heures', article: 'art. 142',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 142', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          portee: 'tous établissements sauf agricoles',
          /**
           * ⚠️ DEUX TEXTES, ET ILS SONT D'ACCORD — ce qui est rare.
           *
           *    La loi 2017-05 (art. 39) redit le chiffre du code du travail
           *    (art. 142) : 40 heures par semaine, 8 heures par jour, 2 400
           *    heures par an en agriculture. Elle y ajoute même la journée de
           *    8 heures, que le code ne donnait que par déduction.
           *
           *    ⚠️ Elle ouvre en revanche une dérogation par « décret pris en
           *       Conseil des ministres ou par les conventions collectives ».
           *       Cette dérogation n'est pas lue : le produit affiche le
           *       plancher, et ne prétend pas qu'il est infranchissable.
           */
          confirme_par: 'loi 2017-05, art. 39 (mêmes chiffres, texte postérieur)',
        },
        {
          cle: 'duree_annuelle_agricole', libelle: 'Durée légale annuelle (établissements agricoles)',
          valeur: 2400, unite: 'heures', article: 'art. 143',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 143', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'heures_equivalence', libelle: 'Heures d’équivalence par secteur',
          //  ⚠️ CE N'EST PAS UNE DÉROGATION, ET C'EST LE PIÈGE DE CALCUL LE PLUS
          //     COÛTEUX DE LA FICHE. L'équivalence définit ce que vaut UNE HEURE
          //     dans un métier au travail intermittent : 48 heures d'hôtellerie
          //     valent 40 heures payées, elles ne font PAS 8 heures
          //     supplémentaires. Les payer en heures sup', c'est payer deux fois.
          //
          //     Et l'article 4 du décret protège l'inverse : une entreprise qui
          //     pratique MIEUX que l'équivalence ne peut pas s'aligner dessus.
          valeur: 'barème de sept secteurs', unite: 'heures par semaine valant 40 heures',
          article: 'décret n° 98-368 du 4 septembre 1998, art. 3',
          nature: 'equivalence_et_non_derogation',
          secteurs: [
            { secteur: 'Hôtels, restaurants et débits de boissons — personnel autre que cuisiniers', heures: 48 },
            { secteur: 'Hôtels et restaurants — personnel cuisinier', heures: 45 },
            { secteur: 'Commerce — personnel affecté à la vente', heures: 42 },
            { secteur: 'Boulangeries — personnel affecté à la vente', heures: 46 },
            { secteur: 'Pharmacies — personnel affecté à la vente', heures: 46 },
            { secteur: 'Hôpitaux et établissements assimilés — personnel paramédical', heures: 45 },
            { secteur: 'Salons de coiffure, instituts de beauté et assimilés', heures: 50 },
            { secteur: 'Gardiens autres que gardiens de domicile', heures: 56 },
          ],
          au_dela:
            'les heures effectuées au-delà de l’équivalence sont des heures '
            + 'supplémentaires, majorées comme telles (décret art. 5)',
          avantage_acquis:
            'une durée de présence INFÉRIEURE déjà pratiquée reste acquise '
            + '(décret art. 4) : l’équivalence est un plafond, pas un objectif',
        },
        {
          cle: 'plafond_journalier', libelle: "Durée effective maximale d'une journée",
          valeur: 12, unite: 'heures', article: 'art. 146',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 146', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          //  ⚠️ C'est un PLAFOND D'HEURES SUPPLÉMENTAIRES COMPRISES, pas une
          //     durée normale. Confondre les deux paie 12 h au tarif normal.
          nature: 'plafond_heures_sup_comprises',
        },
        {
          cle: 'plafond_hebdomadaire', libelle: 'Durée effective maximale sur une semaine',
          valeur: 60, unite: 'heures', article: 'art. 146',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 146', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'repos_hebdomadaire', libelle: 'Repos hebdomadaire minimum',
          valeur: 24, unite: 'heures', article: 'art. 156',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 156', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          note: 'consécutives, en principe le dimanche',
        },
      ],
      /**
       * ⚠️ CE QUE LA LOI NE FIXE PAS, ET QUE LE PRODUIT NE DOIT PAS INVENTER.
       *
       *    L'art. 142 renvoie à des DÉCRETS « les modalités de la répartition
       *    de la durée du travail sur les différents jours de la semaine ainsi
       *    que l'amplitude maximale journalière du travail ».
       *
       *    ⚠️ LE DÉCRET D'APPLICATION EST TROUVÉ, ET IL EST LU — mais il ne
       *       comble QUE la répartition, pas l'amplitude. L'article 6 du décret
       *       98-368 laisse « la répartition des 40 heures sur la semaine à
       *       l'appréciation du chef d'entreprise », et l'article 7 plafonne la
       *       durée EFFECTIVE (12 h/jour, 60 h/semaine) sans jamais dire sur
       *       quelle PLAGE horaire elle se répartit.
       *
       *       La répartition est donc fixée par l'employeur, ce qui est une
       *       réponse — pas un vide. L'amplitude, elle, reste sans réponse :
       *       commencer à 5 h et finir à 20 h n'est interdit par aucun texte lu.
       */
      non_fixe_par_la_loi: [
        {
          cle: 'amplitude_journaliere',
          libelle: 'Amplitude maximale de la journée de travail',
          motif:
            "L'arrêté du 24 juin 1998 fixe les modalités du repos hebdomadaire et "
            + 'le décret 98-368 la répartition, mais AUCUN texte lu ne fixe '
            + "l'amplitude. Le décret 98-368 plafonne la durée EFFECTIVE (12 h) et "
            + "laisse la répartition « à l'appréciation du chef d'entreprise » "
            + '(art. 6) : il ne dit pas à quelle heure la journée peut commencer. '
            + "Une journée qui court de 5 h à 20 h pour 8 heures de travail n'est "
            + "interdite par aucun texte LU — le produit ne l'inventera pas.",
        },
        {
          cle: 'repartition_hebdomadaire',
          libelle: 'Répartition des 40 heures sur la semaine',
          motif:
            'Même renvoi. La loi donne un volume hebdomadaire, pas un horaire. '
            + "C'est l'employeur qui le fixe (art. 141), dans ce volume.",
        },
      ],
    },
    delai: null,
    destinataires: [],
    avertissements: [
      "L'article 141 met l'affichage de la durée et de l'horaire À LA CHARGE DE "
        + "L'EMPLOYEUR, sur les lieux de travail ET à l'inspecteur du travail. "
        + "C'est une obligation qui se prouve par une trace, pas par un calcul : "
        + "le produit ne peut aujourd'hui que la RAPPELER, pas la vérifier.",
      "L'article 144 pose qu'en l'absence de texte réglementaire sur les "
        + 'équivalences, toute heure de présence au poste est heure de travail '
        + "effectif. C'est la règle de repli, et elle est favorable au salarié.",
      "Les majorations de l'article 147 sont un PLANCHER : la convention "
        + 'collective peut les élever, jamais les abaisser.',
    ],
  },

  // ── Les heures supplémentaires ───────────────────────────────────────────
  {
    cle: 'heures_supplementaires_bj',
    domaine: 'heures_supplementaires',
    libelle: 'Heures supplémentaires — contingent, plafonds et majorations',
    etat: ETAT_PAYS.PLANCHER_LEGAL,
    autorite: NATURE.LOI,
    sources: ['code_travail', 'cct_2005'],
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      regles: [
        {
          cle: 'contingent_annuel', libelle: 'Contingent annuel sans autorisation',
          valeur: 240, unite: 'heures par année civile et par salarié', article: 'art. 145',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 145', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          //  ⚠️ CE N'EST PAS UN PLAFOND. Au-delà, la loi n'interdit pas : elle
          //     exige l'autorisation préalable de l'inspecteur du travail.
          nature: 'contingent_pas_plafond',
        },
        {
          cle: 'decompte', libelle: 'Base de décompte des heures supplémentaires',
          valeur: 'hebdomadaire', article: 'art. 147',
          note:
            '« 12 % de la 41e à la 48e heure » : le décompte part de la SEMAINE. '
            + "Aucun seuil journalier de déclenchement n'est fixé par la loi.",
        },
        {
          cle: 'majoration_41_48', libelle: 'Majoration de la 41e à la 48e heure (jour)',
          valeur: 12, unite: 'pour cent minimum', article: 'art. 147',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 147', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
            { sourceKey: 'cct_2005', role: 'corroboration', article: 'art. 66', preuve: PREUVE.LU_PARTIELLEMENT, support: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/', preuveSupport: 'lecture_article_66_transcription_lue_2026_11_08', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'majoration_au_dela_48', libelle: 'Majoration au-delà de la 48e heure (jour)',
          valeur: 35, unite: 'pour cent minimum', article: 'art. 147',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 147', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
            { sourceKey: 'cct_2005', role: 'corroboration', article: 'art. 66', preuve: PREUVE.LU_PARTIELLEMENT, support: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/', preuveSupport: 'lecture_article_66_transcription_lue_2026_11_08', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'majoration_dimanche_ferie_jour', libelle: 'Majoration dimanche et jour férié (jour)',
          valeur: 50, unite: 'pour cent minimum', article: 'art. 147',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 147', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
            { sourceKey: 'cct_2005', role: 'corroboration', article: 'art. 66', preuve: PREUVE.LU_PARTIELLEMENT, support: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/', preuveSupport: 'lecture_article_66_transcription_lue_2026_11_08', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'majoration_nuit_semaine', libelle: 'Majoration de nuit en semaine',
          valeur: 50, unite: 'pour cent minimum', article: 'art. 147',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 147', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
            { sourceKey: 'cct_2005', role: 'corroboration', article: 'art. 66', preuve: PREUVE.LU_PARTIELLEMENT, support: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/', preuveSupport: 'lecture_article_66_transcription_lue_2026_11_08', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'majoration_nuit_dimanche_ferie', libelle: 'Majoration de nuit dimanche et jour férié',
          valeur: 100, unite: 'pour cent minimum', article: 'art. 147',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 147', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
            { sourceKey: 'cct_2005', role: 'corroboration', article: 'art. 66', preuve: PREUVE.LU_PARTIELLEMENT, support: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/', preuveSupport: 'lecture_article_66_transcription_lue_2026_11_08', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
      ],
      non_fixe_par_la_loi: [
        {
          cle: 'cumul_nuit_et_majoration',
          libelle: 'Cumul de la majoration de nuit avec une autre majoration',
          motif:
            'Le code ne tranche pas la combinaison « nuit + dimanche » ni « nuit + '
            + 'supplémentaire » au-delà des 100 % du dimanche de nuit. Certains droits '
            + "voisins appliquent la majoration sur le montant déjà majoré : ce n'est "
            + 'PAS écrit ici. Le produit refuse de cumuler plutôt que de deviner.',
        },
        {
          cle: 'repos_compensateur',
          libelle: 'Repos compensateur en lieu et place du paiement',
          motif:
            'Le code ne prévoit pas de repos compensateur obligatoire. Il parle de '
            + 'RÉCUPÉRATION (art. 148), qui est un autre mécanisme : les heures '
            + 'récupérées ne sont pas des heures supplémentaires.',
        },
      ],
    },
    delai: null,
    destinataires: [],
    avertissements: [
      '⚠️ Les « 15 heures par semaine » et « 75 heures par trimestre » que '
        + 'plusieurs sources citent pour le Bénin sont IVOIRIENNES (décret 96-203, '
        + 'abrogé). Le droit béninois pose 240 h/an avec autorisation au-delà.',
      "Le contingent de 240 h ne s'applique pas aux salariés employés une partie "
        + "de l'année seulement : il est réduit proportionnellement (art. 145, al. 1).",
      "La CCT 2005 recopie le plancher de l'article 147 à l'identique (art. 66) : "
        + "elle ne l'élève pas. Sans convention plus favorable, c'est ce plancher "
        + "qui s'applique.",
    ],
  },

  // ── Le travail de nuit ───────────────────────────────────────────────────
  {
    cle: 'travail_nuit_bj',
    domaine: 'travail_nuit',
    libelle: 'Travail de nuit — plage horaire et interdictions',
    etat: ETAT_PAYS.PLANCHER_LEGAL,
    autorite: NATURE.LOI,
    sources: ['code_travail'],
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      regles: [
        {
          cle: 'plage_nuit', libelle: 'Plage du travail de nuit',
          valeur: '21 h → 5 h', article: 'art. 154',
          note:
            '« Toutefois, les heures de commencement et de fin de nuit peuvent '
            + 'varier selon les saisons » : la plage est un principe, pas un '
            + 'horaire figé. Le produit ne déplace pas la borne de lui-même.',
        },
        {
          cle: 'interdiction_mineurs', libelle: 'Interdiction aux jeunes de moins de 18 ans',
          valeur: true, article: 'art. 153',
          note: 'Dérogations possibles par décret en conseil des ministres.',
        },
        {
          cle: 'repos_quotidien_jeunes', libelle: 'Repos quotidien des moins de 18 ans',
          valeur: 12, unite: 'heures consécutives', article: 'art. 155',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 155', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          note: 'comprenant la période de nuit',
        },
      ],
      non_fixe_par_la_loi: [
        {
          cle: 'contrepartie_nuit',
          libelle: 'Repos compensateur ou contrepartie en temps pour le travail de nuit',
          motif:
            'Le code béninois ne prévoit PAS de contrepartie en repos pour le travail '
            + 'de nuit des adultes : il prévoit une MAJORATION SALARIALE (art. 147). '
            + "Aucune durée maximale de nuit n'est fixée non plus. C'est une "
            + "différence avec le droit français, et le produit ne l'importe pas.",
        },
        {
          cle: 'travail_nuit_femmes',
          libelle: 'Interdiction du travail de nuit pour les femmes',
          motif:
            'Le code ne pose AUCUNE interdiction générale du travail de nuit des '
            + "femmes. L'article 168 renvoie à un arrêté conjoint la nature des "
            + 'travaux interdits « aux femmes, aux femmes enceintes et aux jeunes '
            + "gens » : cet arrêté n'a pas été lu. Le produit n'applique donc "
            + "aucune interdiction qu'il ne peut pas citer.",
        },
      ],
    },
    delai: null,
    destinataires: [],
    avertissements: [
      "La plage 21 h → 5 h est celle de l'article 154. Elle coïncide avec celle "
        + "de l'article 147 pour la majoration, mais ce sont DEUX articles : l'un "
        + "définit le travail de nuit, l'autre le paie.",
    ],
  },

  // ── Les congés payés ─────────────────────────────────────────────────────
  {
    cle: 'conges_payes_bj',
    domaine: 'conges',
    libelle: 'Congés payés annuels',
    etat: ETAT_PAYS.PLANCHER_LEGAL,
    autorite: NATURE.LOI,
    sources: ['code_travail', 'cct_2005'],
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      regles: [
        {
          cle: 'acquisition_mensuelle', libelle: 'Acquisition par mois de service effectif',
          valeur: 2, unite: 'jours ouvrables', article: 'art. 158',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 158', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          //  ⚠️ « jours ouvrables » a un sens précis ici, donné par le texte :
          //     tous les jours SAUF le repos hebdomadaire et les jours fériés.
          //     Ce n'est ni 2 jours calendaires, ni 2 jours ouvrés.
          nature: 'jours_ouvrables_definition_legale',
        },
        {
          cle: 'acquisition_annuelle', libelle: 'Droit annuel de référence',
          valeur: 24, unite: 'jours ouvrables pour 12 mois', article: 'art. 158',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 158', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'periode_reference', libelle: 'Période de référence avant jouissance',
          valeur: 1, unite: 'an de service effectif', article: 'art. 160',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 160', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'plafond_total', libelle: 'Plafond du congé exigible',
          valeur: 30, unite: 'jours ouvrables pour 12 mois', article: 'art. 158',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 158', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          note: "suppléments d'ancienneté et pour enfants compris",
        },
        {
          cle: 'prise_effective', libelle: 'Délai de prise effective',
          valeur: 12, unite: 'mois suivant la période de référence', article: 'art. 161',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 161', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'fractionnement_repos_minimum', libelle: 'Repos minimal en cas de fractionnement',
          valeur: 14, unite: 'jours consécutifs', article: 'art. 162',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 162', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          note: 'jours de repos hebdomadaire et jours fériés compris',
        },
        {
          cle: 'allocation', libelle: 'Allocation de congé',
          valeur: '1/12', unite: 'des salaires et indemnités des 12 mois précédents',
          article: 'art. 165',
          exclusions: [
            'primes de rendement',
            'indemnités de remboursement de frais professionnels',
            'indemnité de sujétion particulière versée aux expatriés',
          ],
        },
        {
          cle: 'prescription', libelle: 'Prescription du droit au congé',
          valeur: 3, unite: 'ans', article: 'art. 163',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 163', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          note: 'à compter de la cessation du travail',
        },
      ],
      /**
       * ⚠️ LES MAJORATIONS D'ANCIENNETÉ — texte verbatim, et deux corrections.
       *
       *    « augmentée à raison de deux jours ouvrables après vingt ans de
       *      service continus ou non dans la même entreprise, quatre jours
       *      après vingt-cinq ans et de six jours après trente ans »
       *
       *    Plusieurs sites annoncent 15 / 20 / 25 ans. C'est FAUX. Un calcul
       *    de solde bâti sur ces seuils accorderait deux jours dix ans trop
       *    tôt. Le texte tranche, et c'est lui qui est enregistré.
       */
      majorations_anciennete: [
        { apres_annees: 20, jours: 2, article: 'art. 158' },
        { apres_annees: 25, jours: 4, article: 'art. 158' },
        { apres_annees: 30, jours: 6, article: 'art. 158' },
      ],
      majorations_enfants: {
        article: 'art. 158',
        moins_de_21_ans: { jours_par_enfant: 2, a_partir_du: 1 },
        plus_de_21_ans: { jours_par_enfant: 2, a_partir_du: 4 },
        enfant_a_charge: "enregistré à l'état civil, moins de 15 ans",
        reduction: "réduit à un jour si le congé normal n'excède pas six jours",
      },
      jeunes: [
        { age: 'moins de 18 ans', jours: 30, article: 'art. 158', sur_demande: true },
        { age: '18 à 21 ans', jours: 24, article: 'art. 158', sur_demande: true },
      ],
      non_fixe_par_la_loi: [
        {
          cle: 'report_du_conge',
          libelle: "Report du congé non pris d'une année sur l'autre",
          motif:
            "L'article 161 dit que le congé « doit être effectivement pris dans les "
            + "douze mois suivants », et l'article 164 interdit l'indemnité "
            + "compensatrice hors rupture. Aucun texte lu ne dit que le congé non "
            + "pris est PERDU : le produit ne l'efface donc pas, il le signale.",
        },
        {
          cle: 'ordre_des_departs',
          libelle: 'Ordre et dates de départ en congé',
          motif:
            "Fixés par l'employeur selon les nécessités de service (art. 161). "
            + "La loi impose seulement d'informer le salarié 15 jours à l'avance : "
            + 'aucun texte ne fixe de tour de rôle.',
        },
      ],
    },
    delai: null,
    destinataires: [],
    avertissements: [
      "⚠️ « Jours ouvrables » n'est pas « jours ouvrés ». L'article 158 le "
        + 'définit : tous les jours sauf le repos hebdomadaire et les jours '
        + 'fériés. Compter en jours ouvrés (5 par semaine) minore le droit.',
      "L'article 159 protège jusqu'à 10 jours par an de permissions pour "
        + "événements familiaux et 15 jours d'autorisations non rémunérées : ils "
        + 'ne se déduisent PAS du congé.',
      "L'article 158 exclut du décompte les absences pour accident du travail, "
        + "maladie professionnelle, repos de couches (art. 170) et maladie "
        + 'constatée dans la limite de six mois.',
    ],
  },

  /*  🚧 ROUND 187 — LE DOMAINE QUI MANQUAIT : LE PAIEMENT DU SALAIRE.
      ⚠️ CE DOMAINE N'EXISTAIT PAS, ET C'ÉTAIT UN TROU COÛTEUX.
         Le produit savait calculer un bulletin, un taux, une retenue. Il ne
         savait pas dire QUAND la loi exige de payer — alors qu'il stocke un
         `preferred_payment_day` par salarié, à 28 par défaut. Une entreprise
         qui choisit « le 15 du mois suivant » viole l'article 222 de sept
         jours, et rien ne le lui disait.
      ⚠️ LES ARTICLES 220 À 222 SONT LUS VERBATIM dans le PDF de l'Assemblée
         nationale. Ce sont les seuls du titre 5 qui portent une OBLIGATION de
         calendrier ; le reste du titre 5 règle la détermination du salaire et
         les retenues, déjà couvertes par `retenue_sur_salaire`. */
  {
    cle: 'paiement_salaire_bj',
    domaine: 'paiement_salaire',
    libelle: 'Périodicité et délai de paiement du salaire',
    etat: ETAT_PAYS.PLANCHER_LEGAL,
    autorite: NATURE.LOI,
    sources: ['code_travail'],
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      regles: [
        {
          cle: 'periodicite_mensuelle',
          libelle: 'Périodicité maximale de paiement',
          valeur: 1,
          unite: 'mois',
          article: 'art. 221',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 221', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          //  ⚠️ Le texte dit « à intervalles réguliers ne pouvant excéder […]
          //     un mois ». Ce n'est pas « une fois par mois à date fixe » :
          //     c'est un INTERVALLE MAXIMAL. Un employeur qui paie le 2 puis le
          //     28 respecte les deux délais et viole la régularité.
          portee:
            'travailleurs rémunérés au mois — les travailleurs payés à l’heure '
            + 'relèvent de quinze jours',
          texte:
            'le salaire doit être payé à intervalles réguliers ne pouvant excéder '
            + 'quinze jours pour les travailleurs dont la rémunération est stipulée '
            + 'à l’heure, et un mois pour les travailleurs dont la rémunération est '
            + 'stipulée au mois',
        },
        {
          cle: 'periodicite_horaire',
          libelle: 'Périodicité maximale — rémunération à l’heure',
          valeur: 15,
          unite: 'jours',
          article: 'art. 221',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 221', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'delai_apres_fin_de_mois',
          libelle: 'Délai de paiement après la fin du mois travaillé',
          valeur: 8,
          unite: 'jours',
          article: 'art. 222',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 222', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          //  ⚠️ C'EST LA RÈGLE QUI A CHANGÉ LA DÉCISION DU ROUND 186.
          //     Le décalage de période de paie (« juin ne paie que les semaines
          //     finies ») reportait au mois suivant des sommes exigibles au
          //     titre de juin : sept jours de retard au minimum, un mois en
          //     pratique. L'article 222 l'interdit. Voir
          //     src/lib/rappelCloturePaie.js.
          texte:
            'Les paiements mensuels doivent être effectués au plus tard huit jours '
            + 'après la fin du mois de travail qui donne droit au salaire.',
        },
        {
          cle: 'acompte_sur_demande',
          libelle: 'Acompte à la demande du salarié, au bout de quinze jours',
          valeur: 50,
          unite: 'pour cent de la quotité mensuelle de base',
          article: 'art. 221',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 221', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          nature: 'droit_du_salarie',
          //  ⚠️ Ce n'est pas une tolérance de l'employeur : c'est un droit du
          //     salarié qui en fait la demande, et la situation doit être
          //     « apurée lors du paiement immédiatement consécutif ».
          texte:
            'Ces derniers peuvent toutefois recevoir sur leur demande, au bout de '
            + 'quinze jours, un acompte portant au plus sur la moitié de la quotité '
            + 'mensuelle de leur rémunération de base',
        },
      ],
      /*  ⚠️ CE QUE LE TEXTE NE DIT PAS, ET QU'UN ÉCRAN NE DOIT PAS INVENTER. */
      non_fixe_par_la_loi: [
        {
          cle: 'semaine_a_cheval',
          libelle: 'Le sort des heures sup d’une semaine à cheval sur deux mois',
          motif:
            "Aucun article ne le règle. L'article 147 compte à la semaine, "
            + "l'article 222 exige le paiement dans les huit jours : les deux ne "
            + 'peuvent pas être satisfaits ensemble quand une semaine traverse la '
            + 'fin du mois. Le produit retient un provisoire puis un solde, et le '
            + 'présente comme une INTERPRÉTATION (src/lib/rappelCloturePaie.js).',
        },
        {
          cle: 'date_de_paie',
          libelle: 'La date de paie dans le mois',
          motif:
            "L'article 222 fixe un DÉLAI, pas une date. Le 28 du mois travaillé, "
            + "le 5 du mois suivant : les deux sont conformes. C'est l'intervalle "
            + 'entre deux paies qui est contraint, pas le quantième.',
        },
        {
          cle: 'usages_derogatoires',
          libelle: 'Périodicités dérogatoires par usage',
          motif:
            "L'article 221 réserve des « usages établis » de périodicité "
            + 'différente, « déterminés par arrêté du ministre chargé du travail ». '
            + "Cet arrêté n'a pas été lu : le produit applique la règle générale "
            + "et ne prétend pas qu'aucune dérogation n'existe.",
        },
      ],
    },
    delai: null,
    destinataires: [],
    avertissements: [
      '⚠️ Un bulletin REMIS n’est pas un bulletin PAYÉ. Le produit distingue '
        + '`sent_at` (remise) et `paid_at` (paiement) depuis le round 155 : '
        + "c'est `paid_at` qui répond de l'article 222, pas `sent_at`.",
      '⚠️ Le délai de huit jours court après la fin du MOIS TRAVAILLÉ, pas '
        + 'après la date d’émission du bulletin. Un bulletin édité le 3 et payé '
        + 'le 20 est hors délai, même s’il a été édité dans les temps.',
      '⚠️ Une paie le 31 dans un mois qui compte 30 jours n’existe pas : le '
        + 'produit ramène le jour au dernier du mois et le DIT, il ne refuse pas '
        + 'la saisie et ne décale pas silencieusement.',
    ],
  },
]

export const OBLIGATIONS_BJ = Object.freeze([
  /*  ═══════════════════════════════════════════════════════════════════════
      🚧 ROUND 188 — LE CONTRAT DE TRAVAIL, PAR EMPLOYÉ.

      ⚠️ CE QUI EXISTAIT AVANT, ET QUI N'ÉTAIT PAS DÉFENDU.
         `contract_type`, `hire_date`, `contract_end_date` sont en base depuis
         toujours. Rien ne les confrontait à un texte. Une entreprise pouvait
         enregistrer un « CDD » sans terme, un essai de six mois sur un agent
         d'exécution, ou un temps partiel à 39 h — et le produit se taisait.

      ⚠️ LES DEUX SOURCES SE COMPLÈTENT, ET IL FAUT SAVOIR LAQUELLE PARLE.
         · La LOI 2017-05 (64 articles lus) dit QUOI : les formes de contrat,
           ce qui doit être écrit, ce que vaut un contrat verbal.
         · La CCT 2005 (art. 7 à 10 lus) dit COMBIEN : les durées d'essai.
           La loi ne les fixe pas — elle renvoie au contrat, à la convention
           collective et aux usages (art. 9).
         ⚠️ La CCT n'a AUCUN arrêté d'extension retrouvé : elle s'applique aux
           entreprises dont l'organisation patronale est signataire. La fiche
           le dit déjà (`ne_dit_pas` de la source `cct_2005`) et le redit ici.
      ═══════════════════════════════════════════════════════════════════════ */
  {
    cle: 'contrat_travail_bj',
    domaine: 'contrat_travail',
    libelle: 'Conclusion du contrat : forme, écrit obligatoire, essai, temps partiel',
    etat: ETAT_PAYS.PLANCHER_LEGAL,
    autorite: NATURE.LOI,
    sources: ['loi_2017_05', 'cct_2005'],
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      regles: [
        /*  ── 1. LA FORME ──────────────────────────────────────────────────
            ⚠️ C'EST LA RÈGLE LA PLUS MAL COMPRISE DU DROIT BÉNINOIS, et elle
               est écrite deux fois : loi 2017-05 art. 6 et CCT art. 7.
               Le contrat VERBAL est valable — et il est réputé CDI. */
        {
          cle: 'forme_contrat',
          libelle: 'Forme du contrat',
          valeur: 'verbal_ou_ecrit',
          unite: null,
          article: 'loi 2017-05, art. 6 ; CCT 2005, art. 7',
          texte:
            "L'existence du contrat de travail est constatée […] dans les formes "
            + "qu'il convient aux parties contractantes d'adopter. En l'absence "
            + "d'un écrit, la preuve peut être apportée par tout moyen.",
          portee:
            "⚠️ Un contrat VERBAL est valable, et il est réputé conclu à DURÉE "
            + 'INDÉTERMINÉE (CCT art. 7). Le produit ne doit donc jamais refuser '
            + 'un salarié « sans contrat écrit » : il doit demander le TYPE.',
        },
        {
          cle: 'ecriture_obligatoire',
          libelle: 'Cas où l’écrit est obligatoire',
          valeur: [
            'contrat à durée déterminée',
            'contrat à temps partiel',
            'période d’essai (clause du contrat)',
            'contrat d’apprentissage',
            'travailleur étranger',
            'contrat dont l’exécution est hors du lieu de résidence habituelle',
          ],
          unite: null,
          article: 'loi 2017-05, art. 8, 12, 14, 16 ; code du travail, art. 10',
          //  ⚠️ Le code du travail (art. 10) ajoute le contrat d'apprentissage,
          //     le travailleur immigré et le contrat exécuté loin du domicile.
          //     La loi 2017-05 les couvre autrement. Les deux listes sont ici.
          texte:
            'Le contrat à durée déterminée est un contrat écrit (art. 12). Le '
            + 'contrat à temps partiel doit être écrit (art. 14). La période '
            + "d'essai doit être expressément prévue par écrit dans une clause "
            + 'du contrat (art. 8).',
        },

        /*  ── 2. LES DURÉES D'ESSAI — LA CCT, PAS LA LOI ────────────────── */
        {
          cle: 'essai_occasionnel_saisonnier',
          libelle: 'Essai — travailleur occasionnel, saisonnier ou temporaire',
          valeur: 15,
          unite: 'jours',
          article: 'CCT 2005, art. 9',
          // Proposition documentaire du chantier conventions : rattachement à la
          // CCT, distinct de la notice source et sans conclure à son applicabilité.
          sourcesRegle: [{
            sourceKey: 'cct_2005', role: 'fondement_conventionnel_propose', article: 'art. 9',
            support: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/',
            preuveSupport: 'transcription_secondaire_article_9_lu_2026_11_08',
            version: 'a_verifier',
          }],
          applicabilite: 'a_etablir',
          texte: '15 jours pour les travailleurs engagés à titre occasionnel, '
            + 'saisonnier ou temporaire',
        },
        {
          cle: 'essai_execution',
          libelle: 'Essai — agent d’exécution (manœuvre, employé, ouvrier)',
          valeur: 1,
          unite: 'mois',
          article: 'CCT 2005, art. 9',
          sourcesRegle: [{
            sourceKey: 'cct_2005', role: 'fondement_conventionnel_propose', article: 'art. 9',
            support: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/',
            preuveSupport: 'transcription_secondaire_article_9_lu_2026_11_08',
            version: 'a_verifier',
          }],
          applicabilite: 'a_etablir',
          texte: '01 mois pour les agents d’exécution (manœuvres, employés ou ouvriers)',
        },
        {
          cle: 'essai_maitrise_cadre',
          libelle: 'Essai — agent de maîtrise, cadre et assimilé',
          valeur: 3,
          unite: 'mois',
          article: 'CCT 2005, art. 9',
          sourcesRegle: [{
            sourceKey: 'cct_2005', role: 'fondement_conventionnel_propose', article: 'art. 9',
            support: 'https://wageindicator.org/fr-bj/travail-au-benin/convention-collective/benin---convention-collective-generale-du-travail/',
            preuveSupport: 'transcription_secondaire_article_9_lu_2026_11_08',
            version: 'a_verifier',
          }],
          applicabilite: 'a_etablir',
          texte: '03 mois pour les agents de maîtrise, cadres et assimilés',
        },
        {
          cle: 'essai_renouvellement',
          libelle: 'Renouvellement de la période d’essai',
          valeur: { cdi: 1, cdd: 0 },
          unite: 'renouvellement(s)',
          article: 'CCT 2005, art. 9',
          //  ⚠️ C'est la règle la plus souvent violée en pratique : un CDD dont
          //     l'essai est renouvelé est un essai illégal, même court.
          texte:
            "La période d'essai n'est pas renouvelable pour le contrat à durée "
            + "déterminée. Lorsqu'il s'agit d'un contrat de travail à durée "
            + "indéterminée, cette période d'essai peut être renouvelable une "
            + 'fois au cas où la première période d’essai n’aurait pas été '
            + 'satisfaisante.',
        },
        {
          cle: 'essai_rupture',
          libelle: 'Rupture pendant l’essai',
          valeur: 'sans_preavis_ni_indemnite',
          unite: null,
          article: 'loi 2017-05, art. 10 ; CCT 2005, art. 9',
          nature: 'droit_des_deux_parties',
          texte:
            "Sauf clause particulière du contrat ou de la convention collective, "
            + "l'essai peut cesser à tout moment par la volonté de l'une des "
            + 'parties, sans préavis, ni indemnités, ni réparation.',
          //  🔴 CE N'EST PAS UN TROU DANS LA LOI : c'est le seul moment où
          //     l'une OU l'autre partie peut partir librement. Le produit ne
          //     doit pas y calculer de préavis — ni prévenir d'un « risque ».
        },

        /*  ── 3. LE TEMPS PARTIEL — LA RÈGLE QUI DÉCLENCHE TOUT ──────────── */
        {
          cle: 'temps_partiel_seuil',
          libelle: 'Seuil du temps partiel',
          valeur: 1 / 5,
          unite: 'fraction de la durée légale, AU MOINS',
          article: 'loi 2017-05, art. 14',
          sourcesRegle: [{
            sourceKey: 'loi_2017_05', role: 'fondement', article: 'art. 14',
            support: 'https://sgg.gouv.bj/doc/loi-2017-05/download',
            preuveSupport: 'controle_documentaire_rapporte_D2',
          }],
          applicabilite: 'a_etablir',
          noteRattachement: 'Le contrôle D2 rapporté relève que le texte dit « légale ou conventionnelle », alors que l’unité de cette ligne ne mentionne que « légale »; écart conservé pour revue, non corrigé ici.',
          //  🔴 LE CŒUR DU ROUND, ET LA RÉPONSE À LA QUESTION DU SEUIL.
          //     « inférieure d'un cinquième au moins à la durée légale » =
          //     au plus 32 h sur une base de 40 h (40 × 4/5), soit AU MOINS
          //     8 h en moins. ⚠️ C'est un seuil d'APPLICATION, pas un droit :
          //     un contrat de 39 h n'est pas illégal, il n'est simplement pas
          //     un temps partiel — donc le seuil de 40 h s'y applique.
          texte:
            'Le contrat de travail à temps partiel est le contrat conclu pour '
            + "une durée inférieure d'un cinquième (1/5ème) au moins à la durée "
            + 'légale ou conventionnelle de travail.',
          consequence:
            '⚠️ Un salarié à 20 h/semaine relève du temps partiel : le seuil de '
            + '40 h ne déclenche RIEN chez lui. Ses heures entre 20 h et 40 h '
            + 'sont des heures COMPLÉMENTAIRES — pas des heures supplémentaires '
            + '— et le produit ne sait pas encore les payer (voir '
            + 'non_fixe_par_la_loi).',
        },
        {
          cle: 'temps_partiel_mentions',
          libelle: 'Mentions obligatoires du contrat à temps partiel',
          valeur: [
            'qualification du travailleur',
            'éléments de la rémunération',
            'durée hebdomadaire ou mensuelle prévue',
            'répartition de la durée du travail',
          ],
          unite: null,
          article: 'loi 2017-05, art. 14',
          texte:
            'Le contrat de travail à temps partiel doit être écrit et mentionner '
            + 'notamment la qualification du travailleur, les éléments de la '
            + 'rémunération, la durée hebdomadaire ou la durée mensuelle prévue '
            + 'et la répartition de la durée du travail.',
        },
        {
          cle: 'temps_partiel_egalite',
          libelle: 'Droits du travailleur à temps partiel',
          valeur: 'proportionnels_au_temps_travaille',
          unite: null,
          article: 'loi 2017-05, art. 15',
          nature: 'droit_du_salarie',
          texte:
            'Le travailleur à temps partiel est rémunéré proportionnellement à '
            + 'son temps de travail. [Il] bénéficie des droits reconnus aux '
            + 'travailleurs à temps complet.',
        },

        /*  ── 3 bis. LES HEURES COMPLÉMENTAIRES — L'ARRÊTÉ 469 ─────────────
         *
         *  ⚠️ CE BLOC CORRIGE UNE ABSENCE, pas une imprécision. La fiche
         *     disait « la loi ne dit rien du taux ». C'était vrai de la loi et
         *     faux du droit : l'arrêté 469 du 31 décembre 2004 pose le plafond
         *     et interdit de franchir la durée légale. Ce qu'il ne dit
         *     TOUJOURS PAS, c'est le taux — et cette absence doit rester
         *     visible, sinon quelqu'un finira par l'inventer.
         */
        {
          cle: 'heures_complementaires_plafond',
          libelle: 'Plafond des heures complémentaires (temps partiel)',
          valeur: 1 / 10,
          unite: 'fraction de la durée contractuelle, AU PLUS',
          article: 'arrêté 469 du 31/12/2004, art. 5',
          // Rattachement propre à cette règle (pas hérité des sources parentes).
          // La preuve reste RESUME_SEULEMENT et l'applicabilité au cas concret
          // n'est pas déduite ici. Format de travail, sans contrat DB approuvé.
          sourcesRegle: [
            { sourceKey: 'arrete_temps_partiel_2004', role: 'fondement', article: 'art. 5', preuve: PREUVE.RESUME_SEULEMENT },
          ],
          applicabilite: 'a_etablir',
          nature: 'plafond',
          /**
           * ⚠️ POURQUOI 1/10 ET NON UN NOMBRE D'HEURES.
           *
           *    Le plafond suit le contrat : 2 h pour 20 h/semaine, 3 h pour
           *    30 h. Une entreprise qui saisirait « 4 heures » comme plafond
           *    aurait raison pour un contrat de 40 h et tort pour tous les
           *    autres. Le produit calcule, il ne stocke pas de plafond fixe.
           */
          texte:
            "Le nombre d'heures complémentaires effectuées par un travailleur "
            + "à temps partiel au cours d'une même semaine ou d'un même mois ne "
            + "peut être supérieur au dixième de la durée hebdomadaire ou "
            + 'mensuelle de travail prévue au contrat.',
          consequence:
            "Au-delà du dixième, l'employeur sort du cadre fixé par le "
            + "contrat : le salarié peut refuser ces heures, et ce refus n'est "
            + 'pas une faute (même article).',
        },
        {
          cle: 'heures_complementaires_plafond_absolu',
          libelle: 'Les heures complémentaires ne peuvent atteindre la durée légale',
          valeur: 'duree_legale',
          unite: 'mur à ne pas franchir',
          article: 'arrêté 469 du 31/12/2004, art. 5',
          // Même fondement cité, mais règle distincte; ne pas hériter de
          // l'obligation parente comme si elle prouvait chaque ligne.
          sourcesRegle: [
            { sourceKey: 'arrete_temps_partiel_2004', role: 'fondement', article: 'art. 5', preuve: PREUVE.RESUME_SEULEMENT },
          ],
          applicabilite: 'a_etablir',
          nature: 'plafond_absolu',
          /**
           * 🔴 C'EST LE PLAFOND LE PLUS GRAVE DES DEUX, et il est distinct du
           *    précédent : le dixième limite ce qu'on peut AJOUTER, celui-ci
           *    limite ce qu'on peut ATTEINDRE. Un contrat de 38 h respecte le
           *    dixième avec 3 h de plus — et franchit pourtant le mur en
           *    passant à 41 h.
           */
          texte:
            'Les heures complémentaires ne peuvent avoir pour effet de porter '
            + 'la durée du travail effectué par un travailleur au niveau de la '
            + 'durée légale du travail ou la durée fixée conventionnellement.',
          consequence:
            'La durée légale de 40 h (art. 142) est un MUR pour un temps '
            + "partiel : le dépassement n'est pas une heure supplémentaire à "
            + "payer, c'est une situation irrégulière à corriger par avenant.",
        },
        {
          cle: 'heures_complementaires_taux',
          libelle: 'Taux de majoration des heures complémentaires',
          valeur: 'non_fixe_par_la_loi',
          unite: null,
          article: 'arrêté 469 du 31/12/2004 (silence) ; CCT 2005 (silence lu)',
          nature: 'renvoi_a_la_convention',
          /**
           * ⚠️ NE JAMAIS REMPLIR CE TROU. C'est exactement le genre de case
           *    qu'une IA pressée remplit avec « 10 % et 25 % » — les taux
           *    français (code du travail français, art. L3123-29). Ils n'ont
           *    rien à faire dans une fiche béninoise.
           *
           *    En droit béninois, le taux relève de la convention collective
           *    de branche. C'est donc un paramètre d'ENTREPRISE, que le
           *    produit doit demander — jamais une règle nationale qu'il
           *    pourrait appliquer à tout le monde.
           */
          texte:
            "Ni l'arrêté 469, ni la loi 2017-05, ni la CCT 2005 que nous avons "
            + 'lue ne fixent le taux de majoration des heures complémentaires.',
          consequence:
            "Le taux est un PARAMÈTRE D'ENTREPRISE, fondé sur la convention "
            + 'collective du client. Sans ce paramètre, le produit COMPTE les '
            + "heures complémentaires et DIT qu'il ne peut pas les valoriser. "
            + 'Il ne propose aucun taux par défaut : un défaut deviendrait un '
            + 'montant payé, donc un contentieux.',
        },

        /*  ── 4. LES AUTRES FORMES ───────────────────────────────────────── */
        {
          cle: 'cdd_terme',
          libelle: 'Définition du CDD',
          valeur: 'terme_certain_ou_evenement',
          unite: null,
          article: 'loi 2017-05, art. 12',
          texte:
            'Le contrat de travail à durée déterminée est un contrat écrit '
            + 'comportant un terme certain fixé par les parties, ou un contrat '
            + "dont le terme est subordonné à un événement futur et certain dont "
            + 'la date n’est pas connue d’avance, ou est lié à la réalisation '
            + "d'un ouvrage ou d'une tâche déterminée.",
        },
        {
          cle: 'cdd_renouvellement',
          libelle: 'Renouvellement du CDD',
          valeur: 'indefini',
          unite: null,
          article: 'loi 2017-05, art. 13',
          //  🔴 CE CHIFFRE EST CONTRE-INTUITIF, ET C'EST POURQUOI IL DOIT ÊTRE
          //     ÉCRIT ICI : la loi béninoise autorise le renouvellement
          //     INDÉFINI du CDD. Un produit qui bloque au 2e ou au 3e
          //     renouvellement « pour protéger l'employeur » invente une règle.
          texte:
            'Le contrat de travail à durée déterminée peut être renouvelé '
            + 'indéfiniment. Toutefois, à partir du quatrième terme, toute '
            + 'décision de non-renouvellement est précédée d’un préavis.',
          consequence:
            '⚠️ Le produit ne doit PAS convertir un CDD en CDI au bout de N '
            + 'renouvellements : la loi ne le prévoit pas. Ce qu’elle prévoit, '
            + "c'est un préavis et une indemnité de fin de collaboration dès le "
            + 'quatrième terme non renouvelé.',
        },
        {
          cle: 'cdd_indemnite_fin',
          libelle: 'Non-renouvellement à l’initiative de l’employeur',
          valeur: 'indemnite_comme_licenciement',
          unite: null,
          article: 'loi 2017-05, art. 13',
          nature: 'droit_du_salarie',
          texte:
            "Dans le cas où le non renouvellement est à l'initiative de "
            + "l'employeur, une indemnité de fin de collaboration est accordée "
            + "à l'employé dans les mêmes conditions que l'indemnité de "
            + 'licenciement fixée au code du travail.',
        },
        {
          cle: 'cdi_definition',
          libelle: 'Définition du CDI',
          valeur: 'terme_non_fixe',
          unite: null,
          article: 'loi 2017-05, art. 11',
          texte:
            "Le contrat de travail à durée indéterminée est celui dont le terme "
            + "n'est pas fixé à l'avance et qui peut cesser à tout moment par la "
            + 'volonté de l’une des parties, sous réserve du préavis. Il peut '
            + 'être conclu à temps plein ou à temps partiel.',
        },

        /*  ── 5. LA MODIFICATION — LE DÉLAI DE RÉFLEXION ─────────────────── */
        {
          cle: 'modification_delai_reflexion',
          libelle: 'Délai de réflexion sur une modification du contrat',
          valeur: 8,
          unite: 'jours francs',
          article: 'loi 2017-05, art. 24',
          sourcesRegle: [{
            sourceKey: 'loi_2017_05', role: 'fondement', article: 'art. 24',
            support: 'https://sgg.gouv.bj/doc/loi-2017-05/download',
            preuveSupport: 'controle_documentaire_rapporte_D3',
          }],
          applicabilite: 'a_etablir',
          nature: 'droit_du_salarie',
          texte:
            'La proposition de modification doit être notifiée par écrit à '
            + "l'autre partie qui dispose d'un délai de réflexion de huit (08) "
            + 'jours francs.',
          //  ⚠️ C'est une donnée que le produit n'a JAMAIS eue : aucune trace
          //     d'une demande de modification, donc aucun moyen de vérifier que
          //     les 8 jours ont été respectés.
        },
        {
          cle: 'transfert_entreprise',
          libelle: 'Modification de la situation juridique de l’employeur',
          valeur: 'maintien_des_contrats',
          unite: null,
          article: 'loi 2017-05, art. 26',
          texte:
            "S'il survient une modification dans la situation juridique de "
            + "l'employeur, notamment par succession, reprise sous une nouvelle "
            + 'appellation, vente, fusion, acquisition, transformation de fonds, '
            + 'mise en société, ou toute autre cause, tous les contrats de '
            + 'travail en cours au jour de la modification subsistent entre le '
            + 'nouvel employeur et le personnel de l’entreprise.',
          //  ⚠️ POUR L'ÉCRAN : une fusion ne crée pas de nouveaux contrats. Le
          //     produit doit pouvoir rattacher un salarié à une nouvelle
          //     entreprise SANS réécrire sa date d'embauche — sinon il fabrique
          //     une ancienneté fausse, et donc des congés et une indemnité faux.
        },
      ],
      non_fixe_par_la_loi: [
        {
          cle: 'heures_complementaires',
          libelle: 'Le régime des heures complémentaires du temps partiel',
          motif:
            "⚠️ LE TROU LE PLUS COÛTEUX DE CE DOMAINE. La loi 2017-05 fixe ce "
            + "qu'est un temps partiel (art. 14) et que son salarié est payé "
            + 'proportionnellement (art. 15) — elle ne dit RIEN du taux de '
            + 'majoration des heures faites au-delà de la durée contractuelle '
            + "mais en deçà de 40 h. Le produit ne les calcule pas, et il ne "
            + 'doit PAS inventer un taux : il doit les compter et les SIGNALER.',
        },
        {
          cle: 'duree_essai_loi',
          libelle: 'La durée légale de la période d’essai',
          motif:
            "La loi 2017-05 (art. 9) ne fixe AUCUNE durée : elle renvoie au "
            + '"délai nécessaire pour mettre à l’épreuve le travailleur, compte '
            + "tenu de la technicité et des usages de la profession». Les durées "
            + 'ci-dessus viennent de la CCT 2005, qui n’a pas d’arrêté '
            + "d'extension retrouvé. Une entreprise non signataire n’y est pas "
            + 'soumise de la même façon : le produit doit dire d’où vient le '
            + 'chiffre, jamais l’énoncer comme « la loi ».',
        },
        {
          cle: 'contrat_apprentissage',
          libelle: 'Le contrat d’apprentissage',
          motif:
            "Le code du travail (art. 10) impose l'écrit pour l'apprentissage, "
            + 'et le produit propose « Apprentissage » dans la liste des types. '
            + "Mais le régime de l'apprentissage (durée, rémunération, rupture) "
            + "n'a pas été lu : la fiche ne le décrit pas.",
        },
        {
          cle: 'contrat_etranger',
          libelle: 'Le travailleur étranger',
          motif:
            "L'article 5 de la loi 2017-05 et l'article 16 renvoient à un DÉCRET "
            + 'pris en Conseil des ministres pour les conditions et formalités. '
            + 'Ce décret n’a pas été lu : le produit ne peut pas dire ce qu’il '
            + 'exige, seulement qu’il en existe un.',
        },
      ],
    },
    delai: null,
    destinataires: [],
    avertissements: [
      '⚠️ Un contrat VERBAL est valable et vaut CDI (CCT art. 7). Le produit '
        + 'ne doit jamais traiter « pas de contrat écrit » comme une absence de '
        + 'contrat : c’est un CDI sans écrit, pas un salarié en situation '
        + 'irrégulière.',
      '⚠️ La durée d’essai n’est pas dans la loi, elle est dans la CCT 2005. '
        + 'L’écran doit afficher la source du chiffre, pas seulement le chiffre.',
      '⚠️ Un CDD peut être renouvelé INDÉFINIMENT (art. 13). Le produit ne '
        + 'convertit rien en CDI « au bout de N renouvellements » : ce n’est pas '
        + 'une règle béninoise.',
      '⚠️ Le temps partiel n’est pas « moins de 40 h » : c’est au moins 8 h de '
        + 'moins, soit ≤ 32 h sur une base de 40 h (art. 14). Un contrat de '
        + '35 h n’est pas un temps partiel au sens de la loi.',
    ],
  },

  // ── Le registre d'employeur ───────────────────────────────────────────────
  {
    cle: 'registre_employeur_bj',
    domaine: 'registre_employeur',
    libelle: "Registre d'employeur",
    etat: ETAT_PAYS.PLANCHER_LEGAL,
    autorite: NATURE.ARRETE,
    sources: ['code_travail', 'registre_employeur_2004'],
    /**
     * ⚠️ SPÉCIFICITÉ BÉNINOISE : trois fascicules distincts.
     *    Le socle n'impose pas « trois ». Il reçoit un nombre et des libellés.
     */
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      fascicules: [
        { cle: 'contrat', libelle: 'Contrat de travail et identité du travailleur' },
        { cle: 'salaire', libelle: 'Salaire, congés, cautionnement, travail effectué' },
        { cle: 'visas', libelle: "Visas et observations de l'inspecteur du travail" },
      ],
    },
    /** Conditions d'existence : qui est concerné, à partir de quand. */
    assujettissement: {
      description: "Toute personne employant une main-d'œuvre salariée.",
      seuil_effectif: 0,
      source_seuil: 'registre_employeur_2004',
    },
    avertissements: [
      "Le contenu détaillé de chaque fascicule n'est pas confirmé : l'arrêté 470 n'a "
        + "été lu qu'en résumé NATLEX.",
    ],
  },

  // ── La déclaration sociale périodique ────────────────────────────────────
  {
    cle: 'declaration_sociale_bj',
    domaine: 'declaration_sociale',
    libelle: 'Déclaration nominative des salaires — CNSS',
    etat: ETAT_PAYS.PLANCHER_LEGAL,
    autorite: NATURE.LOI,
    sources: ['code_securite_sociale', 'cnss_listes_nominatives', 'cnss_declaration_paiement'],
    /**
     * ⚠️ C'EST ICI QUE SE JOUE L'ARCHITECTURE.
     *
     *    Le format béninois est un FICHIER TABULAIRE de 5 + 13 colonnes.
     *    Ce n'est pas une règle universelle : c'est une forme locale.
     *    Le Congo pourra déclarer un FORMULAIRE de 8 champs, et le socle
     *    n'aura pas à changer d'une ligne.
     */
    forme: {
      type: FORME_DECLARATION.FICHIER_TABULAIRE,
      separateur: ';',
      entete: [
        { colonne: 'A', cle: 'numero_employeur', libelle: "Numéro de l'employeur", type: TYPES_CHAMP.TEXTE, requis: true, source: 'employeur.cnss_employer_number' },
        { colonne: 'B', cle: 'mois', libelle: 'Mois payé', type: TYPES_CHAMP.NOMBRE, requis: true, min: 1, max: 12, source: 'periode.mois' },
        { colonne: 'C', cle: 'annee', libelle: 'Année payée', type: TYPES_CHAMP.NOMBRE, requis: true, source: 'periode.annee' },
        { colonne: 'D', cle: 'nombre_travailleurs', libelle: 'Nombre de travailleurs payés', type: TYPES_CHAMP.NOMBRE, requis: true, source: 'calcule.nombre_lignes' },
        { colonne: 'E', cle: 'masse_salariale', libelle: 'Masse salariale globale', type: TYPES_CHAMP.MONTANT, requis: true, source: 'calcule.somme_brut' },
      ],
      lignes: [
        { colonne: 'A', cle: 'ordre', libelle: "Numéro d'ordre", type: TYPES_CHAMP.NOMBRE, requis: true, source: 'calcule.ordre' },
        { colonne: 'B', cle: 'numero_assurance', libelle: "Numéro d'assurance du travailleur", type: TYPES_CHAMP.TEXTE, requis: true, source: 'salarie.cnps_number' },
        { colonne: 'C', cle: 'nom', libelle: 'Nom du travailleur', type: TYPES_CHAMP.TEXTE, requis: true, source: 'salarie.last_name' },
        { colonne: 'D', cle: 'prenoms', libelle: 'Prénoms du travailleur', type: TYPES_CHAMP.TEXTE, requis: true, source: 'salarie.first_name' },
        { colonne: 'E', cle: 'date_embauche', libelle: 'Date embauche', type: TYPES_CHAMP.DATE, requis: true, source: 'salarie.hire_date' },
        { colonne: 'F', cle: 'date_debauchage', libelle: 'Date de débauchage', type: TYPES_CHAMP.DATE, requis: false, source: 'salarie.contract_end_date' },
        { colonne: 'G', cle: 'jours_ou_heures', libelle: 'Jours ou heures travaillés', type: TYPES_CHAMP.NOMBRE, requis: true, source: 'variante.quantite' },
        { colonne: 'H', cle: 'salaire_brut', libelle: 'Salaire brut du mois', type: TYPES_CHAMP.MONTANT, requis: true, source: 'bulletin.gross_salary' },
        { colonne: 'I', cle: 'rappel_salaire', libelle: 'Rappel salaire', type: TYPES_CHAMP.MONTANT, requis: false, source: 'bulletin.rappel_salaire' },
        { colonne: 'J', cle: 'periode_rappel', libelle: 'Période de rappel', type: TYPES_CHAMP.TEXTE, requis: false, source: null },
        { colonne: 'K', cle: 'idr', libelle: 'Indemnité de départ à la retraite', type: TYPES_CHAMP.MONTANT, requis: false, source: null },
        { colonne: 'L', cle: 'indemnite_licenciement', libelle: 'Indemnité de licenciement', type: TYPES_CHAMP.MONTANT, requis: false, source: null },
        { colonne: 'M', cle: 'autres_primes', libelle: 'Autres primes et indemnités', type: TYPES_CHAMP.MONTANT, requis: false, source: 'bulletin.bonuses_total' },
      ],
      /**
       * ⚠️ SPÉCIFICITÉ BÉNINOISE : deux fichiers distincts selon la paie.
       *    Au mois → la colonne G porte des JOURS (1 à 30).
       *    À l'heure → la colonne G porte des HEURES.
       *    Les mélanger n'est pas prévu par le format.
       */
      variantes: [
        {
          cle: 'mois', libelle: 'Travailleurs payés au mois',
          colonne_quantite: 'jours_ou_heures', unite: 'jours',
          source_quantite: 'bulletin.worked_days',
        },
        {
          cle: 'heure', libelle: 'Travailleurs payés à l\'heure',
          colonne_quantite: 'jours_ou_heures', unite: 'heures',
          source_quantite: 'bulletin.worked_hours',
        },
      ],
    },
    periodicite: PERIODICITE.TRIMESTRIEL,
    /** ⚠️ Le seuil n'est pas universel : 20 salariés est une règle béninoise. */
    seuils: [
      { effectif_min: 20, periodicite: PERIODICITE.MENSUEL, source: 'cnss_declaration_paiement' },
      { effectif_min: 0, periodicite: PERIODICITE.TRIMESTRIEL, source: 'cnss_declaration_paiement' },
    ],
    destinataires: [
      { cle: 'cnss', libelle: 'Caisse nationale de sécurité sociale' },
    ],
    delai: { valeur: 15, unite: 'jours', depuis: DECLENCHEUR.PERIODE_ECOULEE },
    /** Les branches, avec leur taux CONSTATÉ et non prouvé. */
    branches: [
      { cle: 'prestations_familiales', libelle: 'Prestations familiales', taux_employeur: 9.0, taux_salarie: 0, preuve: PREUVE.NON_LU },
      { cle: 'risques_professionnels', libelle: 'Risques professionnels', taux_employeur_min: 1.0, taux_employeur_max: 4.0, taux_salarie: 0, preuve: PREUVE.NON_LU },
      { cle: 'vieillesse', libelle: 'Vieillesse', taux_employeur: 6.4, taux_salarie: 3.6, preuve: PREUVE.NON_LU },
    ],
    avertissements: [
      'Le délai de versement diverge selon les pages de la CNSS (15 jours ou le 10 du '
      + 'mois suivant) : divergence non tranchée.',
      'Les taux reposent sur trois sources secondaires concordantes. Aucun décret lu.',
    ],
  },

  // ── L'accident du travail ────────────────────────────────────────────────
  {
    cle: 'accident_travail_bj',
    domaine: 'accident_travail',
    libelle: 'Déclaration d\'accident du travail',
    etat: ETAT_PAYS.PLANCHER_LEGAL,
    autorite: NATURE.LOI,
    sources: ['code_securite_sociale'],
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      /**
       * ⚠️ La forme officielle renvoie à un arrêté (art. 59) qui n'a pas été lu.
       *    Le produit produit donc un ÉTAT DES FAITS, pas un formulaire officiel.
       */
      officiel_non_lu: true,
      champs: [
        { cle: 'survenu_le', libelle: "Date et heure de l'accident", type: TYPES_CHAMP.DATE_HEURE, requis: true },
        { cle: 'informe_le', libelle: "Date et heure de l'information de l'employeur", type: TYPES_CHAMP.DATE_HEURE, requis: true },
        { cle: 'nature', libelle: 'Nature de la lésion', type: TYPES_CHAMP.TEXTE, requis: true },
        { cle: 'circonstances', libelle: 'Circonstances', type: TYPES_CHAMP.TEXTE, requis: false },
        { cle: 'gravite', libelle: 'Gravité', type: TYPES_CHAMP.CHOIX, requis: true },
        { cle: 'arret_jours', libelle: "Durée de l'arrêt (jours)", type: TYPES_CHAMP.NOMBRE, requis: false },
      ],
    },
    /**
     * ⚠️ SPÉCIFICITÉ BÉNINOISE, ET ELLE EST DÉCISIVE :
     *    48 heures, à PARTIR DE L'INFORMATION de l'employeur — pas de l'accident.
     *    Et DEUX destinataires, pas un.
     */
    delai: { valeur: 48, unite: 'heures', depuis: DECLENCHEUR.EVENEMENT, evenement: 'information_employeur' },
    destinataires: [
      { cle: 'inspection_travail', libelle: 'Inspecteur du travail du ressort', simultane: true },
      { cle: 'cnss', libelle: 'Caisse nationale de sécurité sociale', simultane: true },
    ],
    avertissements: [
      "L'article 59 renvoie à un arrêté fixant la forme de la déclaration. Cet arrêté "
      + "n'a pas été lu : le document produit est un état des faits, pas un formulaire officiel.",
    ],
  },

  // ── Le bulletin de paie ──────────────────────────────────────────────────
  {
    cle: 'bulletin_paie_bj',
    domaine: 'bulletin_paie',
    libelle: 'Bulletin de paie individuel',
    etat: ETAT_PAYS.PROUVE,
    autorite: NATURE.ARRETE,
    sources: ['bulletin_paie_2003', 'code_travail', 'cct_2005'],
    forme: {
      //  ⚠️ L'ARRÊTÉ NE FIXE AUCUN MODÈLE, IL ÉNUMÈRE DES INDICATIONS.
      //     Une « fiche » (art. 3) dont la contexture est une LISTE : le produit
      //     peut donc produire un bulletin conforme sans reproduire un imprimé
      //     officiel, parce qu'il n'y en a pas.
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      base_legale: 'art. 224 du code du travail : la contexture est fixée par arrêté',
      /**
       * ⚠️ ON DISTINGUE LA PROVENANCE DE CHAQUE MENTION — c'est la demande du
       *    round 152 : « dire la différence quand il s'agit d'une convention ».
       *    Un bulletin peut être conforme à la convention et non à l'arrêté.
       *    L'utilisateur a le droit de savoir laquelle des deux le lui impose.
       */
      mentions: [
        // ── Les quinze indications de l'arrêté 155 (art. 3) ────────────────
        { cle: 'identite_employeur', libelle: "Nom, prénoms et adresse de l'employeur (ou timbre de l'entreprise)", autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'immatriculation_obss', libelle: "Numéro d'immatriculation de l'entreprise à l'Office Béninois de Sécurité Sociale", autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'identite_travailleur', libelle: 'Nom, prénoms, adresse et numéro matricule du travailleur', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'situation_matrimoniale', libelle: 'Situation matrimoniale du travailleur', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'date_et_periode', libelle: 'Date du paiement et période de travail correspondante', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'emploi_et_classification', libelle: 'Emploi et classification professionnelle', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'salaire_especes_et_nature', libelle: 'Salaire en espèces et, s’il y a lieu, en nature (nourri, logé, cessions art. 211)', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'primes', libelle: 'Primes', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'indemnites', libelle: 'Indemnités', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'heures_supplementaires', libelle: 'Heures supplémentaires', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'avance_sur_salaire', libelle: 'Avance sur salaire', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'retenues_cessions_saisies', libelle: 'Retenues pour cessions ou saisies-arrêts', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'ipts', libelle: "Retenue d'Impôt Progressif sur les Traitements et Salaires (IPTS)", autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'cotisation_sociale', libelle: 'Retenue de cotisation sociale à verser à la caisse de sécurité sociale', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },
        { cle: 'remuneration_nette', libelle: 'Total de la rémunération nette', autorite: NATURE.ARRETE, source: 'bulletin_paie_2003', article: 'art. 3' },

        // ── Ce que la CONVENTION ajoute, et qui ne vient pas de l'arrêté ───
        {
          cle: 'elements_remuneration', libelle: 'Détail des éléments de rémunération',
          autorite: NATURE.CONVENTION, source: 'cct_2005', article: 'art. 63',
          note: 'plus détaillé que « primes » et « indemnités » de l’arrêté',
        },
        {
          cle: 'categorie_professionnelle', libelle: 'Catégorie professionnelle',
          autorite: NATURE.CONVENTION, source: 'cct_2005', article: 'art. 63',
          note: 'l’arrêté dit « classification professionnelle » : recouvrement partiel',
        },
        {
          cle: 'nature_emploi', libelle: "Nature exacte de l'emploi occupé",
          autorite: NATURE.CONVENTION, source: 'cct_2005', article: 'art. 63',
        },
        {
          cle: 'mode_reglement_heures_sup',
          libelle: 'Heures supplémentaires et leur mode de règlement',
          autorite: NATURE.CONVENTION, source: 'cct_2005', article: 'art. 66',
          note: 'l’arrêté exige le montant, la convention exige le MODE',
        },
      ],
      formalites: [
        {
          cle: 'emargement',
          libelle: 'Le bulletin est émargé par le travailleur à chaque paie',
          article: 'arrêté 155, art. 4',
          //  ⚠️ Ce n'est pas une mention, c'est un GESTE. Le produit doit
          //     pouvoir prouver l'émargement, sinon l'article 226 renverse la
          //     charge de la preuve du paiement contre l'employeur.
          nature: 'acte_a_tracer',
        },
        {
          cle: 'sanction',
          libelle: "L'infraction est punie des peines de l'article 298 du code du travail",
          article: 'arrêté 155, art. 5',
        },
      ],
    },
    jurisprudence: [
      {
        cle: 'acceptation_du_bulletin',
        //  ⚠️ C'est une LOI, pas une jurisprudence — mais elle vit ici parce
        //     qu'elle gouverne ce que le salarié peut opposer au bulletin.
        reference: 'Article 226 du code du travail',
        portee:
          "L'acceptation SANS PROTESTATION NI RÉSERVE d'un bulletin de paie ne "
          + 'vaut pas renonciation au salaire, aux indemnités et accessoires dus. '
          + 'Elle ne suspend pas la prescription et n’empêche pas la révision du '
          + 'compte de salaire.',
        charge_de_la_preuve:
          "En cas de contestation, le NON-PAIEMENT est présumé de manière "
          + 'IRRÉFRAGABLE si l’employeur ne peut produire ni le registre de '
          + 'paiement émargé, ni le double du bulletin émargé. Un bulletin non '
          + 'émargé ne prouve donc pas le paiement.',
      },
    ],
    avertissements: [
      "⚠️ « Conforme à l'arrêté » ne veut pas dire « conforme à la convention ». "
        + "Quinze indications viennent de l'arrêté 155 du 12 juin 2003 ; quatre "
        + 'viennent de la CCT 2005 et sont PLUS exigeantes sur le détail. Un '
        + "bulletin peut satisfaire l'un et pas l'autre.",
      "L'arrêté ne fixe AUCUN modèle graphique : il énumère des indications. Le "
        + "produit ne peut donc pas dire qu'il « reproduit l'imprimé officiel » — "
        + 'il n’en existe pas.',
      "L'arrêté suppose un support PAPIER émargé (art. 4). Rien n'est prévu pour "
        + 'la remise dématérialisée : un bulletin PDF sans traçabilité de '
        + "l'émargement laisse l'employeur sans preuve au sens de l'article 226.",
      "⚠️ La « situation matrimoniale » est exigée par l'arrêté. Elle n'a rien à "
        + 'voir avec le GENRE ni avec une grossesse : aucune donnée de santé ne '
        + 'doit figurer sur un bulletin de paie.',
      "Aucun arrêté d'extension de la CCT 2005 n'a été trouvé : ses mentions "
        + "s'imposent aux entreprises dans son champ, pas à toutes.",
    ],
  },

  // ── Les jeunes travailleurs ──────────────────────────────────────────────
  {
    cle: 'jeunes_travailleurs_bj',
    domaine: 'jeunes_travailleurs',
    libelle: 'Protection des jeunes travailleurs de moins de 18 ans',
    etat: ETAT_PAYS.PLANCHER_LEGAL,
    autorite: NATURE.LOI,
    sources: ['code_travail'],
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      regles: [
        { cle: 'nuit_interdite', libelle: 'Travail de nuit interdit', seuil_age: 18, article: 'art. 153' },
        {
          cle: 'repos_minimum', libelle: 'Repos quotidien minimum', valeur: 12,
          unite: 'heures', article: 'art. 155',
          sourcesRegle: [{
            sourceKey: 'code_travail', role: 'fondement', article: 'art. 155', preuve: PREUVE.LU,
            support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf',
            preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire',
          }],
          applicabilite: 'a_etablir',
        },
      ],
    },
    /** ⚠️ Pas de délai : ce sont des règles de calcul, pas des échéances. */
    delai: null,
    destinataires: [],
    avertissements: [
      'Aucune durée maximale journalière pour les jeunes : le code renvoie à des '
      + "décrets (art. 142) qui n'ont pas été lus.",
    ],
  },

  // ── Les femmes enceintes et allaitantes ───────────────────────────────────
  {
    cle: 'femmes_enceintes_bj',
    domaine: 'femmes_enceintes',
    libelle: 'Protection des femmes enceintes et allaitantes',
    etat: ETAT_PAYS.PLANCHER_LEGAL,
    autorite: NATURE.LOI,
    //  ⚠️ L'ARRÊTÉ DE 2021, PAS CELUI DE 2000. Le premier est abrogé (art. 24) ;
    //     c'est le seul des deux qui soit du droit en vigueur. Citer 2000 ferait
    //     interdire à une femme un travail que la loi l'autorise depuis 2021.
    sources: ['code_travail', 'arrete_travaux_interdits_2021'],
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      regles: [
        {
          cle: 'conges_maternite_avant', libelle: 'Congé avant la date présumée',
          valeur: 6, unite: 'semaines', article: 'art. 170',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 170', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          //  ⚠️ « commence obligatoirement » : ce n'est pas un droit que la
          //     salariée prend quand elle veut, c'est une date imposée.
          nature: 'obligatoire_pour_la_salariee',
        },
        {
          cle: 'conges_maternite_apres', libelle: 'Congé après l’accouchement',
          valeur: 8, unite: 'semaines', article: 'art. 170',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 170', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'conges_maternite_total', libelle: 'Durée totale du congé de maternité',
          valeur: 14, unite: 'semaines', article: 'art. 170',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 170', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          //  ⚠️ Le total n'est pas seulement 6 + 8 : le texte prévoit que si
          //     l'accouchement survient avant la date présumée, le repos est
          //     prorogé jusqu'à 14 semaines ACCOMPLIES. Ce cas est écrit plus bas.
          nature: 'plancher_absolu_quel_que_soit_le_calendrier',
        },
        {
          cle: 'conge_prenatal_si_accouchement_tardif', libelle: 'Reprise après un accouchement tardif',
          valeur: 8, unite: 'semaines après l’accouchement', article: 'art. 170',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 170', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          note:
            "si l'accouchement a lieu APRÈS la date présumée, la salariée ne reprend "
            + 'son travail qu’après huit semaines suivant l’accouchement — même si '
            + 'elle a déjà pris plus de six semaines avant',
        },
        {
          cle: 'prorogation', libelle: 'Prorogation pour maladie constatée',
          valeur: 4, unite: 'semaines', article: 'art. 170',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 170', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          condition:
            'maladie dûment constatée résultant soit de la grossesse, soit des couches',
          cumul_avec_total: false,
        },
        {
          cle: 'salaire_pendant_le_conge', libelle: 'Salaire pendant le congé',
          valeur: 'totalité', unite: 'du salaire perçu au moment de la suspension du travail',
          article: 'art. 170',
          //  ⚠️ À NE PAS IMPUTER AU SEUL EMPLOYEUR : le texte précise que le
          //     paiement s'effectue « selon les modalités en vigueur à la caisse
          //     de sécurité sociale ». Le produit ne peut pas facturer la totalité
          //     au bulletin sans dire que la CNSS intervient.
          modalite: 'selon les modalités en vigueur à la caisse de sécurité sociale',
          avantages_maintenus: 'soins gratuits et prestations en nature',
        },
        {
          cle: 'rupture_sans_preavis', libelle: 'Droit de rompre sans préavis',
          valeur: 'sans préavis',
          unite: 'sans indemnité de rupture (art. 55) et sans dommages et intérêts',
          article: 'art. 170',
          condition: 'état de grossesse constaté médicalement',
          beneficiaire: 'la salariée',
        },
        {
          cle: 'licenciement_interdit_motif', libelle: 'Licenciement interdit hors deux cas',
          valeur: 'interdiction',
          unite:
            'sauf faute lourde NON LIÉE à la grossesse, ou impossibilité de maintenir le contrat',
          article: 'art. 171',
          //  ⚠️ « non liée à la grossesse » n'est pas une formule de style : une
          //     faute lourde causée PAR la grossesse (absences pour examens,
          //     fatigue) ne justifie pas le licenciement.
          precision: 'la faute lourde doit être ÉTRANGÈRE à la grossesse',
        },
        {
          cle: 'delai_justification_grossesse', libelle: 'Délai pour justifier de son état',
          valeur: 15, unite: 'jours', article: 'art. 171',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 171', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          condition: 'licenciement prononcé dans l’ignorance de la grossesse',
          effet: 'licenciement annulé, sauf si l’un des deux motifs ci-dessus le fonde',
        },
        {
          cle: 'licenciement_interdit_pendant_suspension',
          libelle: 'Licenciement interdit pendant les périodes de suspension',
          valeur: 'interdiction absolue', unite: 'périodes de suspension des alinéas 2 et 3 de l’art. 170',
          article: 'art. 171',
        },
        {
          cle: 'preavis_suspendu', libelle: 'Sort du préavis en cours',
          valeur: 'suspendu', unite: 'pendant les périodes de suspension du contrat',
          article: 'art. 171',
          condition: 'licenciement notifié antérieurement',
        },
        {
          cle: 'dommages_interets_minimum', libelle: 'Indemnité minimale pour licenciement irrégulier',
          valeur: 12, unite: 'mois de salaire, au minimum', article: 'art. 172',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 172', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          cumul:
            'sans préjudice des autres indemnités ou dommages et intérêts dus pour la rupture',
        },
        {
          cle: 'allaitement_duree', libelle: 'Repos pour allaitement',
          valeur: 1, unite: 'heure par journée de travail, au maximum', article: 'art. 173',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 173', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'allaitement_periode', libelle: 'Période pendant laquelle l’allaitement est dû',
          valeur: 15, unite: 'mois à compter de la reprise du travail', article: 'art. 173',
          sourcesRegle: [
            { sourceKey: 'code_travail', role: 'fondement', article: 'art. 173', preuve: PREUVE.LU, support: 'https://assemblee-nationale.bj/wp-content/uploads/2020/03/code-du-travail.pdf', preuveSupport: 'lecture_article_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
        },
        {
          cle: 'rupture_pendant_allaitement', libelle: 'Droit de quitter l’entreprise sans préavis',
          valeur: 'sans préavis',
          unite: 'sans indemnité de rupture',
          article: 'art. 173',
          condition: 'pendant la période de quinze mois suivant la reprise',
          beneficiaire: 'la mère',
        },
      ],
      non_fixe_par_la_loi: [
        {
          cle: 'travaux_interdits',
          libelle: 'Nature des travaux interdits aux femmes enceintes',
          motif:
            "L'article 168 renvoie à un arrêté du ministre chargé de la santé, pris "
            + "après avis du conseil national du travail, le soin de fixer « la nature "
            + "des travaux et les catégories d'entreprises interdites aux femmes, aux "
            + "femmes enceintes et aux jeunes gens ». Cet arrêté n'a PAS été lu : le "
            + 'produit sait qu’une liste existe, il ne peut pas la citer.',
        },
        {
          cle: 'report_du_conge_de_maternite',
          libelle: 'Report du congé de maternité',
          motif:
            "Aucun article lu ne prévoit de report du congé de maternité d'une année "
            + "sur l'autre. Le texte impose un calendrier (six semaines avant, huit "
            + 'après) : il ne laisse pas de choix de dates à négocier.',
        },
        {
          cle: 'visite_medicale_obligatoire',
          libelle: 'Périodicité des examens médicaux de la femme enceinte',
          motif:
            "L'article 170 exige une « constatation médicale » mais ne fixe ni la "
            + 'périodicité des examens ni leur nombre. Le produit ne peut donc pas '
            + 'réclamer un justificatif à date fixe.',
        },
      ],
    },
    /**
     * ⚠️ LA JURISPRUDENCE N'EST PAS UNE SOURCE, ET C'EST UNE DÉCISION.
     *
     *    `sources` FONDE l'obligation : il y faut un texte qui l'impose. Un
     *    arrêt dit comment un texte s'applique, il ne crée pas l'obligation.
     *    Le mettre dans `sources` lui donnerait un RANG dans `AUTORITE`, et une
     *    obligation pourrait alors être « prouvée » par une décision de
     *    justice — ce qui est faux. Elle vit donc ici, avec sa portée exacte.
     */
    /**
     * ⚠️ LE GENRE N'EST PAS UNE DONNÉE DE CONFORT : C'EST UNE CONDITION
     *    D'APPLICATION DE CETTE OBLIGATION, ET LE CODE LE DIT.
     *
     *    L'article 4 interdit à l'employeur de prendre en compte « le sexe »
     *    pour décider de l'embauchage, de la répartition du travail, de la
     *    rémunération ou de la rupture — SAUF « les dispositions expresses du
     *    présent code, ou de tout texte de nature législative ou réglementaire
     *    PROTÉGEANT LES FEMMES ET LES ENFANTS ».
     *
     *    L'obligation de maternité est exactement dans cette exception. Le
     *    produit ne peut donc pas l'appliquer sans savoir de qui il parle :
     *    · sans le genre, il ne sait pas si l'article 170 s'applique ;
     *    · avec un genre deviné, il applique une protection au hasard ;
     *    · appliqué à un homme, il produit une erreur de droit.
     *
     *    Et la réciproque compte : l'arrêté du 7 novembre 2000 fixe des
     *    charges maximales DIFFÉRENTES par sexe (art. 4) et interdit certains
     *    travaux à toutes les femmes (art. 5). Ces règles-là n'ont de sens que
     *    si le sexe est connu — et elles sont elles-mêmes une exception
     *    autorisée par l'article 4.
     */
    condition_application: [
      {
        cle: 'genre',
        libelle: 'Genre du salarié',
        obligatoire: true,
        source: 'code_travail',
        article: 'art. 4',
        motif:
          "L'article 4 du code interdit de prendre en compte le sexe, SAUF pour "
          + 'les textes protégeant les femmes. Le congé de maternité (art. 170), '
          + "l'interdiction de licenciement (art. 171) et l'allaitement (art. 173) "
          + "sont de ceux-là : ils ne s'appliquent qu'à une salariée.",
        sans_donnee:
          "Sans le genre, AUCUNE règle de cette obligation n'est applicable. Le "
          + 'produit ne suppose pas « femme par défaut » : il le dit.',
        donnee_sensible: false,
        //  ⚠️ LE GENRE N'EST PAS UNE DONNÉE DE SANTÉ, et les confondre serait
        //     une faute. La GROSSESSE en est une. Le genre se demande ; la
        //     grossesse ne se stocke pas sans décision explicite.
      },
      {
        cle: 'grossesse',
        libelle: 'État de grossesse',
        obligatoire: false,
        source: null,
        article: null,
        motif:
          "Aucun texte lu n'impose à la salariée de DÉCLARER sa grossesse à son "
          + "employeur. L'article 170 exige une « constatation médicale », pas une "
          + 'déclaration à l\'employeur ; l\'article 171 protège même la salariée '
          + 'dont la grossesse est ignorée (délai de quinze jours pour justifier).',
        sans_donnee:
          "Sans déclaration, la protection de l'article 171 joue quand même : "
          + 'c\'est l\'employeur qui supporte le risque de ne pas savoir. Le '
          + 'produit ne peut donc PAS exiger cette donnée — il peut seulement '
          + 'l\'exploiter si elle est déclarée volontairement.',
        donnee_sensible: true,
        traitement:
          "Donnée de SANTÉ. Son stockage n'est pas tranché : tant qu'il ne l'est "
          + 'pas, le produit décrit le droit sans le contrôler. C\'est un choix de '
          + 'conception, pas un oubli.',
      },
    ],
    jurisprudence: [
      {
        cle: 'protection_maternite_1993',
        reference: "Cour d'appel de Cotonou, 11 mars 1993, « Protection de la maternité »",
        portee:
          "La salariée enceinte DONT L'ÉTAT EST CONNU de l'employeur ne peut pas "
          + 'être licenciée en raison des absences fréquentes liées à sa grossesse. '
          + 'La protection joue donc AVANT le congé de maternité, pendant la '
          + 'grossesse : les malaises et absences des débuts ne sont pas un motif.',
        limite:
          "L'arrêt juge un licenciement de 1989 sous le code de 1983 (loi 83-002). "
          + 'Le principe demeure ; les articles qu\'il cite ne sont pas ceux de la '
          + 'fiche.',
        ne_chiffre_pas:
          'Aucun montant : la Cour confirme le caractère abusif, elle ne fixe pas '
          + "de dommages et intérêts. Le plancher de douze mois vient de l'article "
          + '172, pas de cet arrêt.',
      },
    ],
    //  ⚠️ PAS DE DÉLAI ICI, ET C'EST VOLONTAIRE. Un congé de maternité n'est pas
    //     une déclaration à déposer : il n'a ni destinataire ni échéance
    //     administrative. Lui coller un délai de 15 jours (celui de la
    //     justification de grossesse) ferait croire à une formalité.
    delai: null,
    destinataires: [],
    avertissements: [
      "L'article 170 prévoit 14 semaines au total, mais le congé n'est pas "
        + "« six avant, huit après » dans tous les cas : si l'accouchement survient "
        + 'avant la date présumée, le repos est prorogé jusqu’à 14 semaines '
        + 'accomplies ; s’il survient après, la reprise n’a lieu qu’après huit '
        + 'semaines suivant l’accouchement. Un calcul qui fait toujours 6 + 8 se '
        + 'trompe dans les deux cas.',
      "La « totalité du salaire » pendant le congé est versée « selon les "
        + 'modalités en vigueur à la caisse de sécurité sociale » (art. 170) : la '
        + "part respective de l'employeur et de la CNSS n'est PAS lue. Le bulletin "
        + 'ne doit pas présenter la totalité comme une charge de l’employeur.',
      "La prorogation de quatre semaines (art. 170) exige une maladie CONSTATÉE "
        + 'liée à la grossesse ou aux couches. Elle ne se confond pas avec un congé '
        + 'maladie ordinaire, qui court selon ses propres règles.',
      "La nature des travaux interdits est renvoyée à un arrêté (art. 168) dont le "
        + "contenu n'a PAS été lu : le produit ne peut pas affirmer qu'une tâche "
        + 'précise est interdite à une femme enceinte.',
      "L'article 171 n'interdit pas tout licenciement : la faute lourde ÉTRANGÈRE "
        + 'à la grossesse et l’impossibilité de maintenir le contrat restent des '
        + 'motifs. Présenter la protection comme absolue exposerait à une '
        + 'requalification.',
      "En-Check n'enregistre pas l'état de grossesse, et c'est un choix à trancher : "
        + "ces règles ne peuvent pas être APPLIQUÉES sans cette donnée, qui est une "
        + 'donnée de santé. Tant que ce choix n’est pas fait, l’obligation décrit '
        + 'le droit sans le contrôler.',
    ],
  },

  // ── Les retenues sur salaire (saisie, cession) ───────────────────────────
  {
    cle: 'retenue_sur_salaire_bj',
    domaine: 'retenue_sur_salaire',
    libelle: 'Retenues sur salaire : saisie et cession de rémunération',
    /**
     * ⚠️ `A_CONFIRMER`, ET PAS `PROUVE`. Le texte qui donne la PROCÉDURE est
     *    lu (OHADA) ; celui qui donne le MONTANT ne l'est pas (décret béninois).
     *    Déclarer `PROUVE` ici ferait croire qu'En-Check sait calculer une
     *    quotité saisissable. Il ne le sait pas.
     */
    etat: ETAT_PAYS.A_CONFIRMER,
    autorite: NATURE.SUPRANATIONAL,
    sources: ['aupsrve_2023', 'aupcap_2015'],
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      regles: [
        {
          cle: 'procedure_saisie',
          libelle: "Condition de la saisie sur rémunération",
          valeur: 'tentative de conciliation préalable',
          article: 'AUPSRVE art. 174',
          portee:
            "quelle que soit la somme due, et quel que soit l'employeur : "
            + "aucune saisie sur salaire n'est régulière sans cette tentative.",
        },
        {
          cle: 'obligation_de_l_employeur',
          libelle: "Ce que l'employeur doit faire, comme tiers saisi",
          valeur: 'versement mensuel au greffe + note de versement',
          article: 'AUPSRVE art. 188',
          portee:
            "le versement ne peut excéder la portion saisissable, et une note "
            + 'accompagne chaque versement.',
        },
        {
          cle: 'quotite_saisissable',
          libelle: 'Fraction saisissable de la rémunération',
          valeur: 'fixée par décret pris en conseil des ministres',
          article: 'code du travail, art. 218',
          /**
           * ⚠️ C'EST LE TROU, ET IL FAUT LE DIRE AVEC PRÉCISION.
           *
           *    Le code béninois (art. 218) et l'OHADA (art. 174) renvoient tous
           *    les deux au même endroit : un décret national. Ce décret n'a pas
           *    été lu. Le produit ne peut donc pas calculer la retenue — il
           *    peut seulement vérifier que la procédure a été suivie.
           */
          valeur_inconnue: true,
          ce_qui_manque:
            "Le décret pris en conseil des ministres après avis du Conseil "
            + "national du travail, qui fixe les portions de salaire soumises à "
            + "prélèvements et les taux (code du travail, art. 218).",
        },
        {
          cle: 'super_privilege',
          libelle: 'Créance de salaire en cas de procédure collective',
          valeur: 'super-privilège, plafonné à la fraction insaisissable',
          article: 'AUPCAP art. 96, 166, 167',
          portee:
            "paiement par le syndic dans les dix jours de l'ouverture, avant "
            + 'les créanciers hypothécaires et chirographaires.',
        },
      ],
    },
    avertissements: [
      "Le MONTANT de la quotité saisissable béninoise n'est pas connu : le "
        + "décret auquel renvoie l'article 218 du code du travail n'a pas été "
        + 'lu. En-Check vérifie la procédure, jamais le montant retenu.',
      "L'OHADA ne fixe aucun taux de saisie : elle renvoie expressément aux "
        + 'lois de chaque État. Citer un pourcentage « OHADA » serait faux.',
      "Le super-privilège de l'AUPCAP est lui aussi plafonné par la fraction "
        + 'insaisissable nationale : sans le décret, son montant reste inconnu '
        + '— mais son RANG, lui, est certain.',
      "Une saisie sur salaire n'est pas une sanction disciplinaire : la "
        + "confondre avec une retenue pour faute expose à un rappel de salaire.",
    ],
  },

  // ── La rupture du contrat ────────────────────────────────────────────────
  {
    cle: 'rupture_contrat_bj',
    domaine: 'rupture_contrat',
    libelle: 'Licenciement, démission et fin de contrat à durée déterminée',
    etat: ETAT_PAYS.PROUVE,
    autorite: NATURE.LOI,
    sources: ['loi_2017_05'],
    /**
     * ⚠️ CE DOMAINE N'EXISTAIT PAS, ET C'ÉTAIT LE TROU LE PLUS COÛTEUX.
     *
     *    Le produit gère des embauches et des fins de contrat. Il savait quel
     *    préavis appliquer (code du travail, art. 53) mais pas QUAND un
     *    licenciement est régulier, ni COMBIEN coûte un licenciement abusif.
     *    La loi 2017-05 le dit, avec des planchers et des plafonds.
     *
     *    ⚠️ Le montant de l'indemnité n'est PAS calculé par En-Check : il est
     *    fixé par le juge entre trois et neuf mois. Le produit affiche la
     *    FOURCHETTE et le salaire de référence, jamais un montant unique.
     */
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      regles: [
        {
          cle: 'motif_legitime',
          libelle: 'Condition de fond du licenciement',
          valeur: 'motif légitime, notifié par écrit et motivé',
          article: 'loi 2017-05, art. 28',
          portee:
            "trois actes dans cet ordre : entendre le travailleur, notifier par "
            + 'écrit, indiquer le motif. Seul le licenciement collectif pour '
            + 'motif économique échappe à l\'entretien préalable.',
        },
        {
          cle: 'indemnite_irregulier_forme',
          libelle: 'Licenciement motivé mais irrégulier en la forme',
          valeur: 2, unite: 'mois de salaire brut, au maximum',
          article: 'loi 2017-05, art. 29',
          sourcesRegle: [{
            sourceKey: 'loi_2017_05', role: 'fondement', article: 'art. 29',
            support: 'https://sgg.gouv.bj/doc/loi-2017-05/download',
            preuveSupport: 'controle_documentaire_rapporte_D4',
          }],
          applicabilite: 'a_etablir',
          condition: 'à compter de un an de travail effectif',
          /**
           * ⚠️ CE N'EST PAS UNE INDEMNITÉ AUTOMATIQUE, ET LE DIRE COMPTE.
           *    En dessous d'un an d'ancienneté, elle n'est PAS due. Un produit
           *    qui la calculerait pour tout le monde créerait un droit qui
           *    n'existe pas.
           */
          minimum_anciennete_mois: 12,
        },
        {
          cle: 'indemnite_licenciement_abusif',
          libelle: 'Licenciement abusif',
          valeur_min: 3, valeur_max: 9, unite: 'mois de salaire brut',
          article: 'loi 2017-05, art. 30 et 31',
          assiette: 'salaire mensuel brut moyen des douze derniers mois',
          charge_de_la_preuve: 'employeur',
          /**
           * ⚠️ LE PLANCHER DE TROIS MOIS EST UN MINIMUM JUDICIAIRE.
           *    Il ne se confond ni avec l'indemnité de préavis, ni avec
           *    l'indemnité de licenciement : les trois se cumulent.
           */
          cumulable_avec: 'préavis et indemnité de licenciement',
        },
        {
          cle: 'delai_de_reflexion_modification',
          libelle: 'Modification du contrat de travail',
          valeur: 8, unite: 'jours francs',
          article: 'loi 2017-05, art. 24',
          sourcesRegle: [{
            sourceKey: 'loi_2017_05', role: 'fondement', article: 'art. 24',
            support: 'https://sgg.gouv.bj/doc/loi-2017-05/download',
            preuveSupport: 'controle_documentaire_rapporte_D3',
          }],
          applicabilite: 'a_etablir',
          portee:
            'la proposition est notifiée par écrit ; le refus du travailleur '
            + 'ne peut pas être présumé.',
        },
        {
          cle: 'renouvellement_cdd',
          libelle: 'Renouvellement du contrat à durée déterminée',
          valeur: 'illimité, avec préavis au quatrième terme',
          article: 'loi 2017-05, art. 13',
          /**
           * ⚠️ CONTRADICTION RÉELLE ENTRE DEUX TEXTES LUS, ET IL FAUT LA VOIR.
           *
           *    Code du travail, art. 13 : « ne peut excéder deux ans
           *    renouvelables une fois ». Loi 2017-05, art. 13 : « peut être
           *    renouvelé indéfiniment ». Dix-neuf ans les séparent, et
           *    l'article 64 de la loi abroge les dispositions antérieures
           *    contraires.
           *
           *    ⚠️ Le produit n'arbitre pas à la place du juge : il n'applique
           *       AUCUNE des deux limites. Il ne dira jamais « ce 4e
           *       renouvellement est irrégulier » — il ne peut pas le savoir
           *       sans le texte d'application, et le texte de 1998 est
           *       contredit par un texte postérieur.
           */
          contradiction: {
            avec: 'code du travail, art. 13 (deux ans renouvelables une fois)',
            tranchee_par: 'la date — la loi de 2017 est postérieure et abroge '
              + 'les dispositions antérieures contraires (art. 64)',
            position_du_produit: 'aucune limite de renouvellement appliquée',
          },
        },
        {
          cle: 'fermeture_entreprise',
          libelle: "Fermeture de l'entreprise",
          valeur: 'ne dispense ni du préavis ni de l\'indemnité',
          article: 'loi 2017-05, art. 34',
          exception: 'force majeure',
        },
      ],
    },
    avertissements: [
      "Le préavis, lui, reste fixé par l'article 53 du code du travail (15 "
        + 'jours, un mois, trois mois) : la loi 2017-05 en organise le point de '
        + 'départ, pas la durée.',
      "L'indemnité pour irrégularité de forme n'est due qu'à partir d'un an "
        + "d'ancienneté : la calculer avant serait créer un droit inexistant.",
      "Le montant de la réparation pour licenciement abusif est judiciaire : "
        + 'En-Check affiche la fourchette légale, jamais un montant décidé.',
      'Un licenciement irrégulier en la forme ne peut PAS être qualifié '
        + "d'abusif (art. 29) : les deux régimes ne se cumulent pas.",
    ],
  },

  // ── La représentation syndicale ──────────────────────────────────────────
  {
    cle: 'representation_syndicale_bj',
    domaine: 'representation_syndicale',
    libelle: 'Représentativité des organisations syndicales',
    etat: ETAT_PAYS.PROUVE,
    autorite: NATURE.DECRET,
    sources: ['decret_2020_458_syndicats'],
    forme: {
      type: FORME_DECLARATION.DOCUMENT_LIBRE,
      regles: [
        {
          cle: 'seuil_representativite',
          libelle: 'Seuil de représentativité',
          valeur: 20, unite: '% des suffrages exprimés',
          article: 'décret 2020-458, art. 5',
          sourcesRegle: [
            { sourceKey: 'decret_2020_458_syndicats', role: 'fondement', article: 'art. 5', preuve: PREUVE.LU, support: 'https://sgg.gouv.bj/doc/decret-2020-458/download', preuveSupport: 'lecture_integrale_declaree_dans_la_fiche', statutAttribution: 'candidat_documentaire' },
          ],
          applicabilite: 'a_etablir',
          portee:
            "s'applique au syndicat de base comme aux centrales et "
            + 'confédérations.',
          assiette: 'élections professionnelles, liste des travailleurs déclarés',
        },
        {
          cle: 'syndicat_majoritaire',
          libelle: 'Syndicat majoritaire',
          valeur: 'le plus grand nombre de voix des votants',
          article: 'décret 2020-458, art. 6',
        },
        {
          cle: 'separation_des_secteurs',
          libelle: 'Mesure de la représentativité',
          valeur: 'secteurs public et privé mesurés séparément',
          article: 'décret 2020-458, art. 7',
          portee: 'le secteur para-public ou mixte est assimilé au privé.',
        },
        {
          cle: 'appui_financier',
          libelle: "Appui financier de l'État ou de l'entreprise",
          valeur: 'réservé aux organisations représentatives',
          article: 'décret 2020-458, art. 11',
        },
      ],
    },
    avertissements: [
      '« Majoritaire » et « représentatif » ne sont pas synonymes : un syndicat '
        + 'peut être représentatif à 20 % et minoritaire.',
      'La liste des organisations représentatives est constatée par arrêté du '
        + "ministre du Travail (art. 10) : c'est cet arrêté qui fait foi, pas "
        + 'le résultat brut du scrutin.',
    ],
  },

  ...OBLIGATIONS_CONDITIONS_BJ,
])


/** La fiche complète. C'est cet objet que le socle consomme. */
export const FICHE_BJ = Object.freeze({
  joursFeries: CALENDRIER_BJ,
  ...BJ,
  obligations: OBLIGATIONS_BJ,
  sources: SOURCES_BJ,
})
