// ═══════════════════════════════════════════════════════════
// 🧵 QUEL MOTIF POUR QUELLE PAGE
//
// Une seule carte, lue par le bandeau, l'écran de chargement et
// l'assistant : une page ne peut pas changer d'identité selon
// l'endroit d'où on la regarde.
//
// Ce fichier existe à part parce qu'un module de composants ne
// doit exporter que des composants (règle du rechargement à chaud) :
// la carte est une donnée, le bandeau est un dessin.
// ═══════════════════════════════════════════════════════════

// Pages sans motif dessiné historiquement : elles gardent le kente.
export function culturalMotifForPath(pathname = '') {
  const page = pathname.split(/[?#]/)[0].split('/').filter(Boolean)[0]
  if (page === 'heures-supplementaires') return 'aso-oke'
  if (page === 'retards') return 'retards-tissage'
  if (page === 'pointages') return 'adinkra'
  if (page === 'admins' || page === 'mon-compte') return 'abomey'
  // Les devis ont rejoint la prospection : même appliqué cousu.
  if (page === 'prospection' || page === 'devis') return 'abomey'
  if (page === 'entreprises') return 'korhogo'
  // Les pointeuses et le poste de pointage ont fusionné sous la même toile.
  if (page === 'configuration-pointeuse' || page === 'pointeuses') return 'korhogo'
  // Le plateau et les zones ont fusionné : une seule porte dogon.
  if (page === 'geopointage' || page === 'carte-temps-reel') return 'dogon'
  // Rapports, 29/11 : « remplace le bandeau motif actuel par le bandeau
  // bogolan ». La carte est la SEULE source du tissu — bandeaux du haut et du
  // bas, et toute autre lecture — donc le nsibidi disparaît d'ici et n'y
  // revient pas par une règle locale. Le blason nsibidi, lui, reste : c'est la
  // signature du document (en-tête de la page et en-tête du PDF), pas une bande.
  if (page === 'rapports') return 'bogolan'
  // Annonces, push et courriels ont une seule page : une seule toile.
  //   Sauf l'adresse dédiée aux Annonces d'accueil : elle nourrit l'en-tête
  //   Pointage, qui porte le bogolan (CHARTE §1.2). Une page ne peut pas
  //   porter un autre tissu que ce qu'elle alimente.
  if (page === 'annonces-accueil') return 'bogolan'
  if (['system-messages', 'push-notifications'].includes(page)) return 'korhogo'
  // Le journal, la carte et les visites ont une seule page : une seule toile.
  if (['analytics', 'connexions', 'connexions-map'].includes(page)) return 'korhogo'
  if (page === 'pauses') return 'benin'
  if (page === 'jours-feries') return 'lesotho'
  if (page === 'employes') return 'zoulou'
  /*  ⚖️ ROUGE 3 — LA PAGE CONTRAT. Elle appartient au salarié : elle garde le
      tissu des Employés, parce qu'on y arrive depuis une fiche et qu'on y
      revient. Un tissu différent aurait fait croire à un autre dossier. */
  if (page === 'contrat') return 'zoulou'
  if (page === 'planning') return 'kuba'
  // Les enrôlements et les réglages ont fusionné sous le même velours.
  // Les deux adresses retirées gardent l'identité de la page qui les reçoit.
  if (['reconnaissance-faciale', 'enrollements-faciaux', 'config-reco-faciale'].includes(page)) return 'kuba'
  // Absences, 24/11/2026 : « utilise le bogolan comme motif, remplace l'autre ».
  // Le ndebele n'est plus le motif de la page — il reste sur le disque, parce que
  // le badge employé (`badge/motifs.js`) l'emploie encore comme choix d'artiste.
  if (page === 'absences') return 'bogolan'
  //  Rémunérations nourrit la Paie : même pagne de boue, même famille.
  if (page === 'remunerations') return 'bogolan'
  if (['paie', 'fiches-paie', 'configuration-fiscale'].includes(page)) return 'bogolan'
  return 'kente'
}

export default culturalMotifForPath
