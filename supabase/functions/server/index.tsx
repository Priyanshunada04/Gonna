import { Hono } from 'npm:hono'
import { cors } from 'npm:hono/cors'
import { logger } from 'npm:hono/logger'
const app = new Hono()

const allowedImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const maxImageBytes = 8 * 1024 * 1024
const extractionKeys = ['name', 'type', 'area', 'hours', 'cost', 'dates'] as const

type ExtractedField = {
  value: string
  source: string
  confidence: number
}

type ReelExtraction = Record<(typeof extractionKeys)[number], ExtractedField>

const fieldSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['value', 'source', 'confidence'],
  properties: {
    value: { type: 'string' },
    source: { type: 'string' },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
  },
} as const

function isExtraction(value: unknown): value is ReelExtraction {
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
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

function toBase64(bytes: Uint8Array) {
  let binary = ''
  const chunkSize = 0x8000
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize))
  }
  return btoa(binary)
}

// Enable logger
app.use('*', logger(console.log))

// Enable CORS for all routes and methods
app.use(
  '/*',
  cors({
    origin: '*',
    allowHeaders: ['Content-Type', 'Authorization', 'apikey'],
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    exposeHeaders: ['Content-Length'],
    maxAge: 600,
  }),
)

// Health check endpoint
app.get('/make-server-ba442e6f/health', (c) => {
  return c.json({ status: 'ok' })
})

app.post('/make-server-ba442e6f/analyze-reel', async (c) => {
  const apiKey = Deno.env.get('OPENAI_API_KEY')
  if (!apiKey) {
    console.error('OPENAI_API_KEY is not configured.')
    return c.json({ error: 'The screenshot could not be read.' }, 503)
  }

  let image: File
  try {
    const formData = await c.req.raw.formData()
    const value = formData.get('image')
    if (!(value instanceof File)) {
      return c.json({ error: 'Invalid screenshot.' }, 400)
    }
    image = value
  } catch {
    return c.json({ error: 'Invalid screenshot.' }, 400)
  }

  if (!allowedImageTypes.has(image.type) || image.size === 0 || image.size > maxImageBytes) {
    return c.json({ error: 'Invalid screenshot.' }, 400)
  }

  const bytes = new Uint8Array(await image.arrayBuffer())
  const imageURL = `data:${image.type};base64,${toBase64(bytes)}`

  try {
    const aiResponse = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'gpt-4.1-mini',
        messages: [
          {
            role: 'system',
            content:
              'Read a screenshot of an Instagram reel. Use only words and tags visibly present in the screenshot. Never infer, identify, or guess missing details. For every field that is not explicitly shown, return an empty value, empty source, and confidence 0. A source must be the exact visible words or tag relied on, copied verbatim. Dates includes any visible date or date-related wording as one string.',
          },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: 'Extract the visible plan details from this screenshot.',
              },
              { type: 'image_url', image_url: { url: imageURL, detail: 'high' } },
            ],
          },
        ],
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'reel_plan',
            strict: true,
            schema: {
              type: 'object',
              additionalProperties: false,
              required: extractionKeys,
              properties: {
                name: fieldSchema,
                type: fieldSchema,
                area: fieldSchema,
                hours: fieldSchema,
                cost: fieldSchema,
                dates: fieldSchema,
              },
            },
          },
        },
      }),
    })

    if (!aiResponse.ok) {
      console.error(`OpenAI request failed with status ${aiResponse.status}.`)
      return c.json({ error: 'The screenshot could not be read.' }, 502)
    }

    const response = (await aiResponse.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const outputText = response.choices?.[0]?.message?.content
    if (!outputText) {
      throw new Error('Missing structured output')
    }

    const result: unknown = JSON.parse(outputText)
    if (!isExtraction(result)) {
      throw new Error('Invalid structured output')
    }

    return c.json(result)
  } catch {
    console.error('Reel analysis failed before a valid result was returned.')
    return c.json({ error: 'The screenshot could not be read.' }, 502)
  }
})

Deno.serve(app.fetch)
