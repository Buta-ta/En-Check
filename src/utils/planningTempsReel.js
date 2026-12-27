// Signal sans donnée métier : Pointages relit les horaires après une écriture
// d'exception datée. Les plannings récurrents passent par Postgres Changes.
export const canalPlanning = (enterpriseId) => `planning-live:${enterpriseId}`

export async function publierChangementPlanning(client, enterpriseId) {
  if (!client || typeof client.channel !== 'function' || !enterpriseId) return
  let channel
  try {
    channel = client.channel(canalPlanning(enterpriseId))
    await new Promise((resolve) => {
      let fini = false
      const timeout = setTimeout(() => { if (!fini) { fini = true; resolve() } }, 2500)
      channel.subscribe((status) => {
        if (status !== 'SUBSCRIBED' || fini) return
        fini = true
        clearTimeout(timeout)
        Promise.resolve(channel.send({ type: 'broadcast', event: 'planning_changed', payload: {} }))
          .finally(resolve)
      })
    })
  } catch {
    // Le signal accélère l'actualisation; il n'annule jamais une écriture réussie.
  } finally {
    if (channel && typeof client.removeChannel === 'function') {
      try { await client.removeChannel(channel) } catch { /* expiration normale */ }
    }
  }
}
