import { describe, expect, it } from 'vitest'
import { verifierConcordanceSession } from '../../../supabase/preparations/horaires/revisionsTransition'

const lecture = () => {
  const actuel = { systeme: 'versionne',
    horaire: { etat: 'connu', source: 'exception', revision: { type: 'exception', id: '9007199254740993' } },
    parametres: { etat: 'connu', source: 'general', bascule: '04:00:00', tolerance_minutes: 0, revision: { type: 'semaine', id: '27' } },
  }
  const veille = { systeme: 'versionne',
    horaire: { etat: 'connu', source: 'general', revision: { type: 'semaine', id: '27' } },
    parametres: { etat: 'connu', source: 'general', bascule: '04:00:00', tolerance_minutes: 0, revision: { type: 'semaine', id: '27' } },
  }
  return { enterpriseId: 'entreprise', employeeId: 'personne', jour: '2027-01-05', fuseau: 'UTC', lecture: actuel,
    periode: { etat: 'disponible', jours: { '2027-01-04': veille, '2027-01-05': actuel } } }
}
const file = () => ({ enLigne: true, etat: 'synchronise', enAttente: 0, instance: 'demarrage-1', generation: 42 })
const cas = () => ({
  avant: lecture(), apres: lecture(), fileAvant: file(), fileApres: file(),
  pause: { ok: true, systeme: 'versionne', enterprise_id: 'entreprise', employee_id: 'personne', jour: '2027-01-05', entree: '2027-01-05T08:00:00Z', etat: 'prevue', trouvee: true,
    revision_horaire: { type: 'exception', id: '9007199254740993' }, revision_parametres: { type: 'semaine', id: '27' } },
})

describe('contrôle préparatoire des lectures de session', () => {
  it('ne lève pas d’exception lorsque les données de contrôle sont absentes', () => {
    for (const valeur of [undefined, null, false, 'texte', 12]) {
      expect(verifierConcordanceSession(valeur)).toEqual({ etat: 'inconnu', raison: 'synchronisation' })
    }
  })
  it('constate la concordance des deux révisions et du jour, sans livrer de décision de pointage', () => {
    expect(verifierConcordanceSession(cas())).toEqual({ etat: 'revisions_concordantes', session: 'non_verifiee' })
  })
  it.each(['avant', 'apres'])('refuse une révision absente, mal typée ou arrondie sur %s', cote => {
    for (const revision of [undefined, null, { type: 'semaine', id: '1' }, { type: 'exception', id: Number.MAX_SAFE_INTEGER + 2 }]) {
      const c = cas(); c[cote].lecture.horaire.revision = revision
      expect(verifierConcordanceSession(c)).toEqual({ etat: 'inconnu', raison: 'lecture_non_verifiee' })
    }
    const c = cas(); delete c[cote].lecture.parametres.revision
    expect(verifierConcordanceSession(c)).toEqual({ etat: 'inconnu', raison: 'lecture_non_verifiee' })
  })
  it.each(['avant', 'apres'])('retourne inconnu sans exception si lecture est absente ou mal structurée sur %s', cote => {
    for (const valeur of [undefined, null, 'versionne', 42, false, []]) {
      const c = cas(); c[cote].lecture = valeur
      expect(verifierConcordanceSession(c)).toEqual({ etat: 'inconnu', raison: 'lecture_non_verifiee' })
    }
    const c = cas(); delete c[cote].lecture
    expect(verifierConcordanceSession(c)).toEqual({ etat: 'inconnu', raison: 'lecture_non_verifiee' })
  })
  it('refuse une réponse de pause sans périmètre ou concernant un autre salarié ou une autre entreprise', () => {
    for (const mutation of [
      c => { delete c.pause.enterprise_id }, c => { delete c.pause.employee_id },
      c => { c.pause.enterprise_id = 'autre' }, c => { c.pause.employee_id = 'autre' },
      c => { c.pause.enterprise_id = null }, c => { c.pause.employee_id = '' },
    ]) {
      const c = cas(); mutation(c)
      expect(verifierConcordanceSession(c)).toEqual({ etat: 'inconnu', raison: 'perimetre_pause' })
    }
  })
  it('recalcule le jour depuis le badge et refuse les périodes ou fuseaux incompatibles', () => {
    for (const mutation of [
      c => { delete c.pause.entree },
      c => { c.pause.entree = '2027-01-05T03:00:00Z' }, // avant la bascule : veille, pas le jour demandé
      c => { delete c.avant.periode },
      c => { delete c.apres.periode.jours['2027-01-04'] },
      c => { c.apres.fuseau = 'Europe/Paris' },
      c => { c.avant.fuseau = 'invalide'; c.apres.fuseau = 'invalide' },
      c => { c.avant.periode.jours['2027-01-04'].parametres.bascule = '05:00:00' },
    ]) {
      const c = cas(); mutation(c)
      expect(verifierConcordanceSession(c)).toEqual({ etat: 'inconnu', raison: 'jour_non_verifie' })
    }
    const c = cas(); c.apres.periode.jours['2027-01-04'].parametres.revision.id = '28'
    expect(verifierConcordanceSession(c)).toEqual({ etat: 'inconnu', raison: 'revision_differente' })
  })
  it('détecte les corrections entre les lectures ou entre lecture et pause, y compris les paramètres', () => {
    const mutations = [
      c => { c.apres.lecture.horaire.revision.id = '2' },
      c => { c.apres.lecture.parametres.revision.id = '28' },
      c => { c.pause.revision_horaire.id = '2' },
      c => { c.pause.revision_parametres.id = '28' },
      c => { delete c.pause.revision_horaire },
      c => { c.pause.revision_parametres = null },
    ]
    for (const mutation of mutations) {
      const c = cas(); mutation(c)
      expect(verifierConcordanceSession(c)).toEqual({ etat: 'inconnu', raison: 'revision_differente' })
    }
  })
  it('refuse un autre jour ou périmètre, une date invalide et une source ancienne', () => {
    for (const mutation of [
      c => { c.apres.jour = '2027-01-06' },
      c => { c.apres.enterpriseId = 'autre' },
      c => { c.apres.employeeId = 'autre' },
    ]) { const c = cas(); mutation(c); expect(verifierConcordanceSession(c).etat).toBe('inconnu') }
    for (const mutation of [
      c => { c.avant.jour = '2027-02-30' },
      c => { c.avant.lecture.systeme = 'ancien' },
      c => { c.apres.lecture.horaire.etat = 'inconnu' },
      c => { c.avant.lecture.parametres.etat = 'inconnu' },
    ]) { const c = cas(); mutation(c); expect(verifierConcordanceSession(c)).toEqual({ etat: 'inconnu', raison: 'lecture_non_verifiee' }) }
  })
  it('ne transforme pas une pause inconnue, refusée, mal formée ou pour un autre jour en absence de pause', () => {
    for (const mutation of [
      c => { c.pause = { ok: false } }, c => { c.pause.etat = 'inconnu' },
      c => { c.pause.jour = '2027-01-06' }, c => { c.pause.trouvee = false },
      c => { c.pause.systeme = 'ancien' },
    ]) { const c = cas(); mutation(c); expect(verifierConcordanceSession(c)).toEqual({ etat: 'inconnu', raison: 'pause_indisponible' }) }
    for (const etat of ['repos', 'sans_pause']) {
      const c = cas(); c.pause.etat = etat; c.pause.trouvee = false
      expect(verifierConcordanceSession(c)).toEqual({ etat: 'revisions_concordantes', session: 'non_verifiee' })
    }
  })
  it('refuse hors ligne, état inconnu, file occupée, relance et mutation même si la file redevient vide', () => {
    for (const mutation of [
      c => { c.fileAvant.enLigne = false }, c => { c.fileApres.etat = 'erreur' },
      c => { c.fileApres.enAttente = 1 }, c => { c.fileAvant = null },
      c => { c.fileApres.generation++ }, c => { c.fileApres.instance = 'demarrage-2' },
      c => { delete c.fileApres.generation }, c => { c.fileApres.generation = -1 },
    ]) { const c = cas(); mutation(c); expect(verifierConcordanceSession(c)).toEqual({ etat: 'inconnu', raison: 'synchronisation' }) }
  })
})
