import { useEffect, useState } from 'react'
import { signedPrivateDocumentUrl } from '../services/privateDocumentStorage'

export default function StorageDocumentLink({ reference, bucket, className, children, title }) {
  const privateBucket = bucket || 'documents'
  const isPublicPhotoUrl = privateBucket === 'photos'
    && (reference?.startsWith('https://') || reference?.startsWith('http://'))
  const [resolution, setResolution] = useState(null)

  useEffect(() => {
    let active = true
    if (isPublicPhotoUrl) return () => { active = false }
    signedPrivateDocumentUrl(reference, privateBucket)
      .then((url) => { if (active) setResolution({ reference, url, failed: false }) })
      .catch(() => { if (active) setResolution({ reference, url: null, failed: true }) })
    return () => { active = false }
  }, [reference, privateBucket, isPublicPhotoUrl])

  if (isPublicPhotoUrl) {
    return <a className={className} href={reference} target="_blank" rel="noreferrer" title={title}>{children}</a>
  }

  const currentResolution = resolution?.reference === reference ? resolution : null
  if (currentResolution?.url) {
    return <a className={className} href={currentResolution.url} target="_blank" rel="noreferrer" title={title}>{children}</a>
  }
  return (
    <span className={className} aria-disabled="true" title={currentResolution?.failed ? 'Document indisponible ou accès refusé' : 'Chargement du document'}>
      {children}
    </span>
  )
}
