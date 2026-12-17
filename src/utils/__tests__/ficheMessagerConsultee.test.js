import { expect, it } from 'vitest'
import { cleFicheMessager, ficheMessagerConsultee, masquerFicheMessager } from '../ficheMessagerConsultee'
it('ne réaffiche pas la même fiche en suivant son lien, sans mélanger les comptes', () => {
 const cible={key:'notification-test-destination'}
 const cle=cleFicheMessager(JSON.stringify(['u','e','heures',[]]),cible)
 expect(ficheMessagerConsultee(cle)).toBe(false)
 masquerFicheMessager(cle)
 expect(ficheMessagerConsultee(cleFicheMessager(JSON.stringify(['u','e','pointages',[]]),cible))).toBe(true)
 expect(ficheMessagerConsultee(cleFicheMessager(JSON.stringify(['autre','e','pointages',[]]),cible))).toBe(false)
 expect(ficheMessagerConsultee(cleFicheMessager(JSON.stringify(['u','autre','pointages',[]]),cible))).toBe(false)
 expect(ficheMessagerConsultee(cleFicheMessager(JSON.stringify(['u','e','pointages',[]]),{key:'nouvelle'}))).toBe(false)
})
