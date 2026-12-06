// src/components/BlocAccesRefuse.jsx
// ═══════════════════════════════════════════════════════════════════════════
// 🔒 QUAND L'ACCÈS EST REFUSÉ, DIRE POURQUOI — ET À QUI PARLER
//
// LE DÉFAUT QUE CE FICHIER CORRIGE
// ────────────────────────────────────────────────────────────────────────────
//   L'écran des heures supplémentaires affichait, à chaque refus, la même
//   phrase :
//
//     « La gestion des heures supplémentaires nécessite l'activation du
//       module correspondant. »
//
//   Pour deux entreprises réelles, cette phrase est FAUSSE :
//
//     entreprise   module_heures_supplementaires   abonnement
//     586d6be9     true                            inexistant
//     69d9f838     true                            plan « gratuit », []
//
//   Leur module EST activé. Ce qui manque, c'est l'abonnement. Un
//   administrateur qui lit « activez le module » va chercher au mauvais
//   endroit, ne trouve rien à activer, et appelle le support.
//
//   ⚠️ C'est important de le dire : cette phrase, c'était MON écriture.
//
// CE QUE CE FICHIER FAIT
// ────────────────────────────────────────────────────────────────────────────
//   Il traduit la raison technique rendue par `diagnosticFeature()` en une
//   phrase qui dit : ce qui manque, où le trouver, et qui peut le changer.
//
//   Il ne DÉCIDE rien. `hasFeature()` a déjà décidé. Ce composant RACONTE.
//   Si `diagnosticFeature` échoue, on retombe sur un message honnête qui ne
//   prétend pas savoir — jamais sur une affirmation fausse.
//
// ⚠️ CE QU'IL NE FAIT PAS
//   Il ne propose pas de bouton « activer ». Un administrateur d'entreprise ne
//   peut pas modifier sa fiche entreprise, et un admin ne doit pas pouvoir
//   s'ouvrir une option payante. Le seul geste utile est de savoir à qui
//   s'adresser.
// ═══════════════════════════════════════════════════════════════════════════

import { Lock, HelpCircle, Building2, CreditCard, Clock } from 'lucide-react'

//  Chaque raison technique devient un texte que lit un humain.
//  `qui` : à qui s'adresser. `quoi` : ce qui manque, en clair.
const TRADUCTIONS = {
  module_seul: {
    icone: CreditCard,
    titre: 'Option non souscrite',
    quoi:
      'Le module est bien activé sur la fiche de votre entreprise. '
      + 'Mais votre abonnement ne contient pas cette option : il faut les deux.',
    qui:
      'Cette option se règle avec En-Check, pas depuis cet écran. '
      + 'Contactez-nous pour l’ajouter à votre abonnement.',
  },
  abonnement_seul: {
    icone: Building2,
    titre: 'Module non activé',
    quoi:
      'Votre abonnement contient cette option, mais le module n’est pas '
      + 'activé sur la fiche de votre entreprise.',
    qui:
      'L’activation se fait sur la fiche de l’entreprise, par un '
      + 'administrateur En-Check. Contactez-nous.',
  },
  aucune_source: {
    icone: HelpCircle,
    titre: 'Option non activée',
    quoi:
      'Ni le module ni l’abonnement n’activent les heures supplémentaires '
      + 'pour cette entreprise.',
    qui:
      'Si vous pensez que c’est une erreur, contactez En-Check : '
      + 'nous vérifierons votre abonnement.',
  },
  abonnement_expire: {
    icone: Clock,
    titre: 'Abonnement expiré',
    quoi: 'Votre abonnement a expiré. Les options qui en dépendent sont fermées.',
    qui:
      'Le renouvellement se fait avec En-Check. Une fois l’abonnement à jour, '
      + 'l’écran se rouvrira de lui-même.',
  },
  entreprise_introuvable: {
    icone: HelpCircle,
    titre: 'Entreprise introuvable',
    quoi:
      'La fiche de votre entreprise n’a pas pu être lue. Le contrôle de vos '
      + 'droits n’a donc pas pu aboutir.',
    qui:
      'C’est un problème technique de notre côté. Contactez le support En-Check '
      + 'en précisant la date et l’heure.',
  },
  erreur: {
    icone: HelpCircle,
    titre: 'Vérification impossible',
    quoi:
      'Le contrôle de vos droits a échoué. Par précaution, l’accès est refusé '
      + 'plutôt qu’ouvert à tort.',
    qui:
      'Réessayez dans quelques instants. Si cela persiste, contactez le support '
      + 'En-Check.',
  },
}

//  Repli quand le diagnostic n’a pas pu être obtenu. On ne prétend RIEN :
//  surtout pas « le module n’est pas activé », qui est faux dans un cas sur deux.
const REPLI = {
  icone: HelpCircle,
  titre: 'Accès non accordé',
  quoi:
    'Les heures supplémentaires ne sont pas ouvertes pour cette entreprise. '
    + 'La raison exacte n’a pas pu être déterminée à l’instant.',
  qui:
    'Contactez En-Check : nous vous dirons précisément ce qui manque.',
}

export default function BlocAccesRefuse({ diagnostic, onRetour }) {
  const raison = diagnostic?.raison
  const trad = TRADUCTIONS[raison] || REPLI
  const Icone = trad.icone || Lock

  return (
    <section className="ot-state" role="status" aria-live="polite">
      <Lock size={36} aria-hidden="true" />
      <h1>{trad.titre}</h1>

      <p>{trad.quoi}</p>

      {/*  Le détail brut rendu par la base, quand il apporte une précision que
          la phrase ci-dessus n'a pas. On ne l'affiche PAS pour `erreur` ni
          `aucune_source` : il n'y ajouterait rien et ferait peur. */}
      {diagnostic?.message
        && (raison === 'module_seul' || raison === 'abonnement_expire') && (
        <p className="ot-state-detail">
          <Icone size={14} aria-hidden="true" /> {diagnostic.message}
        </p>
      )}

      <p className="ot-state-qui">{trad.qui}</p>

      {/*  UN seul geste utile sur cet écran : revenir. Proposer « activer »
          ici serait un mensonge : ce compte n'en a pas le pouvoir. */}
      <button className="ch-btn-pleine" onClick={onRetour}>
        Retour aux pointages
      </button>
    </section>
  )
}
