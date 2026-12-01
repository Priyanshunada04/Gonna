import { useEffect, useRef, useState } from 'react'

// The browser's speech recognition, where there is one (Chrome, Safari). Only what's used.
export type SpeechRecognitionLike = {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult:
    | ((event: {
        resultIndex: number
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>
      }) => void)
    | null
  onstart?: (() => void) | null
  onaudiostart?: (() => void) | null
  onend: (() => void) | null
  onerror: ((event?: { error?: string }) => void) | null
  start: () => void
  stop: () => void
  abort?: () => void
}

export const speechRecognition = () => {
  const speechWindow = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike
    webkitSpeechRecognition?: new () => SpeechRecognitionLike
  }
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null
}

// Errors that mean the mic can't be used here (permission denied, no mic): type instead.
export const blockingSpeechErrors = new Set(['not-allowed', 'service-not-allowed', 'audio-capture'])

// Sessions in a row that heard nothing (failing to start, or ~8 s of silence each) before
// the mic gives up and stops listening.
export const maxEmptySpeechSessions = 3

// How long stop waits for the browser to finish before closing the session itself.
export const speechStopTimeout = 1500

// A mic with a live transcript. `supported` is null until the page has loaded (the server
// can't know), then whether the browser has speech recognition. `blocked` once the mic was
// refused or is missing. `ready` once the mic is really capturing, so words said before
// then aren't silently lost.
//
// Browsers end a recognition session on their own (after a pause, after about a minute,
// on a network blip). Until the person taps stop, a new session picks up where the last
// one ended, and words still in progress when a session ends are kept.
export function useSpeechInput(onWords: (words: string) => void) {
  const [supported, setSupported] = useState<boolean | null>(null)
  const [blocked, setBlocked] = useState(false)
  const [listening, setListening] = useState(false)
  const [ready, setReady] = useState(false)
  const [interim, setInterim] = useState('')
  const recognition = useRef<SpeechRecognitionLike | null>(null)
  // From start until stop is tapped (or the mic gives up).
  const wanted = useRef(false)
  // Words heard but not final yet.
  const pending = useRef('')
  const onWordsRef = useRef(onWords)
  onWordsRef.current = onWords
  useEffect(() => {
    setSupported(!!speechRecognition())
    return () => {
      wanted.current = false
      const session = recognition.current
      recognition.current = null
      if (session?.abort) session.abort()
      else session?.stop()
    }
  }, [])

  // Keep what's still in progress, then stop listening.
  const finish = () => {
    if (pending.current) onWordsRef.current(pending.current)
    pending.current = ''
    wanted.current = false
    recognition.current = null
    setListening(false)
    setReady(false)
    setInterim('')
  }

  // Starts one browser session; false if the browser refused to start it.
  const listen = (Recognition: new () => SpeechRecognitionLike, emptySessions: number) => {
    const session = new Recognition()
    session.continuous = true
    session.interimResults = true
    session.lang = 'en-US'
    // Results already written down, by index: a result reported final twice (Chrome on
    // Android does this) is only written once.
    const written = new Set<number>()
    let heard = false
    let error = ''
    const current = () => recognition.current === session
    const capturing = () => {
      if (current()) setReady(true)
    }
    session.onstart = capturing
    session.onaudiostart = capturing
    session.onresult = (event) => {
      if (!current()) return
      heard = true
      setReady(true)
      const inProgress: string[] = []
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index]
        const words = result[0].transcript.trim()
        if (!result.isFinal) {
          if (words) inProgress.push(words)
        } else if (!written.has(index)) {
          written.add(index)
          if (words) onWordsRef.current(words)
        }
      }
      pending.current = inProgress.join(' ')
      setInterim(pending.current)
    }
    session.onerror = (event) => {
      error = event?.error ?? ''
      if (blockingSpeechErrors.has(error)) setBlocked(true)
    }
    session.onend = () => {
      if (!current()) return
      if (pending.current) onWordsRef.current(pending.current)
      pending.current = ''
      setInterim('')
      const empty = heard ? 0 : emptySessions + 1
      const goOn =
        wanted.current && !blockingSpeechErrors.has(error) && empty < maxEmptySpeechSessions
      if (!goOn || !listen(Recognition, empty)) finish()
    }
    try {
      session.start()
    } catch {
      return false
    }
    recognition.current = session
    return true
  }

  const start = () => {
    const Recognition = speechRecognition()
    if (!Recognition || recognition.current) return
    wanted.current = true
    pending.current = ''
    setReady(false)
    if (listen(Recognition, 0)) setListening(true)
    else {
      // Blocked before it began: type instead.
      wanted.current = false
      setBlocked(true)
    }
  }
  const stop = () => {
    wanted.current = false
    const session = recognition.current
    if (!session) return
    session.stop()
    // The browser normally sends the last words and ends; don't stay stuck if it doesn't.
    setTimeout(() => {
      if (recognition.current !== session) return
      session.abort?.()
      finish()
    }, speechStopTimeout)
  }
  return { supported, blocked, listening, ready, interim, start, stop }
}
