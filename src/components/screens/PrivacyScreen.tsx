import { type ReactNode, useEffect, useRef } from 'react'
import { Header } from '@/components/ui/Header'
import { StatusBar } from '@/components/ui/StatusBar'

export const privacyLinks = {
  speech: 'https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition',
  vercel: 'https://vercel.com/legal/privacy-policy',
  webkit: 'https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/',
  terms: 'https://www.anthropic.com/legal/commercial-terms',
  dpa: 'https://www.anthropic.com/legal/data-processing-addendum',
}

const Out = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer">
    {children}
  </a>
)

// The privacy note, in plain words, from Settings and the screenshot step. Every sentence is
// true of the code (see AGENTS.md, Privacy) or of the page it links to; change both together.
// `section`: "storage" opens at "What stays on this phone" (Home's Home Screen tip).
export function PrivacyScreen({
  onBack,
  onWeek,
  section,
}: {
  onBack: () => void
  onWeek: () => void
  section?: 'storage'
}) {
  const storage = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (section !== 'storage') return
    storage.current?.scrollIntoView({ block: 'start' })
    storage.current?.focus()
  }, [section])
  return (
    <div className="screen">
      <StatusBar />
      <Header onBack={onBack} onWeek={onWeek} />
      <main className="content privacy-content">
        <h1>Privacy</h1>
        <section className="privacy-short" aria-labelledby="privacy-short">
          <h2 id="privacy-short">Short version</h2>
          <ul>
            <li>Your plans stay on this phone.</li>
            <li>A screenshot or your week goes to the AI only when you tap.</li>
            <li>Nothing you send is saved on our server.</li>
          </ul>
        </section>
        <section aria-labelledby="privacy-ai">
          <h2 id="privacy-ai">What goes to the AI, and when</h2>
          <ul>
            <li>
              A screenshot, only when you tap Continue after adding one. Gonna makes it smaller
              first. With AI reading off in Settings, no screenshot is ever sent.
            </li>
            <li>
              Your week, only when you tap “Read my week”: what you typed or said, today’s date, and
              the week Gonna already has.
            </li>
            <li>
              Both go through Gonna’s server to Anthropic’s AI, Claude, and the answer comes back.
              Your plans and reel links are never sent.
            </li>
            <li>
              When you talk instead of typing, your browser turns your voice into text. Some
              browsers send the recording to a server to do that (
              <Out href={privacyLinks.speech}>MDN: SpeechRecognition</Out>).
            </li>
          </ul>
        </section>
        <section aria-labelledby="privacy-server">
          <h2 id="privacy-server">What Gonna’s server keeps</h2>
          <ul>
            <li>
              Nothing you send is saved. The server logs the size of each AI reply, and an error
              code when a read fails, never your screenshot, your words or what the AI read.
            </li>
            <li>
              Your IP address is used to count requests (at most 60 an hour). The count stays in the
              server’s memory for up to an hour and isn’t written anywhere.
            </li>
            <li>
              Gonna’s host, Vercel, keeps its own request logs, which include IP addresses (
              <Out href={privacyLinks.vercel}>Vercel Privacy Notice</Out>).
            </li>
          </ul>
        </section>
        <section aria-labelledby="privacy-storage">
          <h2 id="privacy-storage" ref={storage} tabIndex={-1}>
            What stays on this phone
          </h2>
          <ul>
            <li>
              Your plans, your week, your settings and a small copy of each screenshot are kept in
              this browser on this phone. They’re on no server, so nobody else can see them, not
              even the person who built Gonna.
            </li>
            <li>
              They stay until you delete them (Settings → Delete all my data) or clear your
              browser’s data. Safari may also clear them if you don’t open Gonna for 7 days, unless
              you’ve added it to your Home Screen (
              <Out href={privacyLinks.webkit}>
                WebKit: 7-Day Cap on All Script-Writeable Storage
              </Out>
              ).
            </li>
            <li>“Add to calendar” makes the calendar file on this phone. Nothing is sent.</li>
          </ul>
        </section>
        <section aria-labelledby="privacy-anthropic">
          <h2 id="privacy-anthropic">Anthropic</h2>
          <ul>
            <li>
              Anthropic’s commercial terms say: “Anthropic may not train models on Customer Content
              from Services.” Data sent to Anthropic is handled under its Data Processing Addendum (
              <Out href={privacyLinks.terms}>Commercial Terms</Out>,{' '}
              <Out href={privacyLinks.dpa}>Data Processing Addendum</Out>).
            </li>
          </ul>
        </section>
      </main>
    </div>
  )
}
