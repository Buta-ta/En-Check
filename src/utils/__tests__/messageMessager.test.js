import { expect, it } from 'vitest'
import { messageMessager, cibleMessager } from '../messageMessager'
const groupe = (...typesAlertes) => ({ key: 'alertes_grp_test', typesAlertes })
it.each([
 ['absences', { path: '/absences' }, 'Une demande d’absence attend votre réponse.'],
 ['absences', groupe('demande_conges'), 'Une demande d’absence attend votre réponse.'],
 ['planning', { path: '/planning' }, 'Une demande de modification est à consulter.'],
 ['retards', groupe('retard'), 'Un nouveau retard a été signalé.'],
 ['retards', { path: '/retards' }, 'Un nouveau retard a été signalé.'],
 ['heures', groupe('heures_sup'), 'Des heures supplémentaires sont à vérifier.'],
 ['pointages', groupe('hors_zone'), 'Une anomalie de pointage est à consulter.'],
])('%s annonce un fait réellement présent', (domaine, notification, texte) => {
 expect(messageMessager([notification], domaine)).toBe(texte)
 expect(messageMessager([{ ...notification, read: true }], domaine)).toBeNull()
 expect(messageMessager([], domaine)).toBeNull()
})
it('ne transforme pas une anomalie en heures supplémentaires, ni des heures en anomalie', () => {
 expect(messageMessager([groupe('hors_zone')], 'heures')).toBeNull()
 expect(messageMessager([groupe('heures_sup')], 'pointages')).toBe('Des heures supplémentaires sont à vérifier.')
 expect(messageMessager([groupe('hors_zone')], 'absences')).toBeNull()
 expect(messageMessager([groupe(null)], 'retards')).toBeNull()
 expect(messageMessager([{ key: 'alertes_grp_erreur', typesAlertes: 'retard' }], 'retards')).toBeNull()
 expect(messageMessager([{ key: 'alertes_grp_erreur', typesAlertes: 'hors_zone' }], 'pointages')).toBeNull()
})

it('choisit la destination de la notification qui justifie le message et sa vraie date', () => {
 const notifications = [
  { key: 'ancien', path: '/absences', read: true },
  { key: 'autre', path: '/planning' },
  { key: 'retards_2026-10-15', path: '/retards' },
 ]
 expect(cibleMessager(notifications, 'retards')).toEqual({ path: '/retards', date: '2026-10-15', key: 'retards_2026-10-15' })
 expect(cibleMessager(notifications, 'absences')).toBeNull()
 expect(cibleMessager([{key:'alertes_grp_x',typesAlertes:['retard'],path:'/pointages'}], 'retards')).toEqual({path:'/retards',date:null,key:'alertes_grp_x'})
 expect(cibleMessager([{key:'alertes_grp_x',typesAlertes:['heures_sup'],path:'/pointages'}], 'heures')?.path).toBe('/pointages')
 expect(cibleMessager([{key:'heure',category:'heures_supplementaires',path:'/heures-supplementaires?date=2026-10-15'}], 'heures')?.path).toBe('/heures-supplementaires?date=2026-10-15')
})

it('préserve les dates explicites et le périmètre entreprise vers Pointages', () => {
 expect(cibleMessager([{key:'h',category:'heures_supplementaires',path:'/pointages?date=2026-10-15'}], 'heures', 'entreprise-a')).toMatchObject({path:'/pointages?date=2026-10-15&entreprise=entreprise-a',date:'2026-10-15'})
})
