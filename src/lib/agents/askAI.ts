/* eslint-disable @typescript-eslint/no-explicit-any */
import { GoogleGenAI, type GenerateContentParameters } from '@google/genai'

type Limits = { attempts: number; eachMs: number; totalMs: number }

// Checks that decide whether something goes public. Routes using this allow
// themselves 60 seconds, which must also cover loading photos and saving.
const THOROUGH: Limits = { attempts: 3, eachMs: 25_000, totalMs: 40_000 }
// Nice-to-haves with a good fallback: don't keep anyone waiting.
export const QUICK: Limits = { attempts: 2, eachMs: 10_000, totalMs: 14_000 }

const REFUSALS = ['SAFETY', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII', 'IMAGE_SAFETY', 'IMAGE_PROHIBITED_CONTENT']

class FinalError extends Error {}

function worthRetrying(err: unknown): boolean {
  if (err instanceof FinalError) return false
  const status = (err as { status?: unknown })?.status
  // No status means it never got an answer: a dropped connection or a timeout.
  return typeof status !== 'number' || status === 408 || status === 429 || status >= 500
}

// Asks the AI, trying again if the service has a brief problem. It never asks
// again once there is an answer, even an unwelcome one: that would let someone
// keep trying until a bad listing got through.
async function ask<T>(request: Omit<GenerateContentParameters, 'model'>, read: (text: string) => T, limits: Limits): Promise<T> {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! })
  const deadline = Date.now() + limits.totalMs

  for (let attempt = 1; ; attempt++) {
    try {
      const timeout = Math.min(limits.eachMs, deadline - Date.now())
      const result = await ai.models.generateContent({
        ...request,
        model: 'gemini-flash-latest',
        config: { ...request.config, abortSignal: AbortSignal.timeout(timeout) },
      })
      const finish = result.candidates?.[0]?.finishReason
      if (result.promptFeedback?.blockReason || (finish && REFUSALS.includes(finish))) {
        throw new FinalError(`The AI refused this content: ${result.promptFeedback?.blockReason ?? finish}`)
      }
      return read(result.text ?? '')
    } catch (err) {
      const wait = 500 * 3 ** (attempt - 1) + Math.random() * 250
      // Leave enough time for another try to be worth starting.
      const outOfTime = Date.now() + wait + 3_000 > deadline
      if (attempt >= limits.attempts || outOfTime || !worthRetrying(err)) throw err
      console.warn(`AI attempt ${attempt} failed, trying again:`, String((err as Error)?.message ?? err).slice(0, 200))
      await new Promise((resolve) => setTimeout(resolve, wait))
    }
  }
}

// For requests with a responseSchema. A reply that is cut off or missing
// something the schema requires counts as a failed attempt.
export function askAIForJson(request: Omit<GenerateContentParameters, 'model'>, limits = THOROUGH): Promise<any> {
  const required = (request.config?.responseSchema as { required?: string[] } | undefined)?.required ?? []
  return ask(request, (text) => {
    const raw = JSON.parse(text)
    const missing = required.filter((key) => raw?.[key] === undefined || raw[key] === null)
    if (missing.length > 0) throw new Error(`The AI left out: ${missing.join(', ')}`)
    return raw
  }, limits)
}

export function askAIForText(request: Omit<GenerateContentParameters, 'model'>, limits = THOROUGH): Promise<string> {
  return ask(request, (text) => {
    if (!text.trim()) throw new Error('The AI sent an empty reply')
    return text.trim()
  }, limits)
}
