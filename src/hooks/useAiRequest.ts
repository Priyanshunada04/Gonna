import { useState } from 'react'
import { useOnline } from '@/hooks/useOnline'
import { type AiFailure, aiTimeoutMs, failureFromStatus, slowAfterMs } from '@/lib/ai-failure'

// One AI request (a screenshot read or a week read): refused while offline, given up after
// 45 s, "slow" after 15 s, and any failure turned into an AiFailure for the screen to explain.
export function useAiRequest() {
  const online = useOnline()
  const [state, setState] = useState<'idle' | 'reading' | 'slow'>('idle')

  const send = async (
    url: string,
    init: RequestInit,
  ): Promise<{ response: Response } | { failure: AiFailure }> => {
    if (!navigator.onLine) return { failure: { kind: 'offline' } }
    setState('reading')
    const slow = setTimeout(() => setState('slow'), slowAfterMs)
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), aiTimeoutMs)
    try {
      const response = await fetch(url, { ...init, signal: controller.signal })
      if (response.ok) return { response }
      return {
        failure: failureFromStatus(
          response.status,
          response.headers.get('Retry-After'),
          new Date(),
        ),
      }
    } catch {
      return { failure: { kind: navigator.onLine ? 'down' : 'offline' } }
    } finally {
      clearTimeout(slow)
      clearTimeout(timeout)
      setState('idle')
    }
  }

  return { online, reading: state !== 'idle', slow: state === 'slow', send }
}
