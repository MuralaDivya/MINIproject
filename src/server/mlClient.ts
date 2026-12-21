import { predictCareerFamilyWithLocalML, SOC_MAJOR_GROUP_NAMES, trainCareerMLModels } from './mlEngine.js';

const DEFAULT_TIMEOUT_MS = 450;
let pythonOfflineUntil = 0;

export function getMlServiceUrl(): string | null {
  const raw = process.env.ML_SERVICE_URL?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return raw.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

export function isMlServiceConfigured(): boolean {
  return getMlServiceUrl() !== null;
}

export async function checkPythonMlServiceHealth(forceCheck: boolean = false): Promise<{
  configured: boolean;
  reachable: boolean;
  url: string | null;
  modelLoaded: boolean;
}> {
  const url = getMlServiceUrl();
  if (!url) {
    return { configured: false, reachable: false, url: null, modelLoaded: false };
  }
  if (!forceCheck && Date.now() < pythonOfflineUntil) {
    return { configured: true, reachable: false, url, modelLoaded: false };
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), DEFAULT_TIMEOUT_MS);
    const res = await fetch(`${url}/health`, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) {
      pythonOfflineUntil = Date.now() + 30000;
      return { configured: true, reachable: false, url, modelLoaded: false };
    }
    const data = (await res.json()) as { status?: string; model_loaded?: boolean };
    pythonOfflineUntil = 0;
    return {
      configured: true,
      reachable: true,
      url,
      modelLoaded: Boolean(data.model_loaded)
    };
  } catch {
    pythonOfflineUntil = Date.now() + 30000;
    return { configured: true, reachable: false, url, modelLoaded: false };
  }
}

export async function computeRemoteEmbedSimilarities(
  queryText: string,
  candidateTexts: string[]
): Promise<{
  usedRemoteService: boolean;
  similarities: number[] | null;
}> {
  const url = getMlServiceUrl();
  if (!url || Date.now() < pythonOfflineUntil) {
    return { usedRemoteService: false, similarities: null };
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), DEFAULT_TIMEOUT_MS);
    const res = await fetch(`${url}/embed-similarity`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query_text: queryText, candidate_texts: candidateTexts }),
      signal: ctrl.signal
    });
    clearTimeout(timer);
    if (!res.ok) {
      pythonOfflineUntil = Date.now() + 30000;
      return { usedRemoteService: false, similarities: null };
    }
    const data = (await res.json()) as { similarities?: number[] };
    if (Array.isArray(data.similarities) && data.similarities.length === candidateTexts.length) {
      pythonOfflineUntil = 0;
      return { usedRemoteService: true, similarities: data.similarities };
    }
    return { usedRemoteService: false, similarities: null };
  } catch {
    pythonOfflineUntil = Date.now() + 30000;
    return { usedRemoteService: false, similarities: null };
  }
}

export async function getMLSystemStatus() {
  const pythonStatus = await checkPythonMlServiceHealth(true);
  const localArtifact = await trainCareerMLModels(false);
  return {
    pythonMlService: pythonStatus,
    localTypeScriptMl: {
      active: true,
      version: localArtifact.version,
      trainedAt: localArtifact.trainedAt,
      metrics: localArtifact.metrics
    }
  };
}

export async function predictCareerFamily(profileText: string) {
  const url = getMlServiceUrl();
  if (url && Date.now() >= pythonOfflineUntil) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), DEFAULT_TIMEOUT_MS);
      const res = await fetch(`${url}/predict-career`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: profileText, top_k: 4 }),
        signal: ctrl.signal
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as {
          predictions?: Array<{ soc_major_group?: string; probability?: number }>;
        };
        if (Array.isArray(data.predictions) && data.predictions.length > 0) {
          pythonOfflineUntil = 0;
          return data.predictions.map((p) => {
            const soc = String(p.soc_major_group || '');
            return {
              socMajorGroup: soc,
              groupName: SOC_MAJOR_GROUP_NAMES[soc] || soc,
              probability: Number(Number(p.probability || 0).toFixed(4))
            };
          });
        }
      } else {
        pythonOfflineUntil = Date.now() + 30000;
      }
    } catch {
      pythonOfflineUntil = Date.now() + 30000;
    }
  }
  return predictCareerFamilyWithLocalML(profileText, 4);
}
