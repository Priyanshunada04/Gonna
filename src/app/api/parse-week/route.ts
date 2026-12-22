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
import { guardRequest } from '@/lib/api-guard'
import { failureReason, invalidOutput, missingOutput, unusableStopReason } from '@/lib/log-safe'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const model = 'claude-opus-5-5'

const readError = 'The week could not be read.'
const invalidError = 'Invalid week.'

export async function POST(request: Request) {
  // Other websites and too many requests from one IP are refused before anything is spent.
  const refused = guardRequest(request)
  if (refused) return refused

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
      // The largest measured reply was 1,089 output tokens (reasoning included) for the
      // 330-character sample week (Dec 1, 2026, after the prompt change). Weeks can be up
      // to 2,000 characters, so this leaves room for a long one. Check the output_tokens
      // log before lowering it.
      max_tokens: 4096,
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

    // Sizes only (no content), to keep max_tokens about twice the largest real reply.
    console.info(
      `parse-week: output_tokens=${message.usage.output_tokens} stop_reason=${message.stop_reason}`,
    )

    if (message.stop_reason === 'refusal' || message.stop_reason === 'max_tokens') {
      throw new Error(unusableStopReason(message.stop_reason))
    }

    const outputText = message.content
      .map((block) => (block.type === 'text' ? block.text : ''))
      .join('')
    if (!outputText) {
      throw new Error(missingOutput)
    }

    const reply = checkWeekReply(JSON.parse(outputText), week)
    if (!reply) {
      throw new Error(invalidOutput)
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
        `Week parsing failed before a valid result was returned (${failureReason(error)}).`,
      )
    }
    return Response.json({ error: readError }, { status: 502 })
  }
}
