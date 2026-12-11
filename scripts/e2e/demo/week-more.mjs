// Demo click-through. Section 8, part 2: more My week cases.
import { check, snap, text, browser, newPage } from './lib.mjs'
import { openMyWeek } from './week-lib.mjs'

export async function run() {
  {
    console.log('\n== My week: mic')
    const { context, page, errors } = await newPage()
    // A stand-in for the browser's speech recognition: words while listening, final on stop.
    await page.addInitScript(() => {
      window.SpeechRecognition = class {
        start() {
          setTimeout(
            () =>
              this.onresult?.({
                resultIndex: 0,
                results: [{ isFinal: false, 0: { transcript: 'monday gym' } }],
              }),
            50,
          )
        }
        stop() {
          this.onresult?.({
            resultIndex: 0,
            results: [{ isFinal: true, 0: { transcript: 'monday gym 7 to 8' } }],
          })
          this.onend?.()
        }
      }
    })
    await openMyWeek(page)
    const mic = page.getByRole('button', { name: 'Start talking' })
    const micBox = await mic.boundingBox()
    check(
      'mic is the big first action',
      micBox.width >= 72 && micBox.height >= 72,
      JSON.stringify(micBox),
    )
    check('no text box until asked', (await page.locator('#week-text').count()) === 0)
    check('Tap to talk', (await text(page, '.voice-status')) === 'Tap to talk')
    await mic.click()
    await page
      .locator('.transcript-box .interim', { hasText: 'monday gym' })
      .waitFor({ timeout: 2000 })
      .catch(() => {})
    check(
      'Listening… tap to stop',
      (await text(page, '.voice-status')) === 'Listening… tap to stop',
    )
    check(
      'live transcript while listening',
      (await text(page, '.transcript-box .interim')) === 'monday gym',
    )
    check(
      'transcript is announced',
      (await page.locator('.transcript-box [aria-live]').count()) === 1 &&
        (await page.locator('.voice-status[aria-live]').count()) === 1,
    )
    check(
      'can’t send while listening, and says why',
      (await page.getByRole('button', { name: 'Read my week' }).isDisabled()) &&
        (await text(page, '#read-hint')) === 'Tap stop to check what I heard first.',
    )
    await snap(page, 'week-mic')
    await page.getByRole('button', { name: 'Stop', exact: true }).click()
    check(
      'words land in an editable box',
      (await page.inputValue('#week-text')) === 'monday gym 7 to 8' &&
        (await page.locator('#week-text').isEditable()) &&
        (await text(page, 'label[for=week-text]')) === 'Check what I heard, then send it',
    )
    check('transcript closes', (await page.locator('.transcript-box').count()) === 0)
    check(
      'Read my week ready',
      await page.getByRole('button', { name: 'Read my week' }).isEnabled(),
    )
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()

    // The browser ends sessions on its own: listening carries on, nothing is lost or doubled.
    const flaky = await newPage()
    await flaky.page.addInitScript(() => {
      window.__speechSessions = 0
      window.SpeechRecognition = class {
        start() {
          const session = ++window.__speechSessions
          if (session === 1) {
            setTimeout(() => this.onstart?.(), 20)
            // Final words, the same final again (Chrome on Android), then words in progress,
            // then the browser ends the session by itself.
            setTimeout(() => {
              const first = { isFinal: true, 0: { transcript: 'gym monday 7 to 8' } }
              this.onresult?.({ resultIndex: 0, results: [first] })
              this.onresult?.({ resultIndex: 0, results: [first] })
              this.onresult?.({
                resultIndex: 1,
                results: [first, { isFinal: false, 0: { transcript: 'library 10' } }],
              })
              this.onend?.()
            }, 60)
          } else {
            setTimeout(() => this.onstart?.(), 20)
            setTimeout(
              () =>
                this.onresult?.({
                  resultIndex: 0,
                  results: [{ isFinal: true, 0: { transcript: 'to 2' } }],
                }),
              60,
            )
          }
        }
        stop() {
          setTimeout(() => this.onend?.(), 10)
        }
      }
    })
    await openMyWeek(flaky.page)
    await flaky.page.getByRole('button', { name: 'Start talking' }).click()
    check(
      'says the mic is getting ready until it records',
      (await text(flaky.page, '.voice-status')) === 'Getting the mic ready…',
    )
    await flaky.page
      .locator('.transcript-box p', { hasText: 'to 2' })
      .waitFor({ timeout: 2000 })
      .catch(() => {})
    check(
      'keeps listening when the browser ends a session',
      (await flaky.page.evaluate(() => window.__speechSessions)) === 2 &&
        (await text(flaky.page, '.voice-status')) === 'Listening… tap to stop',
    )
    await flaky.page.getByRole('button', { name: 'Stop', exact: true }).click()
    await flaky.page
      .locator('#week-text')
      .waitFor({ timeout: 2000 })
      .catch(() => {})
    check(
      'every word kept once, across sessions',
      (await flaky.page.inputValue('#week-text').catch(() => '')) ===
        'gym monday 7 to 8 library 10 to 2',
      await flaky.page.inputValue('#week-text').catch(() => '(no box)'),
    )
    check('no page errors', flaky.errors.length === 0, flaky.errors.join(' | '))
    await flaky.context.close()

    // Reduced motion: no pulse while listening.
    const calm = await newPage()
    await calm.page.emulateMedia({ reducedMotion: 'reduce' })
    await calm.page.addInitScript(() => {
      window.SpeechRecognition = class {
        start() {}
        stop() {
          this.onend?.()
        }
      }
    })
    await openMyWeek(calm.page)
    await calm.page.getByRole('button', { name: 'Start talking' }).click()
    check(
      'no pulse with reduced motion',
      (await calm.page
        .locator('.mic-button')
        .evaluate((button) => getComputedStyle(button, '::after').animationName)) === 'none',
    )
    await calm.context.close()

    // Typing instead.
    const typed = await newPage()
    await openMyWeek(typed.page)
    await typed.page.getByRole('button', { name: 'or type it instead' }).click()
    // Focus moves in once React has drawn the box (a timer after the click); wait for it.
    await typed.page
      .waitForFunction(() => document.activeElement?.id === 'week-text', null, { timeout: 2000 })
      .catch(() => {})
    check(
      'or type it instead: a labeled box, focused',
      (await text(typed.page, 'label[for=week-text]')) === 'Your week, in your words' &&
        (await typed.page.evaluate(() => document.activeElement?.id)) === 'week-text',
    )
    await typed.context.close()

    // Mic permission denied: the text box, with a line saying why.
    const denied = await newPage()
    await denied.page.addInitScript(() => {
      window.SpeechRecognition = class {
        start() {
          setTimeout(() => {
            this.onerror?.({ error: 'not-allowed' })
            this.onend?.()
          }, 20)
        }
        stop() {}
      }
    })
    await openMyWeek(denied.page)
    await denied.page.getByRole('button', { name: 'Start talking' }).click()
    await denied.page
      .locator('.voice-fallback')
      .waitFor({ timeout: 2000 })
      .catch(() => {})
    check(
      'permission denied: type instead',
      (await text(denied.page, '.voice-fallback')) ===
        'Voice isn’t available here. Type your week instead.' &&
        (await denied.page.locator('#week-text').count()) === 1 &&
        (await denied.page.locator('.mic-button').count()) === 0,
    )
    await denied.context.close()

    const hidden = await newPage()
    await hidden.page.addInitScript(() => {
      for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
        Object.defineProperty(window, name, { value: undefined, configurable: true })
      }
    })
    await openMyWeek(hidden.page)
    // Known only once the page has loaded.
    await hidden.page
      .locator('.voice-fallback')
      .waitFor({ timeout: 5000 })
      .catch(() => {})
    check(
      'no mic without speech recognition',
      (await hidden.page.locator('.mic-button').count()) === 0,
    )
    check(
      'text box shown directly, with why',
      (await hidden.page.locator('#week-text').count()) === 1 &&
        (await text(hidden.page, '.voice-fallback')) ===
          'Voice isn’t available here. Type your week instead.',
    )
    await hidden.context.close()
  }
}
