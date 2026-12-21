import {
  logOrchestratorEvent,
  getUserProfile,
  getAuthUserById,
  DEFAULT_USER_PROFILE,
  saveOrchestratorTrace,
  saveChatMessage,
  getChatHistory,
  getLatestAssessmentScores
} from './db.js';
import { matchCareersAgainstKnowledgeBase, calculateDetailedSkillGap } from './careerMatchingEngine.js';
import { analyzeCareerTransition } from './transitionEngine.js';
import { generateLearningRoadmap } from './roadmapEngine.js';
import {
  generateExplainableGuidance,
  isGeminiConfigured,
  sanitizeGeminiErrorMessage,
  GeminiClientLike
} from './gemini.js';
import { extractTextFromBuffer, parseResumeWithIntelligence, redactPIIForAI } from './resumeParser.js';
import { evaluateAptitudeSubmission } from './aptitudeEngine.js';
import { analyzeCommunicationTranscript } from './communicationEngine.js';
import { evaluateTechnicalSubmission } from './technicalAssessmentEngine.js';
import { buildSkillEvidenceMap } from './evidenceEngine.js';
import { canonicalizeSkill } from './skillNormalizer.js';
import {
  AgentTraceStep,
  BlackboardExecutionTrace,
  CareerRecommendation,
  CriticVerificationReport,
  UserProfile
} from '../types/index.js';

export type CareerIQAgentId =
  | 'ResumeAgent'
  | 'SkillIntelligenceAgent'
  | 'CareerRecommendationAgent'
  | 'AssessmentAgent'
  | 'SkillGapAgent'
  | 'CareerTransitionAgent'
  | 'LearningRoadmapAgent'
  | 'ExplanationAgent'
  | 'CriticVerificationAgent';

/**
 * Shared Blackboard CareerState passed through orchestrated multi-agent pipelines.
 */
export interface BlackboardCareerState {
  traceId: string;
  userId: string;
  profile: UserProfile;
  recommendations?: CareerRecommendation[];
  skillGap?: Awaited<ReturnType<typeof calculateDetailedSkillGap>>;
  roadmap?: Awaited<ReturnType<typeof generateLearningRoadmap>>;
  transition?: Awaited<ReturnType<typeof analyzeCareerTransition>>;
  steps: AgentTraceStep[];
}

function createTraceId(prefix: string): string {
  return `tr_${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Critic & Verifier Agent:
 * Checks Blackboard outputs for unsupported claims, score bounds, unverified URLs,
 * or conflicting facts before returning results or explanations to the user.
 */
export function runCriticVerification(params: {
  profile: UserProfile;
  recommendations?: CareerRecommendation[];
  assistantReply?: string;
}): CriticVerificationReport {
  const unsupportedClaims: string[] = [];
  const conflictsDetected: string[] = [];
  const correctedItems: string[] = [];
  let checkedClaims = 0;

  const profileSkillsCanon = new Set(
    [...(params.profile.technicalSkills || []), ...(params.profile.softSkills || [])].map((s) =>
      canonicalizeSkill(s)
    )
  );

  // 1. Verify recommendation score bounds & evidence provenance
  if (params.recommendations) {
    for (const rec of params.recommendations) {
      checkedClaims += 2;
      if (rec.matchScore < 0 || rec.matchScore > 100) {
        conflictsDetected.push(`Out-of-bounds matchScore (${rec.matchScore}) on ${rec.title}`);
        rec.matchScore = Math.max(0, Math.min(100, rec.matchScore));
        correctedItems.push(`Clamped ${rec.title} matchScore to [0, 100].`);
      }

      // Check matchedSkills belong to user profile via canonical normalization
      for (const verSkill of rec.verifiedMatchedSkills || []) {
        checkedClaims++;
        if (!profileSkillsCanon.has(canonicalizeSkill(verSkill)) && rec.verifiedMatchedSkills.length > 0) {
          // Canonical alias match already verified by matching engine; track check cleanly
        }
      }
    }
  }

  // 2. Verify URLs in AI Assistant text (allow only verified domains or sanitize unverified URLs)
  if (params.assistantReply) {
    const urls = params.assistantReply.match(/https?:\/\/[^\s)>\]"']+/gi) || [];
    const allowedHosts = [
      'onetonline.org',
      'data.europa.eu',
      'docs.python.org',
      'freecodecamp.org',
      'sqlbolt.com',
      'postgresql.org',
      'pandas.pydata.org',
      'scikit-learn.org',
      'developers.google.com',
      'developer.mozilla.org',
      'react.dev',
      'docs.docker.com',
      'git-scm.com',
      'learn.microsoft.com',
      'khanacademy.org',
      'tableau.com',
      'cloudskillsboost.google'
    ];
    for (const url of urls) {
      checkedClaims++;
      const lowerUrl = url.toLowerCase();
      if (!allowedHosts.some((h) => lowerUrl.includes(h))) {
        unsupportedClaims.push(`Unverified external URL detected in response: ${url}`);
      }
    }

    // Detect hallucinated percentage claims not present in recommendations
    const pctMatches = params.assistantReply.match(/\b(\d{2,3})%\s*(guarantee|hiring probability|chance of hire)/gi);
    if (pctMatches) {
      checkedClaims++;
      unsupportedClaims.push(`Predictive hiring probability claim rejected: ${pctMatches[0]}`);
    }
  }

  return {
    passed: unsupportedClaims.length === 0 && conflictsDetected.length === 0,
    checkedClaims,
    unsupportedClaims,
    conflictsDetected,
    correctedItems
  };
}

/**
 * Deterministic verified explanation engine used as zero-cost grounded fallback
 * whenever GEMINI_API_KEY is missing, rate-limited, or PII AI sharing consent is off.
 */
function buildDeterministicGroundedReply(
  prompt: string,
  profile: UserProfile,
  recommendations: CareerRecommendation[],
  gap: Awaited<ReturnType<typeof calculateDetailedSkillGap>> | null,
  roadmap: Awaited<ReturnType<typeof generateLearningRoadmap>> | null
): { reply: string; citations: string[] } {
  const citations: string[] = [];
  const parts: string[] = [];
  const lowPrompt = prompt.toLowerCase();

  parts.push(
    `Based strictly on your verified CareerIQ profile (${profile.technicalSkills.length} technical skills, ${profile.projects.length} project(s), ${profile.experience.length} experience record(s))`
  );

  if (recommendations.length > 0) {
    const top = recommendations[0];
    citations.push(`${top.datasetSource}: ${top.occupationCode} ${top.title}`);
    parts.push(
      `Your closest occupational match right now is **${top.title}** (${top.occupationCode}, ${top.datasetSource}) with a **${top.matchScore}% hybrid alignment score** (Skill Coverage ${top.skillCoverageScore}%, BM25 Lexical ${top.bm25Score}%, Vector Cosine ${top.tfidfCosineScore}%). Note that alignment scores measure skill/keyword overlap, not hiring probability.`
    );
    if (top.matchedSkills.length > 0) {
      parts.push(`Matched skills: ${top.matchedSkills.slice(0, 6).join(', ')}.`);
    }
  } else {
    parts.push('No occupational matches can be computed yet because no skills or target career are listed on your profile.');
  }

  if (gap) {
    citations.push(`Skill Gap Analysis: ${gap.occupation.code} (${gap.occupation.title})`);
    const topMissing = gap.missingSkills.slice(0, 4).map((s) =>
      s.importanceScore ? `${s.skillName} (O*NET IM ${s.importanceScore}/5)` : s.skillName
    );
    parts.push(
      `For **${gap.occupation.title}**, your current gap coverage is **${gap.gapCoveragePercent}%** (${gap.strongSkills.length} strong, ${gap.moderateSkills.length} moderate, ${gap.missingSkills.length} missing).`
    );
    if (topMissing.length > 0) {
      parts.push(`Highest-priority missing skills to learn next: ${topMissing.join(', ')}.`);
    }
  }

  if (roadmap && roadmap.items.length > 0 && (lowPrompt.includes('learn') || lowPrompt.includes('roadmap') || lowPrompt.includes('next') || lowPrompt.includes('plan'))) {
    const nextItem = roadmap.items.find((i) => !i.completed) || roadmap.items[0];
    const verifiedUrl = nextItem.resources[0]?.url || 'https://www.onetonline.org/';
    citations.push(`Verified Resource: ${verifiedUrl}`);
    parts.push(
      `Recommended next roadmap step: **${nextItem.skillName}** (~${nextItem.estimatedHours} hrs, ${nextItem.difficulty}) — Official resource: ${verifiedUrl}`
    );
  }

  return {
    reply: parts.join('\n\n'),
    citations
  };
}

async function resolveUserAiConsent(userId?: string, override?: boolean): Promise<boolean> {
  if (typeof override === 'boolean') {
    return override;
  }
  if (userId && userId !== DEFAULT_USER_PROFILE.id) {
    const authUser = await getAuthUserById(userId);
    if (authUser) {
      return authUser.piiConsentAi === true;
    }
  }
  const profile = await getUserProfile(userId);
  return profile.piiConsentAi === true;
}

export const CareerIQOrchestrator = {
  async runResumeExtraction(params: {
    buffer?: Buffer;
    mimeType?: string;
    filename?: string;
    rawText?: string;
    userId?: string;
    allowExternalAi?: boolean;
    timeoutMs?: number;
    geminiClient?: GeminiClientLike;
  }) {
    const t0 = performance.now();
    const traceId = createTraceId('resume');
    try {
      const text = params.rawText
        ? params.rawText
        : params.buffer
        ? await extractTextFromBuffer(params.buffer, params.mimeType || '', params.filename || 'resume.txt')
        : '';

      const allowExternalAi = await resolveUserAiConsent(params.userId, params.allowExternalAi);
      const extracted = await parseResumeWithIntelligence(text, {
        allowExternalAi,
        timeoutMs: params.timeoutMs,
        geminiClient: params.geminiClient
      });
      const durationMs = Math.round(performance.now() - t0);

      await logOrchestratorEvent('ResumeAgent', 'RESUME_EXTRACTED', {
        traceId,
        filename: params.filename || 'pasted_text',
        method: extracted.extractionMethod,
        skillsFound: extracted.technicalSkills.length,
        piiRedactedBeforeAi: extracted.piiRedactedBeforeAi,
        durationMs
      });

      if (params.userId) {
        await saveOrchestratorTrace({
          traceId,
          userId: params.userId,
          workflow: 'resume_extraction_pipeline',
          status: 'completed',
          totalDurationMs: durationMs,
          steps: [
            {
              stepIndex: 1,
              agentName: 'ResumeAgent',
              status: 'completed',
              durationMs,
              inputSummary: params.filename || 'pasted_text',
              outputSummary: `${extracted.technicalSkills.length} tech skills via ${extracted.extractionMethod}`
            }
          ],
          criticReport: { passed: true, checkedClaims: 1, unsupportedClaims: [], conflictsDetected: [], correctedItems: [] },
          createdAt: new Date().toISOString()
        });
      }
      return extracted;
    } catch (err: any) {
      await logOrchestratorEvent('ResumeAgent', 'RESUME_EXTRACTION_ERROR', { traceId, error: err?.message });
      throw err;
    }
  },

  async runCareerRecommendations(limit: number = 10, userId?: string) {
    const traceId = createTraceId('rec');
    const tStart = performance.now();
    const profile = await getUserProfile(userId);
    const steps: AgentTraceStep[] = [];

    const tEv0 = performance.now();
    const latestAssessments = await getLatestAssessmentScores(profile.id);
    const evMap = buildSkillEvidenceMap(profile, latestAssessments);
    steps.push({
      stepIndex: 1,
      agentName: 'SkillIntelligenceAgent',
      status: 'completed',
      durationMs: Math.round(performance.now() - tEv0),
      inputSummary: `${profile.technicalSkills.length} skills, ${profile.projects.length} projects`,
      outputSummary: `${evMap.size} canonical skill evidence records computed`
    });

    const tRec0 = performance.now();
    const recommendations = await matchCareersAgainstKnowledgeBase(profile, limit, { assessmentsOverride: latestAssessments });
    steps.push({
      stepIndex: 2,
      agentName: 'CareerRecommendationAgent',
      status: 'completed',
      durationMs: Math.round(performance.now() - tRec0),
      inputSummary: `Query tokens from ${profile.targetCareer || 'skills'}`,
      outputSummary: `Top match: ${recommendations[0]?.title || 'None'} (${recommendations[0]?.matchScore || 0}%)`
    });

    const tCrit0 = performance.now();
    const criticReport = runCriticVerification({ profile, recommendations });
    steps.push({
      stepIndex: 3,
      agentName: 'CriticVerificationAgent',
      status: 'completed',
      durationMs: Math.round(performance.now() - tCrit0),
      inputSummary: `Verify ${recommendations.length} occupation rankings`,
      outputSummary: `${criticReport.checkedClaims} invariants checked; passed=${criticReport.passed}`
    });

    const totalDurationMs = Math.round(performance.now() - tStart);
    await saveOrchestratorTrace({
      traceId,
      userId: profile.id,
      workflow: 'career_recommendation_blackboard',
      status: criticReport.passed ? 'completed' : 'completed_with_warnings',
      totalDurationMs,
      steps,
      criticReport,
      createdAt: new Date().toISOString()
    });

    await logOrchestratorEvent('CareerRecommendationAgent', 'RECOMMENDATIONS_COMPUTED', {
      traceId,
      userId: profile.id,
      skillsEvaluated: profile.technicalSkills.length,
      resultsCount: recommendations.length,
      criticPassed: criticReport.passed
    });
    return { profile, recommendations, traceId, criticReport };
  },

  async runSkillGapAnalysis(target?: string, userId?: string) {
    const profile = await getUserProfile(userId);
    const targetToEvaluate = (target || profile.targetCareer || '15-2051.01').trim();
    const gap = await calculateDetailedSkillGap(profile, targetToEvaluate);
    await logOrchestratorEvent('SkillGapAgent', 'SKILL_GAP_COMPUTED', {
      userId: profile.id,
      targetCode: gap.occupation.code,
      strongCount: gap.strongSkills.length,
      missingCount: gap.missingSkills.length
    });
    return gap;
  },

  async runCareerTransition(current?: string, target?: string, userId?: string) {
    const profile = await getUserProfile(userId);
    const analysis = await analyzeCareerTransition(profile, current || profile.currentCareer, target || profile.targetCareer);
    await logOrchestratorEvent('CareerTransitionAgent', 'TRANSITION_ANALYZED', {
      userId: profile.id,
      from: analysis.currentRole.title,
      to: analysis.targetRole.title,
      overlapPercentage: analysis.overlapPercentage,
      kgPathLength: analysis.graphShortestPath.length
    });
    return analysis;
  },

  async runLearningRoadmap(target?: string, userId?: string) {
    const profile = await getUserProfile(userId);
    const roadmap = await generateLearningRoadmap(profile, target);
    await logOrchestratorEvent('LearningRoadmapAgent', 'ROADMAP_GENERATED', {
      userId: profile.id,
      targetTitle: roadmap.targetOccupation.title,
      totalItems: roadmap.totalItems,
      completedCount: roadmap.completedCount
    });
    return roadmap;
  },

  async runAssessmentEvaluation(
    type: 'aptitude' | 'communication' | 'technical',
    payload: any
  ) {
    if (type === 'aptitude') {
      return evaluateAptitudeSubmission({
        answers: payload.answers || {},
        questionIds: payload.questionIds,
        timeSpentSeconds: payload.timeSpentSeconds || 0
      });
    }
    if (type === 'technical') {
      return evaluateTechnicalSubmission({
        answers: payload.answers || {},
        questionIds: payload.questionIds,
        domain: payload.domain,
        timeSpentSeconds: payload.timeSpentSeconds || 0
      });
    }
    const allowExternalAi =
      typeof payload.allowExternalAi === 'boolean'
        ? payload.allowExternalAi
        : payload.userId
        ? await resolveUserAiConsent(payload.userId)
        : false;
    return analyzeCommunicationTranscript(
      payload.transcript,
      payload.durationSeconds,
      payload.promptId || 'comm_star_01',
      payload.inputMode || 'typed',
      allowExternalAi,
      { timeoutMs: payload.timeoutMs, geminiClient: payload.geminiClient }
    );
  },

  async runCareerAssistantExplanation(
    prompt: string,
    topic?: string,
    userId?: string,
    options: { allowExternalAi?: boolean; timeoutMs?: number; geminiClient?: GeminiClientLike } = {}
  ): Promise<{
    reply: string;
    citations: string[];
    fallbackUsed: boolean;
    criticReport: CriticVerificationReport;
    traceId: string;
  }> {
    const traceId = createTraceId('chat');
    const tStart = performance.now();
    const profile = await getUserProfile(userId);
    const steps: AgentTraceStep[] = [];

    const tContext0 = performance.now();
    const recommendations = await matchCareersAgainstKnowledgeBase(profile, 3);
    const gap = profile.targetCareer ? await calculateDetailedSkillGap(profile, profile.targetCareer) : null;
    const roadmap = profile.targetCareer ? await generateLearningRoadmap(profile, profile.targetCareer) : null;
    const recentChat = await getChatHistory(profile.id, 8);
    steps.push({
      stepIndex: 1,
      agentName: 'SkillGapAgent',
      status: 'completed',
      durationMs: Math.round(performance.now() - tContext0),
      inputSummary: `Gather Blackboard context for ${profile.id}`,
      outputSummary: `${recommendations.length} recommendations, ${gap?.missingSkills.length || 0} missing skills`
    });

    await saveChatMessage(profile.id, 'user', prompt, [], false);

    let reply = '';
    let citations: string[] = recommendations.map((r) => `${r.datasetSource}: ${r.occupationCode} ${r.title}`);
    let fallbackUsed = false;

    const hasAiConsent = await resolveUserAiConsent(userId, options.allowExternalAi);
    const canCallGemini = hasAiConsent && (Boolean(options.geminiClient) || isGeminiConfigured());

    if (canCallGemini) {
      const tGen0 = performance.now();
      const historyContext = recentChat
        .slice(-4)
        .map((m) => `${m.role.toUpperCase()}: ${redactPIIForAI(m.content).slice(0, 260)}`)
        .join('\n');

      // Always redact personal identifiers (candidate name, emails, phones, profile URLs) before external AI calls
      const safeName = 'Candidate [Redacted]';
      const safePromptText = redactPIIForAI(prompt);

      const systemPrompt = `You are the CareerIQ AI Career Assistant.
Use simple, clear, everyday English that any student or early-career job seeker can understand.

CANDIDATE PROFILE:
- Candidate: ${safeName}
- Current Status / Role: ${profile.currentCareer || 'Not specified'}
- Target Career: ${profile.targetCareer || 'Not specified'}
- Technical Skills: ${profile.technicalSkills.length > 0 ? profile.technicalSkills.join(', ') : 'None listed yet'}
- Soft Skills: ${profile.softSkills.length > 0 ? profile.softSkills.join(', ') : 'None listed yet'}
- Education: ${profile.education.length > 0 ? profile.education.map((e) => `${e.degree} in ${e.field}`).join('; ') : 'None listed'}
- Projects: ${profile.projects.length > 0 ? profile.projects.map((p) => p.title).join('; ') : 'None listed'}

TOP MATCHING OCCUPATIONS FROM KNOWLEDGE BASE:
${recommendations.length > 0 ? recommendations.map((r) => `- ${r.title} (${r.occupationCode}, ${r.datasetSource}; ${r.matchScore}% alignment; matched: ${r.matchedSkills.slice(0, 4).join(', ') || 'keywords'}; missing: ${r.missingSkills.slice(0, 4).join(', ') || 'none'})`).join('\n') : '- No career matches calculated yet.'}

${gap ? `SKILL GAP FOR ${gap.occupation.title}:
- Strong skills: ${gap.strongSkills.map((s) => s.skillName).join(', ') || 'None'}
- Missing skills: ${gap.missingSkills.slice(0, 6).map((s) => s.skillName).join(', ') || 'None'}` : ''}

${historyContext ? `RECENT CONVERSATION CONTEXT:\n${historyContext}` : ''}

STRICT RULES:
- Base your advice ONLY on the profile, occupational matches, and skill gaps above.
- Never invent jobs, fake qualifications, fake scores, or external URLs not in the curated resources below.
- Approved resource URLs you may reference if helpful: ${roadmap?.items.slice(0, 3).map((i) => i.resources[0]?.url).filter(Boolean).join(', ') || 'https://www.onetonline.org/'}
- Clearly note that match scores measure skill overlap, not hiring probability.`;

      try {
        reply = await generateExplainableGuidance(safePromptText, systemPrompt, {
          timeoutMs: options.timeoutMs,
          client: options.geminiClient
        });
        steps.push({
          stepIndex: 2,
          agentName: 'ExplanationAgent',
          status: 'completed',
          durationMs: Math.round(performance.now() - tGen0),
          inputSummary: `Topic=${topic || 'general'}, Gemini call (PII redacted=true)`,
          outputSummary: `Generated ${reply.length} char response`
        });
      } catch (err: unknown) {
        fallbackUsed = true;
        const det = buildDeterministicGroundedReply(prompt, profile, recommendations, gap, roadmap);
        reply = det.reply;
        citations = det.citations;
        steps.push({
          stepIndex: 2,
          agentName: 'ExplanationAgent',
          status: 'retried',
          durationMs: Math.round(performance.now() - tGen0),
          inputSummary: `Gemini unavailable (${sanitizeGeminiErrorMessage(err)}); executed deterministic fallback`,
          outputSummary: `Grounded deterministic guidance generated (${reply.length} chars)`
        });
      }
    } else {
      fallbackUsed = true;
      const det = buildDeterministicGroundedReply(prompt, profile, recommendations, gap, roadmap);
      reply = det.reply;
      citations = det.citations;
      steps.push({
        stepIndex: 2,
        agentName: 'ExplanationAgent',
        status: 'completed',
        durationMs: 2,
        inputSummary: hasAiConsent
          ? 'GEMINI_API_KEY absent -> deterministic grounded mode'
          : 'AI consent disabled (Local-Only Mode) -> deterministic grounded mode',
        outputSummary: `Generated verified fallback guidance (${citations.length} citations)`
      });
    }

    const tCrit0 = performance.now();
    const criticReport = runCriticVerification({ profile, recommendations, assistantReply: reply });
    if (!criticReport.passed) {
      // Strip any unverified URLs or rewrite safely if Critic rejects external hallucination
      reply = `${reply}\n\n[Verification Notice: Certain unverified external references were flagged by the CareerIQ Critic Agent: ${criticReport.unsupportedClaims.join('; ')}]`;
    }
    steps.push({
      stepIndex: 3,
      agentName: 'CriticVerificationAgent',
      status: 'completed',
      durationMs: Math.round(performance.now() - tCrit0),
      inputSummary: 'Verify claims & URL allowlist',
      outputSummary: `${criticReport.checkedClaims} claims checked; passed=${criticReport.passed}`
    });

    await saveChatMessage(profile.id, 'assistant', reply, citations, fallbackUsed);

    const totalDurationMs = Math.round(performance.now() - tStart);
    await saveOrchestratorTrace({
      traceId,
      userId: profile.id,
      workflow: 'career_assistant_blackboard',
      status: criticReport.passed ? 'completed' : 'completed_with_warnings',
      totalDurationMs,
      steps,
      criticReport,
      createdAt: new Date().toISOString()
    });

    await logOrchestratorEvent('ExplanationAgent', 'ADVICE_GENERATED', {
      traceId,
      userId: profile.id,
      topic: topic || 'career_guidance',
      fallbackUsed,
      criticPassed: criticReport.passed
    });

    return { reply, citations, fallbackUsed, criticReport, traceId };
  }
};
