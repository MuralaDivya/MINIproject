import { getDatabase, getLatestAssessmentScores } from './db.js';
import { UserProfile, CareerRecommendation, SkillGapItem, WhatIfSimulationResult } from '../types/index.js';
import {
  areSkillsEquivalent,
  canonicalizeSkill,
  containsSkillPhrase,
  tokenizeText
} from './skillNormalizer.js';
import {
  buildSkillEvidenceMap,
  findBestEvidenceForSkill,
  LatestAssessmentSummary
} from './evidenceEngine.js';
import {
  buildSparseTfidfVector,
  sparseCosineSimilarity,
  trainCareerMLModels
} from './mlEngine.js';
import { computeRemoteEmbedSimilarities } from './mlClient.js';
import { getSkillDegreeCentralityMap } from './knowledgeGraphEngine.js';

interface RawOccupationRow {
  id: string;
  code: string;
  title: string;
  dataset_source: string;
  description: string;
  skills_json: string;
  source_uri?: string;
  salary_median?: number;
  job_growth?: string;
}

interface IndexedOccupation {
  row: RawOccupationRow;
  occSkills: string[];
  canonicalOccSkills: string[];
  skillWeights: Map<string, { importanceScore: number | null; levelScore: number | null; skillType: string }>;
  tf: Map<string, number>;
  docLen: number;
  tfidfVec: Map<number, number>;
}

interface CorpusBM25Index {
  docs: IndexedOccupation[];
  docsByCode: Map<string, IndexedOccupation>;
  docsById: Map<string, IndexedOccupation>;
  crosswalkEscoToOnet: Map<string, string>;
  idf: Map<string, number>;
  avgDocLen: number;
}

let cachedIndex: CorpusBM25Index | null = null;

export function invalidateOccupationIndexCache() {
  cachedIndex = null;
}

async function getBM25Index(): Promise<CorpusBM25Index> {
  if (cachedIndex) return cachedIndex;

  const mlArtifact = await trainCareerMLModels(false);
  const db = await getDatabase();

  // Load real O*NET / ESCO skill importance & level pairs from occupation_skills
  const occSkillStmt = db.prepare(`
    SELECT occupation_id, canonical_skill, importance_score, level_score, skill_type
    FROM occupation_skills
  `);
  const weightsByOcc = new Map<
    string,
    Map<string, { importanceScore: number | null; levelScore: number | null; skillType: string }>
  >();
  while (occSkillStmt.step()) {
    const r = occSkillStmt.getAsObject();
    const oid = String(r.occupation_id);
    const canon = String(r.canonical_skill || '');
    if (!canon) continue;
    if (!weightsByOcc.has(oid)) weightsByOcc.set(oid, new Map());
    weightsByOcc.get(oid)!.set(canon, {
      importanceScore: r.importance_score !== null && r.importance_score !== undefined ? Number(r.importance_score) : null,
      levelScore: r.level_score !== null && r.level_score !== undefined ? Number(r.level_score) : null,
      skillType: String(r.skill_type || 'technology')
    });
  }
  occSkillStmt.free();

  // Load verified O*NET <-> ESCO crosswalks
  const crosswalkEscoToOnet = new Map<string, { onetCode: string; confidence: number }>();
  try {
    const cwStmt = db.prepare(`
      SELECT source_code, target_code, confidence
      FROM crosswalks
      WHERE source_taxonomy = 'O*NET 29.1' AND target_taxonomy = 'ESCO v1.1'
    `);
    while (cwStmt.step()) {
      const r = cwStmt.getAsObject();
      const escoCode = String(r.target_code || '').trim();
      const onetCode = String(r.source_code || '').trim();
      const conf = Number(r.confidence ?? 0);
      if (!escoCode || !onetCode) continue;
      const existing = crosswalkEscoToOnet.get(escoCode);
      if (!existing || conf > existing.confidence) {
        crosswalkEscoToOnet.set(escoCode, { onetCode, confidence: conf });
      }
    }
    cwStmt.free();
  } catch {
    // crosswalks table may not exist in older minimal DBs
  }

  const stmt = db.prepare(`
    SELECT id, code, title, dataset_source, description, skills_json, source_uri, salary_median, job_growth
    FROM occupations
  `);

  const docs: IndexedOccupation[] = [];
  const docsByCode = new Map<string, IndexedOccupation>();
  const docsById = new Map<string, IndexedOccupation>();
  const df = new Map<string, number>();
  let totalDocLen = 0;

  while (stmt.step()) {
    const row = stmt.getAsObject() as unknown as RawOccupationRow;
    let occSkills: string[] = [];
    try {
      occSkills = JSON.parse((row.skills_json as string) || '[]');
    } catch {
      occSkills = [];
    }
    const canonicalOccSkills = occSkills.map((s) => canonicalizeSkill(s));

    const tf = new Map<string, number>();
    const addWeightedTokens = (text: string, weight: number) => {
      const tokens = tokenizeText(text);
      for (const tok of tokens) {
        tf.set(tok, (tf.get(tok) || 0) + weight);
      }
    };

    // Weight title 3x, structured skills 2x, description 1x
    addWeightedTokens(row.title || '', 3);
    addWeightedTokens(canonicalOccSkills.join(' '), 2);
    addWeightedTokens(row.description || '', 1);

    let docLen = 0;
    for (const [term, count] of tf.entries()) {
      docLen += count;
      df.set(term, (df.get(term) || 0) + 1);
    }

    const tfidfText = `${row.title || ''} ${canonicalOccSkills.join(' ')} ${row.description || ''}`;
    const tfidfVec = buildSparseTfidfVector(tfidfText, mlArtifact.vocab, mlArtifact.idf);

    totalDocLen += docLen;
    const indexedDoc: IndexedOccupation = {
      row,
      occSkills,
      canonicalOccSkills,
      skillWeights: weightsByOcc.get(row.id) || new Map(),
      tf,
      docLen,
      tfidfVec
    };
    docs.push(indexedDoc);
    docsByCode.set(String(row.code || '').toLowerCase(), indexedDoc);
    docsById.set(String(row.id || '').toLowerCase(), indexedDoc);
  }
  stmt.free();

  const N = Math.max(1, docs.length);
  const idf = new Map<string, number>();
  for (const [term, docFreq] of df.entries()) {
    idf.set(term, Math.log(1 + (N - docFreq + 0.5) / (docFreq + 0.5)));
  }

  const cwSimpleMap = new Map<string, string>();
  for (const [escoCode, info] of crosswalkEscoToOnet.entries()) {
    cwSimpleMap.set(escoCode.toLowerCase(), info.onetCode);
  }

  cachedIndex = {
    docs,
    docsByCode,
    docsById,
    crosswalkEscoToOnet: cwSimpleMap,
    idf,
    avgDocLen: totalDocLen / N
  };
  return cachedIndex;
}

function computeBM25RawScore(
  queryTokens: string[],
  doc: IndexedOccupation,
  idf: Map<string, number>,
  avgDocLen: number
): number {
  const k1 = 1.5;
  const b = 0.75;
  let score = 0;
  const seen = new Set<string>();

  for (const qTerm of queryTokens) {
    if (seen.has(qTerm)) continue;
    seen.add(qTerm);
    const freq = doc.tf.get(qTerm);
    if (!freq) continue;
    const termIdf = idf.get(qTerm) || 0;
    const numerator = freq * (k1 + 1);
    const denominator = freq + k1 * (1 - b + b * (doc.docLen / Math.max(1, avgDocLen)));
    score += termIdf * (numerator / denominator);
  }
  return score;
}

export async function searchOccupationsList(query: string = '', limit: number = 25): Promise<Array<{
  id: string;
  code: string;
  title: string;
  datasetSource: string;
  skillsCount: number;
}>> {
  const db = await getDatabase();
  const q = query.trim();

  const stmt = q
    ? db.prepare(`
        SELECT id, code, title, dataset_source, skills_json
        FROM occupations
        WHERE title LIKE :q OR code LIKE :q OR description LIKE :q
        ORDER BY CASE WHEN dataset_source = 'O*NET 29.1' THEN 0 ELSE 1 END, title ASC
        LIMIT :limit
      `)
    : db.prepare(`
        SELECT id, code, title, dataset_source, skills_json
        FROM occupations
        WHERE dataset_source = 'O*NET 29.1'
        ORDER BY title ASC
        LIMIT :limit
      `);

  if (q) {
    stmt.bind({ ':q': `%${q}%`, ':limit': limit });
  } else {
    stmt.bind({ ':limit': limit });
  }

  const list: Array<{ id: string; code: string; title: string; datasetSource: string; skillsCount: number }> = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    let skillsCount = 0;
    try {
      skillsCount = JSON.parse((row.skills_json as string) || '[]').length;
    } catch {
      skillsCount = 0;
    }
    list.push({
      id: String(row.id),
      code: String(row.code),
      title: String(row.title),
      datasetSource: String(row.dataset_source),
      skillsCount
    });
  }
  stmt.free();
  return list;
}

export interface MatchOptions {
  mode?: 'hybrid_kg' | 'bm25_only' | 'tfidf_cosine_only' | 'naive_baseline';
  useHybridBm25?: boolean;
  useEvidenceWeighting?: boolean;
  useKgBoost?: boolean;
  assessmentsOverride?: LatestAssessmentSummary;
}

interface ProfileScoringContext {
  profile: UserProfile;
  mode: NonNullable<MatchOptions['mode']>;
  useHybridBm25: boolean;
  useEvidenceWeighting: boolean;
  useKgBoost: boolean;
  index: CorpusBM25Index;
  kgCentrality: Map<string, number>;
  evidenceMap: ReturnType<typeof buildSkillEvidenceMap>;
  evidenceList: Array<ReturnType<typeof buildSkillEvidenceMap> extends Map<any, infer V> ? V : never>;
  avgProfileConfidence: number;
  evidenceConfidencePercent: number;
  queryCombinedText: string;
  queryTokens: string[];
  queryTfidfVec: Map<number, number>;
}

interface ScoredOccupationCandidate {
  doc: IndexedOccupation;
  matchedSkills: string[];
  verifiedMatchedSkills: string[];
  selfReportedMatchedSkills: string[];
  missingSkills: string[];
  skillCoverageScore: number;
  bm25Score: number;
  tfidfCosineScore: number;
  semanticSimilarity: number;
  profileRelevanceScore: number;
  interestAlignmentScore: number;
  evidenceFactor: number;
  kgCentralityBoost: number;
  matchScore: number;
  isTargetRelated: boolean;
}

async function buildProfileScoringContext(
  profile: UserProfile,
  options: MatchOptions = {}
): Promise<ProfileScoringContext> {
  const mode = options.mode || 'hybrid_kg';
  const useHybridBm25 = options.useHybridBm25 !== false && mode !== 'naive_baseline';
  const useEvidenceWeighting = options.useEvidenceWeighting !== false && mode !== 'naive_baseline';
  const useKgBoost = options.useKgBoost !== false && mode === 'hybrid_kg';

  const latestAssessments =
    options.assessmentsOverride !== undefined
      ? options.assessmentsOverride
      : await getLatestAssessmentScores(profile.id);

  const evidenceMap = buildSkillEvidenceMap(profile, latestAssessments);
  const index = await getBM25Index();
  const mlArtifact = await trainCareerMLModels(false);
  const kgCentrality = useKgBoost ? await getSkillDegreeCentralityMap() : new Map<string, number>();

  const queryParts = [
    ...profile.technicalSkills.map((s) => canonicalizeSkill(s)),
    ...profile.softSkills.map((s) => canonicalizeSkill(s)),
    ...profile.domains,
    ...profile.interests,
    profile.targetCareer,
    profile.headline
  ];
  const queryCombinedText = queryParts.join(' ');
  const queryTokens = tokenizeText(queryCombinedText);
  const queryTfidfVec = buildSparseTfidfVector(queryCombinedText, mlArtifact.vocab, mlArtifact.idf);

  const evidenceList = Array.from(evidenceMap.values());
  const avgProfileConfidence =
    evidenceList.length > 0
      ? evidenceList.reduce((acc, item) => acc + item.confidence, 0) / evidenceList.length
      : 0.35;
  const evidenceConfidencePercent = Math.round(avgProfileConfidence * 100);

  return {
    profile,
    mode,
    useHybridBm25,
    useEvidenceWeighting,
    useKgBoost,
    index,
    kgCentrality,
    evidenceMap,
    evidenceList,
    avgProfileConfidence,
    evidenceConfidencePercent,
    queryCombinedText,
    queryTokens,
    queryTfidfVec
  };
}

function scoreOccupationDoc(doc: IndexedOccupation, ctx: ProfileScoringContext): ScoredOccupationCandidate {
  const { row, occSkills, canonicalOccSkills, skillWeights, tfidfVec } = doc;
  const {
    profile,
    mode,
    useHybridBm25,
    useEvidenceWeighting,
    useKgBoost,
    index,
    kgCentrality,
    evidenceMap,
    evidenceList,
    avgProfileConfidence,
    evidenceConfidencePercent,
    queryTokens,
    queryTfidfVec
  } = ctx;

  // 1. Canonical + Evidence-Weighted + O*NET Importance Weighted Skill Ontology Matching
  const matched: string[] = [];
  const verifiedMatched: string[] = [];
  const selfReportedMatched: string[] = [];
  const missing: string[] = [];

  let weightedMatchedSum = 0;
  let totalSlotWeight = 0;
  let confidenceSum = 0;
  let centralitySum = 0;
  const maxSlots = Math.min(14, occSkills.length);

  for (let i = 0; i < occSkills.length; i++) {
    const skill = occSkills[i];
    const canonicalSkill = canonicalOccSkills[i];
    const realWeight = skillWeights.get(canonicalSkill);
    const baseWeight = realWeight?.importanceScore
      ? realWeight.importanceScore / 3.0
      : i < 4
      ? 1.35
      : i < 10
      ? 1.05
      : 0.85;

    if (i < maxSlots) {
      totalSlotWeight += baseWeight;
    }

    let ev = evidenceMap.get(canonicalSkill) || null;
    if (!ev) {
      for (const rec of evidenceList) {
        if (areSkillsEquivalent(rec.skillName, skill)) {
          if (!ev || rec.confidence > ev.confidence) {
            ev = rec;
          }
        }
      }
    }

    if (ev) {
      matched.push(skill);
      confidenceSum += ev.confidence;
      centralitySum += kgCentrality.get(canonicalSkill) || 0;

      if (ev.tier === 'verified' || ev.tier === 'corroborated') {
        verifiedMatched.push(skill);
      } else {
        selfReportedMatched.push(skill);
      }

      const effectiveWeight = useEvidenceWeighting ? baseWeight * (0.7 + 0.3 * ev.confidence) : baseWeight;
      weightedMatchedSum += effectiveWeight;
    } else {
      missing.push(skill);
    }
  }

  const skillCoverageScore =
    totalSlotWeight > 0 ? Math.min(100, Math.round((weightedMatchedSum / totalSlotWeight) * 100)) : 0;
  const avgMatchedConfidence =
    matched.length > 0 ? Number((confidenceSum / matched.length).toFixed(2)) : avgProfileConfidence;

  // 2. Real BM25 Lexical Score (distinct from Vector Cosine)
  let bm25Score = 0;
  if (useHybridBm25) {
    const rawBm25 = computeBM25RawScore(queryTokens, doc, index.idf, index.avgDocLen);
    bm25Score = Math.min(98, Math.round((rawBm25 / (rawBm25 + 6.0)) * 100));
  } else {
    const occText = `${row.title} ${row.description || ''}`.toLowerCase();
    let tokenMatches = 0;
    for (const token of new Set(queryTokens)) {
      if (containsSkillPhrase(occText, token)) {
        tokenMatches += token.length >= 5 ? 2 : 1;
      }
    }
    bm25Score = Math.min(95, Math.max(10, Math.round(15 + tokenMatches * 7)));
  }

  // 3. Real Sparse TF-IDF Word+Char N-gram Vector Cosine Similarity [0..100]
  const rawCosine = sparseCosineSimilarity(queryTfidfVec, tfidfVec);
  const tfidfCosineScore = Math.min(98, Math.round(rawCosine * 135));

  // 4. Target career & profile relevance
  const lowerTitle = row.title.toLowerCase();
  const targetLower = profile.targetCareer.toLowerCase().trim();
  const targetWords = tokenizeText(targetLower);
  const titleWords = new Set(tokenizeText(lowerTitle));
  const sharedTitleTokens = targetWords.filter((w) => titleWords.has(w)).length;

  const isTargetRelated =
    targetLower.length > 2 &&
    (containsSkillPhrase(lowerTitle, targetLower) || sharedTitleTokens >= 1);

  const profileRelevanceScore = isTargetRelated
    ? Math.min(96, 62 + sharedTitleTokens * 10 + matched.length * 3)
    : Math.min(82, Math.max(20, 26 + matched.length * 6));

  // 5. Domain / Interest Alignment
  const occTextCombined = `${row.title} ${row.description || ''}`;
  const hasDomainMatch = [...(profile.domains || []), ...(profile.interests || [])].some(
    (d) => d.trim().length >= 3 && containsSkillPhrase(occTextCombined, d)
  );
  const interestAlignmentScore = hasDomainMatch ? 85 : 48;

  // 6. KG Skill Centrality Boost (capped at +4 points)
  const kgCentralityBoost =
    useKgBoost && matched.length > 0
      ? Number(Math.min(4, (centralitySum / matched.length) * 6).toFixed(1))
      : 0;

  // 7. Distinct Scoring Modes
  const evidenceScoreComponent = useEvidenceWeighting ? evidenceConfidencePercent : 50;
  let matchScore = 0;

  if (mode === 'bm25_only') {
    matchScore = bm25Score;
  } else if (mode === 'tfidf_cosine_only') {
    matchScore = tfidfCosineScore;
  } else {
    matchScore =
      occSkills.length > 0
        ? Math.min(
            99,
            Math.round(
              skillCoverageScore * 0.40 +
                bm25Score * 0.20 +
                tfidfCosineScore * 0.15 +
                profileRelevanceScore * 0.12 +
                interestAlignmentScore * 0.06 +
                evidenceScoreComponent * 0.07 +
                kgCentralityBoost
            )
          )
        : Math.min(
            99,
            Math.round(
              bm25Score * 0.35 +
                tfidfCosineScore * 0.30 +
                profileRelevanceScore * 0.18 +
                interestAlignmentScore * 0.10 +
                evidenceScoreComponent * 0.07
            )
          );
  }

  return {
    doc,
    matchedSkills: matched,
    verifiedMatchedSkills: verifiedMatched,
    selfReportedMatchedSkills: selfReportedMatched,
    missingSkills: missing,
    skillCoverageScore,
    bm25Score,
    tfidfCosineScore,
    semanticSimilarity: tfidfCosineScore,
    profileRelevanceScore,
    interestAlignmentScore,
    evidenceFactor: avgMatchedConfidence,
    kgCentralityBoost,
    matchScore,
    isTargetRelated
  };
}

function findOnetAlternativeForDoc(
  doc: IndexedOccupation,
  ctx: ProfileScoringContext
): CareerRecommendation['onetAlternative'] {
  if (doc.occSkills.length > 0) return null;

  // 1. Prefer verified KG crosswalk (O*NET 29.1 <-> ESCO v1.1)
  const crosswalkCode = ctx.index.crosswalkEscoToOnet.get(doc.row.code.toLowerCase());
  let altDoc = crosswalkCode ? ctx.index.docsByCode.get(crosswalkCode.toLowerCase()) : undefined;

  // 2. Fallback to high-similarity O*NET role with real required skills if no crosswalk row exists
  if (!altDoc || altDoc.occSkills.length === 0) {
    const normalizeStem = (t: string) =>
      t
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length > 2)
        .map((w) => (w.endsWith('s') && w.length > 4 ? w.slice(0, -1) : w));
    const escoTokens = new Set(normalizeStem(doc.row.title || ''));
    let bestScore = 0;

    if (escoTokens.size > 0) {
      for (const candidate of ctx.index.docs) {
        if (candidate.row.dataset_source !== 'O*NET 29.1' || candidate.occSkills.length === 0) continue;
        const onetTokens = new Set(normalizeStem(candidate.row.title || ''));
        if (onetTokens.size === 0) continue;
        let inter = 0;
        for (const tok of escoTokens) {
          if (onetTokens.has(tok)) inter++;
        }
        if (inter === 0) continue;
        const jaccard = inter / (escoTokens.size + onetTokens.size - inter);
        if (jaccard >= 0.55 && jaccard > bestScore) {
          bestScore = jaccard;
          altDoc = candidate;
        }
      }
    }
  }

  if (!altDoc || altDoc.occSkills.length === 0) return null;
  const altScored = scoreOccupationDoc(altDoc, ctx);
  return {
    occupationCode: altDoc.row.code,
    title: altDoc.row.title,
    missingSkills: altScored.missingSkills.slice(0, 8),
    matchScore: altScored.matchScore
  };
}

export async function matchCareersAgainstKnowledgeBase(
  profile: UserProfile,
  limit: number = 10,
  options: MatchOptions = {}
): Promise<CareerRecommendation[]> {
  const hasAnySkills =
    profile.technicalSkills.length > 0 ||
    profile.softSkills.length > 0 ||
    profile.targetCareer.trim().length > 0 ||
    profile.domains.length > 0;

  if (!hasAnySkills) {
    return [];
  }

  const ctx = await buildProfileScoringContext(profile, options);
  const candidates: ScoredOccupationCandidate[] = [];

  for (const doc of ctx.index.docs) {
    const scored = scoreOccupationDoc(doc, ctx);
    if (
      scored.matchScore >= 32 ||
      scored.matchedSkills.length >= 2 ||
      scored.isTargetRelated ||
      ctx.mode === 'bm25_only' ||
      ctx.mode === 'tfidf_cosine_only'
    ) {
      candidates.push(scored);
    }
  }

  candidates.sort((a, b) => b.matchScore - a.matchScore);
  const topResults = candidates.slice(0, limit);

  // Optionally enrich top candidates with Python FastAPI semantic service (:8001) when live
  let semanticMethod: CareerRecommendation['semanticMethod'] = 'tfidf_char_ngram_cosine';
  if (topResults.length > 0 && ctx.mode === 'hybrid_kg') {
    const remoteRes = await computeRemoteEmbedSimilarities(
      ctx.queryCombinedText,
      topResults.map((c) => `${c.doc.row.title} ${c.doc.occSkills.join(' ')} ${c.doc.row.description}`)
    );
    if (remoteRes.usedRemoteService && remoteRes.similarities) {
      semanticMethod = 'ml_service_embedding';
      for (let i = 0; i < topResults.length; i++) {
        topResults[i].semanticSimilarity = Math.round(remoteRes.similarities[i] * 100);
      }
    }
  }

  return topResults.map((c, idx) => {
    const row = c.doc.row;
    const skillDataAvailable = c.doc.occSkills.length > 0;
    const hasMatchedSkills = c.matchedSkills.length > 0;
    const verifiedNote =
      c.verifiedMatchedSkills.length > 0
        ? ` (${c.verifiedMatchedSkills.length} verified via projects, experience, certifications, or assessments)`
        : '';

    const whyRecommended = hasMatchedSkills
      ? `Matches ${c.matchedSkills.length} required skills${verifiedNote}: ${c.matchedSkills.slice(0, 3).join(', ')}.`
      : `Matches occupational description & vector profile (${row.dataset_source}).`;

    const nextAction =
      c.missingSkills.length > 0
        ? `Learn "${c.missingSkills[0]}" to close the top skill gap for this role.`
        : !skillDataAvailable
        ? 'Skill requirements are unavailable in the local ESCO file; inspect an O*NET crosswalk for detailed required skills.'
        : c.selfReportedMatchedSkills.length > 0
        ? `Add a project or assessment verifying "${c.selfReportedMatchedSkills[0]}" to strengthen your evidence.`
        : 'Compare your projects and certifications against this role description.';

    const onetAlternative = !skillDataAvailable ? findOnetAlternativeForDoc(c.doc, ctx) : null;

    return {
      id: `rec_${row.id}_${idx}`,
      occupationCode: row.code,
      title: row.title,
      datasetSource: row.dataset_source as CareerRecommendation['datasetSource'],
      matchScore: c.matchScore,
      lexicalScore: c.bm25Score,
      bm25Score: c.bm25Score,
      tfidfCosineScore: c.tfidfCosineScore,
      semanticSimilarity: c.semanticSimilarity,
      semanticMethod,
      skillCoverageScore: c.skillCoverageScore,
      profileRelevanceScore: c.profileRelevanceScore,
      interestAlignmentScore: c.interestAlignmentScore,
      evidenceFactor: c.evidenceFactor,
      kgCentralityBoost: c.kgCentralityBoost,
      matchedSkills: c.matchedSkills,
      verifiedMatchedSkills: c.verifiedMatchedSkills,
      selfReportedMatchedSkills: c.selfReportedMatchedSkills,
      missingSkills: c.missingSkills.slice(0, 8),
      requiredSkills: [...c.matchedSkills, ...c.missingSkills].slice(0, 10),
      skillDataAvailable,
      onetAlternative,
      whyRecommended,
      nextRecommendedAction: nextAction,
      scoreBreakdown: {
        skillCoverage: c.skillCoverageScore,
        lexicalBm25: c.bm25Score,
        semanticVector: c.semanticSimilarity,
        profileRelevance: c.profileRelevanceScore,
        interestAlignment: c.interestAlignmentScore,
        evidenceConfidence: ctx.evidenceConfidencePercent
      },
      salaryMedianUsd: row.salary_median || undefined,
      jobGrowthRate: row.job_growth || undefined
    };
  });
}

export async function matchCareersNaiveBaseline(
  profile: UserProfile,
  limit: number = 10
): Promise<CareerRecommendation[]> {
  return matchCareersAgainstKnowledgeBase(profile, limit, {
    mode: 'naive_baseline',
    useHybridBm25: false,
    useEvidenceWeighting: false,
    useKgBoost: false,
    assessmentsOverride: {}
  });
}

/**
 * Interactive "What-If" Skill Impact Simulation using the real single-occupation scoring engine.
 * Always evaluates the exact requested occupation without truncating to top-N or substituting another role.
 */
export async function simulateWhatIfSkills(
  profile: UserProfile,
  addedSkills: string[],
  targetOccupationCode: string
): Promise<WhatIfSimulationResult> {
  const targetClean = targetOccupationCode.trim();
  if (!targetClean) {
    throw new Error('Target occupation code is required for What-If simulation.');
  }

  const index = await getBM25Index();
  const targetLower = targetClean.toLowerCase();

  const targetDoc =
    index.docsByCode.get(targetLower) ||
    index.docsById.get(targetLower) ||
    index.docs.find((d) => d.row.title.toLowerCase() === targetLower);

  if (!targetDoc) {
    throw new Error(`Target occupation "${targetClean}" was not found.`);
  }

  const cleanedAdded = addedSkills.map((s) => s.trim()).filter(Boolean);
  const simulatedProfile: UserProfile = {
    ...profile,
    technicalSkills: Array.from(new Set([...(profile.technicalSkills || []), ...cleanedAdded]))
  };

  const beforeCtx = await buildProfileScoringContext(profile, { mode: 'hybrid_kg' });
  const afterCtx = await buildProfileScoringContext(simulatedProfile, { mode: 'hybrid_kg' });
  // Keep evidence confidence baseline stable across hypothetical skill additions so unverified
  // newly-simulated skills cannot artificially dilute prior verified evidence confidence.
  afterCtx.evidenceConfidencePercent = Math.max(
    beforeCtx.evidenceConfidencePercent,
    afterCtx.evidenceConfidencePercent
  );

  const beforeScored = scoreOccupationDoc(targetDoc, beforeCtx);
  const afterScored = scoreOccupationDoc(targetDoc, afterCtx);

  const beforeSet = new Set(beforeScored.matchedSkills.map((s) => canonicalizeSkill(s)));
  const newlyMatched = afterScored.matchedSkills.filter((s) => !beforeSet.has(canonicalizeSkill(s)));

  return {
    addedSkills: cleanedAdded,
    targetOccupationCode: targetDoc.row.code,
    targetOccupationTitle: targetDoc.row.title,
    beforeMatchScore: beforeScored.matchScore,
    afterMatchScore: afterScored.matchScore,
    delta: afterScored.matchScore - beforeScored.matchScore,
    beforeSkillCoverage: beforeScored.skillCoverageScore,
    afterSkillCoverage: afterScored.skillCoverageScore,
    newlyMatchedSkills: newlyMatched,
    remainingMissingSkills: afterScored.missingSkills.slice(0, 8),
    skillDataAvailable: targetDoc.occSkills.length > 0
  };
}

export async function calculateDetailedSkillGap(
  profile: UserProfile,
  targetOccupationCodeOrId: string
): Promise<{
  occupation: { title: string; code: string; datasetSource: string; description: string; sourceUri?: string };
  strongSkills: SkillGapItem[];
  moderateSkills: SkillGapItem[];
  missingSkills: SkillGapItem[];
  totalRequiredCount: number;
  gapCoveragePercent: number;
}> {
  const db = await getDatabase();
  const targetClean = targetOccupationCodeOrId.trim();

  let row: RawOccupationRow | null = null;
  if (targetClean) {
    const stmt = db.prepare(`
      SELECT id, code, title, dataset_source, description, skills_json, source_uri
      FROM occupations
      WHERE code = :target OR id = :target OR title LIKE :likeTarget
      ORDER BY CASE WHEN skills_json != '[]' THEN 0 ELSE 1 END
      LIMIT 1
    `);
    stmt.bind({ ':target': targetClean, ':likeTarget': `%${targetClean}%` });
    if (stmt.step()) {
      row = stmt.getAsObject() as unknown as RawOccupationRow;
    }
    stmt.free();
  }

  if (!row) {
    const fallbackStmt = db.prepare(
      `SELECT id, code, title, dataset_source, description, skills_json, source_uri FROM occupations WHERE title LIKE '%Data Scientist%' OR title LIKE '%Business Intelligence%' LIMIT 1`
    );
    if (fallbackStmt.step()) {
      row = fallbackStmt.getAsObject() as unknown as RawOccupationRow;
    }
    fallbackStmt.free();
  }

  // Load real O*NET IM & LV scores from occupation_skills
  const realWeights = new Map<
    string,
    { importanceScore: number | null; levelScore: number | null; skillType: string }
  >();
  if (row?.id) {
    const wStmt = db.prepare(
      `SELECT canonical_skill, importance_score, level_score, skill_type FROM occupation_skills WHERE occupation_id = :occId`
    );
    wStmt.bind({ ':occId': row.id });
    while (wStmt.step()) {
      const r = wStmt.getAsObject();
      realWeights.set(String(r.canonical_skill || ''), {
        importanceScore: r.importance_score !== null && r.importance_score !== undefined ? Number(r.importance_score) : null,
        levelScore: r.level_score !== null && r.level_score !== undefined ? Number(r.level_score) : null,
        skillType: String(r.skill_type || '')
      });
    }
    wStmt.free();
  }

  const occSkills: string[] = row ? JSON.parse(row.skills_json || '[]') : [];
  const latestAssessments = await getLatestAssessmentScores(profile.id);
  const evidenceMap = buildSkillEvidenceMap(profile, latestAssessments);

  const userTech = profile.technicalSkills || [];
  const userSoft = profile.softSkills || [];

  const strongSkills: SkillGapItem[] = [];
  const moderateSkills: SkillGapItem[] = [];
  const missingSkills: SkillGapItem[] = [];

  for (let i = 0; i < occSkills.length; i++) {
    const skill = occSkills[i];
    const canon = canonicalizeSkill(skill);
    const weightInfo = realWeights.get(canon);
    const impScore = weightInfo?.importanceScore ?? null;
    const lvlScore = weightInfo?.levelScore ?? null;
    const prioritySource: SkillGapItem['prioritySource'] =
      impScore !== null
        ? row?.dataset_source === 'ESCO v1.1'
          ? 'esco_relation'
          : 'onet_importance'
        : 'dataset_order';

    const importance: SkillGapItem['importance'] =
      impScore !== null
        ? impScore >= 4.0
          ? 'critical'
          : impScore >= 3.25
          ? 'high'
          : 'medium'
        : i < 4
        ? 'critical'
        : i < 9
        ? 'high'
        : 'medium';

    const ev = findBestEvidenceForSkill(evidenceMap, skill);
    const inTech = userTech.some((u) => areSkillsEquivalent(u, skill));
    const inSoft = userSoft.some((u) => areSkillsEquivalent(u, skill));

    if (inTech && ev) {
      strongSkills.push({
        skillName: skill,
        canonicalName: canon,
        status: 'strong',
        importance,
        importanceScore: impScore,
        levelScore: lvlScore,
        prioritySource,
        evidenceTier: ev.tier,
        evidenceConfidence: ev.confidence,
        evidenceSources: ev.sources,
        reason:
          ev.tier === 'verified' || ev.tier === 'corroborated'
            ? `Backed by ${ev.sources[0]} (confidence ${Math.round(ev.confidence * 100)}%).`
            : 'Listed in your technical skills (self-reported — add a project or assessment to verify).'
      });
    } else if (inSoft || ev) {
      moderateSkills.push({
        skillName: skill,
        canonicalName: canon,
        status: 'moderate',
        importance,
        importanceScore: impScore,
        levelScore: lvlScore,
        prioritySource,
        evidenceTier: ev?.tier || 'claimed',
        evidenceConfidence: ev?.confidence || 0.35,
        evidenceSources: ev?.sources || ['Soft skill overlap'],
        reason: 'Partially covered by your interpersonal or adjacent skills.'
      });
    } else {
      missingSkills.push({
        skillName: skill,
        canonicalName: canon,
        status: 'missing',
        importance,
        importanceScore: impScore,
        levelScore: lvlScore,
        prioritySource,
        evidenceTier: 'missing',
        evidenceConfidence: 0,
        evidenceSources: [],
        reason: `Required by ${row?.dataset_source || 'occupational'} standard (${impScore !== null ? `O*NET Importance ${impScore}/5.0` : 'taxonomy list'}) and not yet on your profile.`
      });
    }
  }

  const totalRequired = occSkills.length;
  const gapCoverage =
    totalRequired > 0
      ? Math.round(((strongSkills.length + moderateSkills.length * 0.5) / totalRequired) * 100)
      : 0;

  return {
    occupation: {
      title: row?.title || 'Target Occupation',
      code: row?.code || targetOccupationCodeOrId,
      datasetSource: row?.dataset_source || 'O*NET 29.1',
      description: row?.description || 'Occupational classification standard.',
      sourceUri: row?.source_uri
    },
    strongSkills,
    moderateSkills,
    missingSkills,
    totalRequiredCount: totalRequired,
    gapCoveragePercent: Math.min(100, gapCoverage)
  };
}
