// ═══════════════════════════════════════════════════════════
// 🔗 DIRE CE QUE « RÉVOQUER » FAIT VRAIMENT
//
// Le défaut du 7 décembre n'était pas seulement technique : l'écran
// AFFIRMAIT une coupure qu'il ne faisait pas. « La borne ne pourra plus
// se connecter ni synchroniser » — vrai pour la télémétrie, faux pour le
// pointage, qui continuait.
//
// Corriger le déclencheur sans corriger la phrase aurait laissé un
// mensonge en place. Ces épreuves verrouillent la phrase.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { etatDuLien, lienDeLaBorne, ligneDeBorne, alertesDesBornes } from '../bornesSupervision'

const ECRAN = 'src/components/bornes/BornesSupervision.jsx'
const REGISTRE = 'src/components/AdminBornes.jsx'
const MIGRATION = 'supabase/migrations/20261208000003_borne_lien_montre_et_delie.sql'

const lire = (chemin) => (existsSync(chemin) ? readFileSync(chemin, 'utf8') : '')

describe('etatDuLien — ce que la révocation fera', () => {
  it('une borne sans appareil : dit que le pointage NE sera PAS coupé', () => {
    const lien = etatDuLien({ device_id: 'Borne 1', device_alias: null })
    expect(lien.liee).toBe(false)
    expect(lien.coupeLePointage).toBe(false)
    //  La phrase doit être NÉGATIVE et explicite. « non coupé » tout court
    //  se lit mal ; on écrit la conséquence en toutes lettres.
    expect(lien.promesse).toBe('Révoquer n’arrêtera PAS les pointages de cette borne.')
    expect(lien.avertissement).toContain('continuera de pointer')
    //  Et elle ne doit pas rassurer : c'est bien une conséquence fâcheuse.
    expect(lien.avertissement).toContain('autre nom que celui-ci')
  })

  it('une borne rattachée : annonce la coupure, avec le nom de l’appareil', () => {
    const lien = etatDuLien({ device_alias: 'f9486271-4fcf-445f-a695-a4edb5dfb38f' })
    expect(lien.liee).toBe(true)
    expect(lien.coupeLePointage).toBe(true)
    //  ⚠️ Le nom de la borne n'est plus dans la promesse : il vit sur la
    //  seconde ligne de la cellule, et l'écran parle de « borne ».
    expect(lien.promesse).toContain('arrêtera aussi les pointages')
    expect(lien.deviceAlias).toBe('f9486271-4fcf-445f-a695-a4edb5dfb38f')
    expect(lien.avertissement).toBeNull()
  })

  it('une borne déjà révoquée n’alarme plus pour rien', () => {
    //  ⚠️ Cas piège : annoncer « ne coupera pas » sur une borne déjà
    //  révoquée ferait croire à une faille qui n'existe plus.
    const liee = etatDuLien({
      device_alias: 'abc',
      revoque_le: new Date().toISOString(),
    })
    expect(liee.avertissement).toBeNull()
    expect(liee.coupeLePointage).toBe(true)

    const nonLiee = etatDuLien({ revoque_le: new Date().toISOString() })
    expect(nonLiee.dejaRevoquee).toBe(true)
    //  Et là, on le dit : la révocation passée n'a rien coupé.
    expect(nonLiee.promesse).toContain('jamais été arrêtés')
  })

  it('le champ vide, les espaces et l’absence valent « non liée »', () => {
    expect(etatDuLien({ device_alias: '   ' }).liee).toBe(false)
    expect(etatDuLien({ device_alias: '' }).liee).toBe(false)
    expect(etatDuLien({}).liee).toBe(false)
    expect(etatDuLien(null).liee).toBe(false)
  })
})

describe('ligneDeBorne porte le lien', () => {
  it('une borne non liée le dit dans sa ligne', () => {
    const ligne = ligneDeBorne({
      device_id: 'Borne 1',
      expire_le: new Date(Date.now() + 864e5).toISOString(),
    })
    expect(ligne.liee).toBe(false)
    expect(ligne.coupeLePointage).toBe(false)
    expect(ligne.deviceAlias).toBeNull()
  })

  it('la supervision remonte une alerte « ne coupera pas »', () => {
    const nonLiee = ligneDeBorne({
      device_id: 'Borne 1',
      expire_le: new Date(Date.now() + 864e5).toISOString(),
      dernier_heartbeat: new Date().toISOString(),
      en_ligne: true,
    })
    const liee = ligneDeBorne({
      device_id: 'Borne 2',
      device_alias: 'xyz',
      expire_le: new Date(Date.now() + 864e5).toISOString(),
      dernier_heartbeat: new Date().toISOString(),
      en_ligne: true,
    })
    const alertes = alertesDesBornes([nonLiee, liee])
    expect(alertes.map((a) => a.cle)).toContain('non_liee')
    const alerte = alertes.find((a) => a.cle === 'non_liee')
    expect(alerte.nombre).toBe(1)
    expect(alerte.appareils).toEqual(['Borne 1'])
  })

  it('une borne révoquée ne remonte pas l’alerte', () => {
    const revoquee = ligneDeBorne({
      device_id: 'Borne 1',
      revoque_le: new Date().toISOString(),
      expire_le: new Date(Date.now() + 864e5).toISOString(),
      dernier_heartbeat: new Date().toISOString(),
    })
    expect(alertesDesBornes([revoquee]).map((a) => a.cle)).not.toContain('non_liee')
  })
})

describe('lienDeLaBorne — le registre super-admin', () => {
  it('écrit « non liée » et la conséquence, pas un tiret', () => {
    const lien = lienDeLaBorne({ device_alias: null })
    expect(lien.liee).toBe(false)
    expect(lien.aliasMot).toBe('non reliée')
    expect(lien.explication).toContain('n’arrêtera pas les pointages')
  })

  it('écrit l’appareil rattaché quand il existe', () => {
    const lien = lienDeLaBorne({ device_alias: 'f9486271' })
    expect(lien.liee).toBe(true)
    expect(lien.deviceAlias).toBe('f9486271')
    expect(lien.explication).toContain('arrêtera aussi les pointages')
  })
})

describe('les écrans ne promettent plus', () => {
  it('la supervision a une colonne « Pointages après révocation »', () => {
    //  ⚠️ « Pointage » tout court ne disait pas ce qu'on regarde, et le
    //  fondateur a buté dessus. L'en-tête porte maintenant sa question.
    expect(lire(ECRAN)).toContain('<th scope="col">Pointages après révocation</th>')
  })

  it('le registre affiche le lien à côté des gestes', () => {
    const source = lire(REGISTRE)
    expect(source).toContain('cpa-ligne-lien')
    expect(source).toContain('Aucune borne reliée')
  })

  it('le texte de révocation n’affirme plus la coupure sans condition', () => {
    const source = lire(REGISTRE)
    //  ⚠️ LA PHRASE EXACTE QUI A MENTI le 7 décembre. Si elle revient,
    //  c'est que quelqu'un a « simplifié » le texte sans lire ceci.
    expect(source).not.toContain(
      'La borne ne pourra plus se connecter ni synchroniser. La révocation est consignée au journal.',
    )
    //  Et la version honnête est bien là, dans les deux branches.
    expect(source).toContain('Ses pointages seront aussi coupés')
    expect(source).toContain('aucune borne n’étant reliée')
  })

  it('les deux gestes de liaison existent et passent par la modale', () => {
    const source = lire(REGISTRE)
    expect(source).toContain('encheck_borne_lier_appareil')
    expect(source).toContain('encheck_borne_delier_appareil')
    expect(source).toContain('champSupplementaire')
  })
})

describe('la migration du lien', () => {
  it('le registre rend de quoi savoir si la borne est liée', () => {
    const sql = lire(MIGRATION)
    expect(sql).toContain("'device_alias', device_alias")
    expect(sql).toContain("'liee', device_alias is not null")
  })

  it('délier ne révoque pas — et le geste est consigné', () => {
    const sql = lire(MIGRATION)
    //  ⚠️ Si délier posait `revoque_le`, ce serait une révocation
    //  déguisée, sans que personne l'ait demandée.
    const bloc = sql.slice(sql.indexOf('encheck_borne_delier_appareil'))
    expect(bloc).not.toMatch(/set\s+device_alias\s*=\s*null[\s\S]{0,80}revoque_le\s*=/)
    expect(bloc).toContain("'deliee'")
    expect(bloc).toContain('Motif requis')
  })

  it('le geste de délialisation est réservé aux admins', () => {
    const sql = lire(MIGRATION)
    expect(sql).toContain(
      'revoke all on function public.encheck_borne_delier_appareil(uuid, text) from public',
    )
    expect(sql).toContain('to authenticated, service_role')
  })
})
