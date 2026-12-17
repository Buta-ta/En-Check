import { expect, it } from 'vitest'
import { messageMessager } from '../messageMessager'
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
