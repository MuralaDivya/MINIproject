import { CareerRecommendation } from '../types/index.js';

export function hasOccupationSkillData(
  rec: Pick<CareerRecommendation, 'skillDataAvailable' | 'requiredSkills'>
): boolean {
  if (typeof rec.skillDataAvailable === 'boolean') {
    return rec.skillDataAvailable;
  }
  return Array.isArray(rec.requiredSkills) && rec.requiredSkills.length > 0;
}

export function formatMissingSkillsSummary(
  rec: Pick<CareerRecommendation, 'skillDataAvailable' | 'requiredSkills' | 'missingSkills'>,
  maxCount = 4
): string {
  if (!hasOccupationSkillData(rec)) {
    return 'Skill requirements unavailable in local ESCO dataset (not a zero-skill gap)';
  }
  if (!rec.missingSkills || rec.missingSkills.length === 0) {
    return 'Zero skill gap — all listed skills covered';
  }
  return rec.missingSkills.slice(0, maxCount).join(', ');
}

export interface WhatIfTargetOption {
  occupationCode: string;
  title: string;
  matchScore?: number;
  datasetSource: string;
  isCrosswalkAlternative?: boolean;
}

export function buildWhatIfTargetOptions(recommendations: CareerRecommendation[]): {
  primaryOptions: WhatIfTargetOption[];
  crosswalkOptions: WhatIfTargetOption[];
} {
  const seenCodes = new Set<string>();
  const primaryOptions: WhatIfTargetOption[] = [];
  const crosswalkOptions: WhatIfTargetOption[] = [];

  for (const rec of recommendations) {
    seenCodes.add(rec.occupationCode);
    primaryOptions.push({
      occupationCode: rec.occupationCode,
      title: rec.title,
      matchScore: rec.matchScore,
      datasetSource: rec.datasetSource
    });
  }

  for (const rec of recommendations) {
    const alt = rec.onetAlternative;
    if (alt && alt.occupationCode && !seenCodes.has(alt.occupationCode)) {
      seenCodes.add(alt.occupationCode);
      crosswalkOptions.push({
        occupationCode: alt.occupationCode,
        title: alt.title,
        matchScore: alt.matchScore,
        datasetSource: 'O*NET 29.1',
        isCrosswalkAlternative: true
      });
    }
  }

  return { primaryOptions, crosswalkOptions };
}

export function resolveAlternativeWhatIfSelection(
  alt: NonNullable<CareerRecommendation['onetAlternative']>,
  recommendations: CareerRecommendation[]
): { nextCode: string; nextSkillsInput: string } {
  const matchedRec = recommendations.find((r) => r.occupationCode === alt.occupationCode);
  const candidateMissing =
    (matchedRec?.missingSkills && matchedRec.missingSkills.length > 0
      ? matchedRec.missingSkills
      : alt.missingSkills) || [];
  return {
    nextCode: alt.occupationCode,
    nextSkillsInput: candidateMissing.slice(0, 2).join(', ')
  };
}

export interface IngestionSummaryPayload {
  onetOccupationsCount?: number;
  escoOccupationsCount?: number;
  ncoOccupationsCount?: number;
  totalOccupations?: number;
}

export function computeIngestedOccupationsTotal(summary?: IngestionSummaryPayload | null): number {
  if (!summary) return 0;
  const hasPerDatasetCounts =
    summary.onetOccupationsCount != null ||
    summary.escoOccupationsCount != null ||
    summary.ncoOccupationsCount != null;

  if (hasPerDatasetCounts) {
    return (
      Number(summary.onetOccupationsCount ?? 0) +
      Number(summary.escoOccupationsCount ?? 0) +
      Number(summary.ncoOccupationsCount ?? 0)
    );
  }
  return Number(summary.totalOccupations ?? 0);
}

export function formatIngestionSuccessMessage(data: {
  summary?: IngestionSummaryPayload | null;
  kgStats?: { totalNodes?: number } | null;
}): string {
  const totalOccupations = computeIngestedOccupationsTotal(data?.summary);
  const totalNodes = Number(data?.kgStats?.totalNodes ?? 0);
  return `Clean dataset re-ingestion completed (${totalOccupations} occupations, ${totalNodes} KG nodes).`;
}

export function formatOccupationProvenance(
  datasetSource: string,
  code: string
): {
  standardLabel: string;
  codeLabel: string;
  provenanceNote: string;
  referenceUrl?: string;
} {
  const src = (datasetSource || '').trim();
  const cleanCode = (code || '').trim();
  if (src.toUpperCase().startsWith('O*NET')) {
    return {
      standardLabel: 'U.S. O*NET Occupational Standard',
      codeLabel: cleanCode,
      provenanceNote: `Benchmarked against O*NET occupational profile ${cleanCode}.`,
      referenceUrl: cleanCode
        ? `https://www.onetonline.org/link/summary/${encodeURIComponent(cleanCode)}`
        : undefined
    };
  }
  if (src.toUpperCase().startsWith('ESCO')) {
    return {
      standardLabel: 'European ESCO Classification',
      codeLabel: cleanCode,
      provenanceNote: `Benchmarked against European ESCO occupation profile ${cleanCode}.`,
      referenceUrl: 'https://esco.ec.europa.eu/en/classification/occupation'
    };
  }
  return {
    standardLabel: src || 'Occupational Standard',
    codeLabel: cleanCode,
    provenanceNote: cleanCode ? `Occupational reference code ${cleanCode}.` : 'Occupational competency profile.'
  };
}

export function formatSkillGapReason(reason: string): string {
  if (!reason) return '';
  return reason
    .replace(/Required by O\*NET[\d.\s]*standard\s*\([^)]*\)\s*and not yet on your profile\.?/i, 'Key occupational competency not yet verified on your profile.')
    .replace(/Required by [A-Za-z0-9*.\-\s]+standard\s*\(taxonomy list\)\s*and not yet on your profile\.?/i, 'Listed in the occupational framework; not yet on your profile.')
    .replace(/\(taxonomy list\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function classifyLearningResourceType(resource: {
  title: string;
  provider: string;
  url: string;
}): 'Documentation' | 'Interactive Course' | 'Tutorial' | 'Video Training' | 'Reference' {
  const combined = `${resource.title} ${resource.provider} ${resource.url}`.toLowerCase();
  if (/video/.test(combined)) return 'Video Training';
  if (/curriculum|learning path|learn guide|crash course|training|freecodecamp|khan academy|skills boost|sqlbolt/.test(combined)) {
    return 'Interactive Course';
  }
  if (/tutorial|getting started/.test(combined)) return 'Tutorial';
  if (/docs|documentation|mdn|python\.org\/3|postgresql\.org\/docs|pandas\.pydata\.org/.test(combined)) {
    return 'Documentation';
  }
  return 'Reference';
}

