export type ExtractedKey = 'name' | 'type' | 'area' | 'hours' | 'cost' | 'dates'

export type ExtractedField = { value: string; source: string; confidence: number }

export type ReelExtraction = Record<ExtractedKey, ExtractedField>

export type EditableExtraction = Record<ExtractedKey, string>

export const extractionKeys: ExtractedKey[] = ['name', 'type', 'area', 'hours', 'cost', 'dates']

export const emptyExtraction = (): ReelExtraction =>
  Object.fromEntries(
    extractionKeys.map((key) => [key, { value: '', source: '', confidence: 0 }]),
  ) as ReelExtraction

export const analyzeReelURL = '/api/analyze-reel'
