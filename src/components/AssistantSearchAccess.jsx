import { useMemo, useRef, useState } from 'react'

import { AssistantSearchContext } from '../hooks/useAssistantSearchAccess'

// Only the authenticated admin shell provides access. Public pages and documents
// can reuse a header without accidentally acquiring a business-search action.

export function AssistantSearchProvider({ children }) {
  const controller = useRef(null)
  const [opened, setOpened] = useState(false)
  const value = useMemo(() => ({ controller, opened, setOpened }), [opened])
  return <AssistantSearchContext.Provider value={value}>{children}</AssistantSearchContext.Provider>
}
