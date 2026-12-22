// Server-only: reads ANTHROPIC_API_KEY from the environment. Never import this from client code.
import Anthropic from '@anthropic-ai/sdk'
import { guardRequest } from '@/lib/api-guard'
import { failureReason, invalidOutput, missingOutput, unusableStopReason } from '@/lib/log-safe'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

const model = 'claude-opus-5-5'

const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const maxImageBytes = 8 * 1024 * 1024
const extractionKeys = ['name', 'type', 'area', 'hours', 'cost', 'dates'] as const

const readError = 'The screenshot could not be read.'
const invalidError = 'Invalid screenshot.'

// `type` is a fixed category, never text copied from the image. '' means nothing visible
// shows what kind of place or plan it is.
const typeCategories = [
  'bakery',
  'café',
  'restaurant',
  'event',
  'museum',
  'outdoors',
  'trip',
  'activity',
  'other',
] as const
const typeValues = new Set<string>(['', ...typeCategories])

const systemPrompt = `Read a screenshot of an Instagram reel. Use only words and tags visibly present in the screenshot. Never infer, identify, or guess missing details. For every field that is not explicitly shown, return an empty value, empty source, and confidence 0. A source must be the exact visible words or tag relied on, copied verbatim. Dates includes any visible date or date-related wording as one string. Type is the one field whose value is not copied from the screenshot: it must be exactly one of these categories: ${typeCategories.join(', ')}. Choose the category the visible words or tags clearly support, or other if they support none of the rest, and put those visible words or tag, copied verbatim, in source as the evidence. If nothing visible shows what kind of place or plan it is, return an empty type.`
const userPrompt = 'Extract the visible plan details from this screenshot.'

type ImageMediaType = 'image/jpeg' | 'image/png' | 'image/webp'

type ExtractedField = {
  value: string
  source: string
  confidence: number
}

type ReelExtraction = Record<(typeof extractionKeys)[number], ExtractedField>

// Claude structured outputs don't accept numeric `minimum`/`maximum`, so the 0–1 range
// is stated in the description and enforced by isExtraction below.
const fieldSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['value', 'source', 'confidence'],
  properties: {
    value: { type: 'string' },
    source: { type: 'string' },
    confidence: { type: 'number', description: 'Between 0 and 1.' },
  },
} as const

const typeFieldSchema = {
  ...fieldSchema,
  properties: {
    ...fieldSchema.properties,
    value: { type: 'string', enum: ['', ...typeCategories] },
  },
} as const

const reelPlanSchema = {
  type: 'object',
  additionalProperties: false,
  required: [...extractionKeys],
  properties: {
    name: fieldSchema,
    type: typeFieldSchema,
    area: fieldSchema,
    hours: fieldSchema,
    cost: fieldSchema,
    dates: fieldSchema,
  },
}

function isExtraction(value: unknown): value is ReelExtraction {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  const type = record.type as Record<string, unknown> | undefined
  if (!type || !typeValues.has(type.value as string)) return false
  return extractionKeys.every((key) => {
    const field = record[key] as Record<string, unknown> | undefined
    return (
      field &&
      typeof field.value === 'string' &&
      typeof field.source === 'string' &&
      typeof field.confidence === 'number' &&
      field.confidence >= 0 &&
      field.confidence <= 1
    )
  })
}

export async function POST(request: Request) {
  // Other websites and too many requests from one IP are refused before anything is spent.
  const refused = guardRequest(request)
  if (refused) return refused

  const apiKey = process.env.ANTHROPIC_API_KEY
  if (!apiKey) {
    console.error('ANTHROPIC_API_KEY is not configured.')
    return Response.json({ error: readError }, { status: 503 })
  }

  let image: File
  try {
    const formData = await request.formData()
    const value = formData.get('image')
    if (!(value instanceof File)) {
      return Response.json({ error: invalidError }, { status: 400 })
    }
    image = value
  } catch {
    return Response.json({ error: invalidError }, { status: 400 })
  }

  if (!allowedImageTypes.has(image.type) || image.size === 0 || image.size > maxImageBytes) {
    return Response.json({ error: invalidError }, { status: 400 })
  }

  const base64 = Buffer.from(await image.arrayBuffer()).toString('base64')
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
        format: { type: 'json_schema', schema: reelPlanSchema },
      },
      system: systemPrompt,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: image.type as ImageMediaType, data: base64 },
            },
            { type: 'text', text: userPrompt },
          ],
        },
      ],
    })

    // Sizes only (no content), to keep max_tokens about twice the largest real reply.
    console.info(
      `analyze-reel: output_tokens=${message.usage.output_tokens} stop_reason=${message.stop_reason}`,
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

    const result: unknown = JSON.parse(outputText)
    if (!isExtraction(result)) {
      throw new Error(invalidOutput)
    }

    return Response.json(result)
  } catch (error) {
    // Log only identifiers. Never log the key, the image or the API error message.
    if (error instanceof Anthropic.APIConnectionError) {
      console.error(`Claude request failed before a response (${error.constructor.name}).`)
    } else if (error instanceof Anthropic.APIError) {
      console.error(
        `Claude request failed with status ${error.status} (type: ${error.type ?? 'none'}, request id: ${error.requestID ?? 'none'}).`,
      )
    } else {
      console.error(
        `Reel analysis failed before a valid result was returned (${failureReason(error)}).`,
      )
    }
    return Response.json({ error: readError }, { status: 502 })
  }
}
