// Server-only: reads ANTHROPIC_API_KEY from the environment. Never import this from client code.
// POST { text, today, current } → a checked WeekReply (see src/lib/parse-week.ts).
import Anthropic from '@anthropic-ai/sdk'
import {
  checkWeekReply,
  checkWeekRequest,
  parseWeekSystemPrompt,
  parseWeekUserPrompt,
  weekReplySchema,
} from '@/lib/parse-week'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const model = 'claude-opus-5-5'

const readError = 'The week could not be read.'
const invalidError = 'Invalid week.'

export async function POST(request: Request) {
  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    console.error('ANTHROPIC_API_KEY is not configured.')
    return Response.json({ error: readError }, { status: 503 })
  }

  let week: ReturnType<typeof checkWeekRequest>
  try {
    week = checkWeekRequest(await request.json())
  } catch {
    week = null
  }
  if (!week) return Response.json({ error: invalidError }, { status: 400 })

  // Stay inside Vercel's 60 s function limit: two attempts of at most 25 s each.
  const client = new Anthropic({ apiKey, timeout: 25_000, maxRetries: 1 })

  try {
    const message = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      // If a safety classifier declines, the API retries on a fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: {
        effort: 'medium',
        format: { type: 'json_schema', schema: weekReplySchema },
      },
      system: parseWeekSystemPrompt,
      messages: [{ role: 'user', content: parseWeekUserPrompt(week) }],
    })

    if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') {
      throw new Error(`Unusable stop reason: ${message.stop_reason}`)
    }

    const outputText = message.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('')
    if (!outputText) {
      throw new Error('Missing structured output')
    }

    const reply = checkWeekReply(JSON.parse(outputText), week)
    if (!reply) {
      throw new Error('Invalid structured output')
    }

    return Response.json(reply)
  } catch (error) {
    // Log only identifiers. Never log the key, the text or the API error message.
    if (error instanceof Anthropic.APIConnectionError) {
      console.error(`Claude request failed before a response (${error.constructor.name}).`)
    } else if (error instanceof Anthropic.APIError) {
      console.error(
        `Claude request failed with status ${error.status} (type: ${error.type ?? 'none'}, request id: ${error.requestID ?? 'none'}).`,
      )
    } else {
      console.error(
        `Week parsing failed before a valid result was returned (${error instanceof Error ? error.message.slice(0, 80) : 'unknown'}).`,
      )
    }
    return Response.json({ error: readError }, { status: 502 })
  }
}
