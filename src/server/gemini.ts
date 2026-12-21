import { GoogleGenAI } from '@google/genai';

let aiClient: GoogleGenAI | null = null;

export const GEMINI_TEXT_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_GEMINI_TIMEOUT_MS = 9000;

export function getGeminiTimeoutMs(overrideMs?: number): number {
  if (typeof overrideMs === 'number' && Number.isFinite(overrideMs) && overrideMs >= 10) {
    return Math.round(overrideMs);
  }
  const envRaw = process.env.GEMINI_TIMEOUT_MS;
  if (envRaw) {
    const parsed = Number(envRaw);
    if (Number.isFinite(parsed) && parsed >= 10) {
      return Math.round(parsed);
    }
  }
  return DEFAULT_GEMINI_TIMEOUT_MS;
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key.trim() !== '' && key !== 'MY_GEMINI_API_KEY');
}

export function sanitizeGeminiErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Gemini request failed');
  return raw
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .replace(/(key|apiKey|token)=([^&\s]+)/gi, '$1=[REDACTED]')
    .slice(0, 240);
}

export function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY || '';
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: getGeminiTimeoutMs(),
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });
  }
  return aiClient;
}

export interface GeminiModelsLike {
  generateContent(params: {
    model: string;
    contents: string;
    config?: Record<string, any>;
  }): Promise<{ text?: string }>;
}

export interface GeminiClientLike {
  models: GeminiModelsLike;
}

export interface GeminiTextRequestOptions {
  prompt: string;
  systemInstruction?: string;
  responseMimeType?: string;
  timeoutMs?: number;
  model?: string;
  client?: GeminiClientLike;
}

export async function generateGeminiText(options: GeminiTextRequestOptions): Promise<string> {
  if (!options.client && !isGeminiConfigured()) {
    throw new Error('Gemini API key is not configured in Settings > Secrets.');
  }

  const ai = options.client || getGeminiClient();
  const effectiveTimeoutMs = getGeminiTimeoutMs(options.timeoutMs);
  const controller = new AbortController();
  const timeoutError = new Error(`Gemini request timed out after ${effectiveTimeoutMs}ms.`);
  timeoutError.name = 'AbortError';

  let timer: NodeJS.Timeout | null = null;
  const abortPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      try {
        controller.abort(timeoutError);
      } catch {
        // Ignore abort errors
      }
      reject(timeoutError);
    }, effectiveTimeoutMs);
  });

  const config: Record<string, any> = {
    abortSignal: controller.signal,
    httpOptions: { timeout: effectiveTimeoutMs }
  };
  if (options.systemInstruction) {
    config.systemInstruction = options.systemInstruction;
  }
  if (options.responseMimeType) {
    config.responseMimeType = options.responseMimeType;
  }

  const sdkPromise = ai.models.generateContent({
    model: options.model || GEMINI_TEXT_MODEL,
    contents: options.prompt,
    config
  });

  // Prevent unhandled rejection if sdkPromise settles after timeout race finishes
  sdkPromise.catch(() => {});

  try {
    const response = await Promise.race([sdkPromise, abortPromise]);
    if (response && typeof response.text === 'string' && response.text.trim()) {
      return response.text;
    }
    throw new Error('Empty response returned from Gemini.');
  } finally {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }
}

function isAbortOrTimeoutError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === 'AbortError' || /timed out|aborted/i.test(err.message);
}

export async function generateExplainableGuidance(
  prompt: string,
  systemInstruction?: string,
  options: { timeoutMs?: number; client?: GeminiClientLike } = {}
): Promise<string> {
  if (!options.client && !isGeminiConfigured()) {
    throw new Error('Gemini API key is not configured in Settings > Secrets.');
  }

  const sysInst =
    systemInstruction ||
    'You are the CareerIQ AI Career Assistant. Provide clear, plain-English, accurate career guidance based strictly on the user profile and occupational data provided. Never invent jobs, qualifications, resource URLs, or model scores.';

  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await generateGeminiText({
        prompt,
        systemInstruction: sysInst,
        timeoutMs: options.timeoutMs,
        client: options.client
      });
    } catch (err: unknown) {
      lastError = err;
      // Fail immediately on timeout/abort so requests remain strictly bounded
      if (isAbortOrTimeoutError(err)) {
        break;
      }
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
  }

  throw new Error(sanitizeGeminiErrorMessage(lastError));
}
