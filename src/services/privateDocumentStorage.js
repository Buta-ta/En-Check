const PRIVATE_BUCKET = 'documents'
const SIGNED_URL_TTL_SECONDS = 300

/** Extract the object key from a persisted key or a legacy Supabase public URL. */
export function storagePathFromReference(reference, bucket = PRIVATE_BUCKET) {
  if (!reference || typeof reference !== 'string') return null
  const value = reference.trim()
  if (!value) return null

  try {
    if (/^https?:\/\//i.test(value)) {
      const pathname = new URL(value).pathname
      const marker = `/storage/v1/object/`
      const markerIndex = pathname.indexOf(marker)
      if (markerIndex < 0) return null
      const tail = pathname.slice(markerIndex + marker.length)
      const prefixes = ['public/', 'authenticated/', 'sign/']
      const accessPrefix = prefixes.find((prefix) => tail.startsWith(prefix))
      if (!accessPrefix) return null
      const objectRef = tail.slice(accessPrefix.length)
      const bucketPrefix = `${bucket}/`
      if (!objectRef.startsWith(bucketPrefix)) return null
      return decodeURIComponent(objectRef.slice(bucketPrefix.length))
    }
    if (value.startsWith(`${bucket}/`)) return value.slice(bucket.length + 1)
    return value.replace(/^\/+/, '')
  } catch {
    return null
  }
}

export async function signedPrivateDocumentUrl(reference, bucket = PRIVATE_BUCKET) {
  const path = storagePathFromReference(reference, bucket)
  if (!path) throw new Error('Le chemin du document est invalide.')
  const { db } = await import('../lib/db')
  const { data, error } = await db().storage
    .from(bucket)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS)
  if (error || !data?.signedUrl) {
    throw new Error('Vous n’avez pas accès à ce document, ou il n’est plus disponible.')
  }
  return data.signedUrl
}

export async function supprimerDocumentPrive(reference, bucket = PRIVATE_BUCKET) {
  const path = storagePathFromReference(reference, bucket)
  if (!path) return
  const { db } = await import('../lib/db')
  const { error } = await db().storage.from(bucket).remove([path])
  if (error) throw new Error('Impossible de supprimer le document.')
}
