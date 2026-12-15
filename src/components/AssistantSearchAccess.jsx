import { useCallback, useMemo, useRef, useState } from 'react'
import { AssistantSearchContext } from '../hooks/useAssistantSearchAccess'
import './AssistantWorkspace.css'

// Admin-only inline workspace. The selected compact mockup stays in the page
// at every width: opening a conversation never creates a sidebar or overlay.
export function AssistantSearchProvider({ children }) {
  const controller = useRef(null)
  const slots = useRef(new Set())
  const [opened, setOpened] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [inlineHost, setInlineHost] = useState(null)
  const [fallbackHost, setFallbackHost] = useState(null)
  const registerSlot = useCallback(node => {
    slots.current.add(node)
    setInlineHost(node)
    return () => {
      slots.current.delete(node)
      setInlineHost([...slots.current].at(-1) || null)
    }
  }, [])
  const value = useMemo(() => ({ controller, opened, setOpened, expanded, setExpanded,
    inlineHost: inlineHost || fallbackHost, registerSlot }),
  [opened, expanded, inlineHost, fallbackHost, registerSlot])
  return <AssistantSearchContext.Provider value={value}>
    <div className="ec-assistant-workspace">
      <div className="ec-assistant-workspace-main">
        <div ref={setFallbackHost} className="ec-assistant-inline-slot" />
        {children}
      </div>
    </div>
  </AssistantSearchContext.Provider>
}
