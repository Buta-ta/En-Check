import { useLayoutEffect, useRef } from 'react'
import { useAssistantSearchAccess } from '../hooks/useAssistantSearchAccess'

/** Insertion point below a page header; no height at all when search is closed. */
export default function AssistantSearchSlot() {
  const access = useAssistantSearchAccess()
  const register = access?.registerSlot
  const ref = useRef(null)
  useLayoutEffect(() => register?.(ref.current), [register])
  if (!access) return null
  return <div ref={ref} className="ec-assistant-inline-slot" />
}
