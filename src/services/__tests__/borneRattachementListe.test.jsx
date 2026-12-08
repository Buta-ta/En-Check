// ═══════════════════════════════════════════════════════════
// 📋 LA LISTE, PAS L'UUID
//
// « moi je n'ai pas cet identifiant tout le temps, donc soit tu affiches
//   une liste de borne que je dois sélectionner »
//
// Il a raison, et c'était un défaut de conception : j'avais construit un
// geste qui exige de recopier un UUID de 36 caractères qu'on ne voit
// nulle part. Un geste qui ne se fait pas est un bouton qui ment.
//
// ⚠️ ET UN BUG QUE LA CAPTURE A RÉVÉLÉ : `propositions` était une
// FONCTION, appelée sans ses arguments. La liste ne s'affichait jamais,
// et aucun test ne l'avait vu parce qu'aucun test ne regardait le rendu.
// ═══════════════════════════════════════════════════════════

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import {
  appareilsObservés,
  POURQUOI_PAS_DE_CERTITUDE,
  verifierIdentifiantAppareil,
} from '../bornesSupervision'

const MIGRATION = 'supabase/migrations/20261208000005_borne_par_reseau.sql'
const MODALE = 'src/components/AdminConfirmModal.jsx'
const CSS = 'src/components/AdminConfirmModal.css'
const ADMIN = 'src/components/AdminBornes.jsx'
const lire = (c) => (existsSync(c) ? readFileSync(c, 'utf8') : '')

describe('appareilsObservés — l’indice réseau', () => {
  it('écrit « même réseau » comme un indice, jamais une preuve', () => {
    const [a] = appareilsObservés({
      ok: true,
      appareils: [{ device_id: 'abc', meme_reseau: true, pointages_30j: 2 }],
    })
    expect(a.memeReseau).toBe(true)
    expect(a.indice).toContain('indice')
    expect(a.indice).toContain('pas une preuve')
    //  ⚠️ Le mot interdit ne doit apparaître NULLE PART dans l'objet.
    const tout = JSON.stringify(a).toLowerCase()
    expect(tout).not.toContain('certain')
    expect(a.indice).not.toMatch(/^preuve/)
  })

  it('sans correspondance réseau, aucun indice n’est affiché', () => {
    const [a] = appareilsObservés({
      ok: true,
      appareils: [{ device_id: 'abc', meme_reseau: false }],
    })
    expect(a.memeReseau).toBe(false)
    expect(a.indice).toBeNull()
  })

  it('une réponse sans champ est traitée comme « pas d’indice », pas comme vraie', () => {
    const [a] = appareilsObservés({ ok: true, appareils: [{ device_id: 'abc' }] })
    expect(a.memeReseau).toBe(false)
  })

  it('la phrase d’explication ne promet aucune certitude', () => {
    expect(POURQUOI_PAS_DE_CERTITUDE).toContain('Aucun appareil ne peut être prouvé')
    expect(POURQUOI_PAS_DE_CERTITUDE).toContain('Choisissez celui que vous reconnaissez')
  })
})

describe('le bug qui a empêché la liste de s’afficher', () => {
  it('la modale APPELLE propositions avec { choisir }', () => {
    //  ⚠️ LE DÉFAUT EXACT : `{champSupplementaire.propositions}` rendait la
    //  fonction elle-même, ce que React refuse silencieusement. La liste
    //  n'est jamais apparue. Un test de rendu l'aurait vu ; mes tests
    //  lisaient le SQL. C'est corrigé, et verrouillé ici.
    const src = lire(MODALE)
    expect(src).toContain('champSupplementaire.propositions({')
    expect(src).toContain('choisir: (valeur) =>')
    expect(src).not.toContain('{champSupplementaire.propositions}')
  })

  it('le champ texte n’est plus obligatoire — la liste est le chemin principal', () => {
    const src = lire(MODALE)
    const bloc = src.slice(src.indexOf('ref={champSuppRef}'), src.indexOf('ref={champSuppRef}') + 400)
    //  On cherche l'ATTRIBUT, pas le mot : mon propre commentaire dit
    //  « PLUS `required` » et ferait échouer une recherche naïve.
    expect(bloc).not.toMatch(/^\s*required\s*$/m)
    //  Et un champ vide n'invalide plus l'envoi.
    expect(src).not.toMatch(/champSupplementaire\) && identifiant\.trim\(\)\.length === 0/)
  })
})

describe('le style — le champ était nu', () => {
  it('l’input reprend la peau du textarea', () => {
    //  ⚠️ MESURÉ SUR CAPTURE : aucune règle CSS n'existait pour `input`.
    //  Le champ prenait le style natif du navigateur — bordure noire
    //  épaisse, largeur au contenu, texte tronqué.
    const css = lire(CSS)
    expect(css).toContain('.aa-modal-champ input {')
    expect(css).toContain('border: 1px solid var(--aa-couture)')
    expect(css).toContain('.aa-modal-champ input:focus')
  })

  it('la liste et le refus sont habillés, pas laissés nus', () => {
    const css = lire(CSS)
    expect(css).toContain('.aa-modal-appareils')
    expect(css).toContain('.aa-modal-appareil')
    expect(css).toContain('.aa-modal-refus')
    //  Le refus porte un signe, pas seulement une couleur.
    expect(css).toContain('content: "⚠ "')
  })
})

describe('la migration du réseau', () => {
  it('ne conserve jamais l’adresse en clair', () => {
    const sql = lire(MIGRATION)
    expect(sql).toContain('sha256')
    expect(sql).toContain('empreinte_reseau')
    //  ⚠️ Une adresse IP est une donnée personnelle : on la hache, on la
    //  tronque, et on purge à 30 jours.
    expect(sql).toContain("interval '30 days'")
    expect(sql).not.toMatch(/add column[^;]*\bip\b\s+inet/)
  })

  it('l’authentification de la borne ne change pas de signature', () => {
    //  ⚠️ Si elle changeait, la PWA — qu'on ne peut pas modifier —
    //  appellerait une fonction disparue. La borne cesserait de
    //  s'authentifier, donc de remonter, donc d'exister.
    const sql = lire(MIGRATION)
    expect(sql).toContain('create or replace function public.encheck_borne_authentifier(\n  p_device_id text,\n  p_secret text\n)')
  })

  it('le déclencheur de pointage ne bloque jamais un pointage', () => {
    //  ⚠️ AFTER INSERT, et il retourne toujours NEW. Un déclencheur qui
    //  lève une exception ici arrêterait la paie de tout le monde pour une
    //  donnée d'agrément.
    const sql = lire(MIGRATION)
    expect(sql).toContain('after insert on public.attendances')
    expect(sql).toContain('return new;')
    expect(sql).not.toMatch(/after insert on public\.attendances[\s\S]{0,80}raise exception/)
  })

  it('anon ne peut pas exécuter les nouvelles fonctions', () => {
    const sql = lire(MIGRATION)
    expect(sql).toContain('revoke execute on function public.encheck_empreinte_reseau(text) from anon')
    expect(sql).toContain('revoke execute on function public.encheck_borne_appareils_candidats(uuid) from anon')
  })
})

describe('l’écran', () => {
  it('le champ est annoncé comme facultatif', () => {
    const src = lire(ADMIN)
    expect(src).toContain('facultatif')
    expect(src).toContain('La liste suffit')
  })

  it('l’explication de la liste parle d’indice, pas de preuve', () => {
    const src = lire(ADMIN)
    //  La phrase est coupée sur deux lignes dans le JSX : on cherche le
    //  début, pas la phrase entière.
    expect(src).toContain('c’est un indice, pas')
  })

  it('le texte du geste ne promet pas une certitude', () => {
    expect(lire(ADMIN)).toContain('POURQUOI_PAS_DE_CERTITUDE')
  })
})
