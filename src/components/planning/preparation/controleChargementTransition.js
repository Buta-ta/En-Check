// Contrôle local de publications asynchrones. Il ne constitue ni une
// transaction serveur ni une preuve de fraîcheur des données entre requêtes.
export function creerControleChargementTransition() {
  let generation = 0
  return {
    commencer(cle) { return { cle, generation: ++generation } },
    estCourant(ticket, cleActuelle) {
      return Boolean(ticket && ticket.generation === generation && ticket.cle === cleActuelle)
    },
    invalider() { generation++ },
  }
}
