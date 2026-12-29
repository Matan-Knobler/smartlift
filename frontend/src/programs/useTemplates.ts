import { useEffect, useState } from 'react'
import type { ProgramTemplate } from '../shared/types'

// The ready made programs. undefined until the server answers, null when it failed
export function useTemplates(request: (path: string) => Promise<Response>) {
  const [templates, setTemplates] = useState<ProgramTemplate[] | null | undefined>(undefined)

  useEffect(() => {
    request("/programs/templates")
      .then((response) => response.json())
      .then((list: ProgramTemplate[]) => setTemplates(list))
      .catch(() => setTemplates(null))
  }, [request])

  return templates
}
