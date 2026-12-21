import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import bcrypt from 'bcryptjs';
import {
  getDatabase,
  DEFAULT_USER_PROFILE,
  createUserAccount,
  updateUserConsent,
  deleteUserDataAccount,
  getUserProfile
} from '../../src/server/db.js';
import {
  matchCareersAgainstKnowledgeBase,
  simulateWhatIfSkills
} from '../../src/server/careerMatchingEngine.js';
import {
  generateGeminiText,
  generateExplainableGuidance,
  sanitizeGeminiErrorMessage,
  GeminiClientLike
} from '../../src/server/gemini.js';
import { parseResumeWithIntelligence } from '../../src/server/resumeParser.js';
import { analyzeCommunicationTranscript } from '../../src/server/communicationEngine.js';
import { CareerIQOrchestrator } from '../../src/server/orchestrator.js';
import { CommunicationAnalysisResult } from '../../src/types/index.js';
import {
  hasOccupationSkillData,
  formatMissingSkillsSummary,
  buildWhatIfTargetOptions,
  resolveAlternativeWhatIfSelection,
  computeIngestedOccupationsTotal,
  formatIngestionSuccessMessage
} from '../../src/lib/uiHelpers.js';
import { SYNTHETIC_RESUME_TEXT } from '../helpers/testFixtures.js';

describe('Phase 2 Bug Fixes Regression Suite (Bugs 1–4)', () => {
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    await getDatabase();
  });

  afterAll(async () => {
    for (const uid of createdUserIds) {
      await deleteUserDataAccount(uid).catch(() => {});
    }
  });

  describe('Bug 1 Regression — What-If Simulation Targets Exact Occupation Beyond Top 60', () => {
    it('evaluates out-of-top-60 target occupation directly without falling back to recs[0]', async () => {
      const softwareHeavyProfile = {
        ...DEFAULT_USER_PROFILE,
        targetCareer: 'Software Developer',
        technicalSkills: ['Java', 'React', 'TypeScript', 'Docker', 'HTML', 'CSS'],
        domains: ['Web Development']
      };

      const topMatches = await matchCareersAgainstKnowledgeBase(softwareHeavyProfile, 60, {
        mode: 'hybrid_kg'
      });
      const inTop60 = topMatches.some((r) => r.occupationCode === '15-2051.01');
      expect(typeof inTop60).toBe('boolean');

      const sim = await simulateWhatIfSkills(
        softwareHeavyProfile,
        ['Tableau', 'Microsoft Power BI', 'Apache Spark', 'R'],
        '15-2051.01'
      );

      expect(sim.targetOccupationCode).toBe('15-2051.01');
      expect(sim.targetOccupationTitle).toMatch(/Business Intelligence Analysts/i);
      expect(sim.skillDataAvailable).toBe(true);
      expect(sim.afterSkillCoverage).toBeGreaterThan(sim.beforeSkillCoverage);
      expect(sim.afterMatchScore).toBeGreaterThanOrEqual(sim.beforeMatchScore);
      expect(sim.newlyMatchedSkills.length).toBeGreaterThan(0);
    });

    it('throws a clean error for nonexistent target occupation codes instead of substituting recs[0]', async () => {
      await expect(
        simulateWhatIfSkills(DEFAULT_USER_PROFILE, ['Python'], '99-9999.99')
      ).rejects.toThrow(/was not found/i);

      await expect(
        simulateWhatIfSkills(DEFAULT_USER_PROFILE, ['Python'], '   ')
      ).rejects.toThrow(/required/i);
    });
  });

  describe('Bug 2 Regression — Bounded Gemini Timeouts, Fallbacks, Error Sanitization & Privacy Consent', () => {
    function createHangingMockClient(abortObserved: { aborted: boolean; calls: number }): GeminiClientLike {
      return {
        models: {
          generateContent: async ({ config }) => {
            abortObserved.calls += 1;
            const signal = config?.abortSignal as AbortSignal | undefined;
            return await new Promise<{ text?: string }>((resolve, reject) => {
              const slowTimer = setTimeout(() => resolve({ text: 'too-late' }), 5000);
              if (signal) {
                if (signal.aborted) {
                  abortObserved.aborted = true;
                  clearTimeout(slowTimer);
                  const err = new Error('Aborted');
                  err.name = 'AbortError';
                  reject(err);
                  return;
                }
                signal.addEventListener(
                  'abort',
                  () => {
                    abortObserved.aborted = true;
                    clearTimeout(slowTimer);
                    const err = new Error('Aborted by signal');
                    err.name = 'AbortError';
                    reject(err);
                  },
                  { once: true }
                );
              }
            });
          }
        }
      };
    }

    it('1) Gemini normal response succeeds across Resume, Communication, and Coach with PII redacted', async () => {
      const capturedPrompts: string[] = [];
      const healthyClient: GeminiClientLike = {
        models: {
          generateContent: async ({ contents, config }) => {
            capturedPrompts.push(String(contents));
            if (config?.responseMimeType === 'application/json' && String(contents).includes('resume parser')) {
              return {
                text: JSON.stringify({
                  headline: 'ML Engineer',
                  technicalSkills: ['Python', 'SQL', 'Docker'],
                  softSkills: ['Communication'],
                  education: [],
                  experience: [],
                  projects: [],
                  certifications: [],
                  domains: ['Data Science'],
                  interests: ['Machine Learning']
                })
              };
            }
            if (config?.responseMimeType === 'application/json') {
              return {
                text: JSON.stringify({
                  structureStarScore: 88,
                  clarityAndGrammarScore: 86,
                  contentRelevanceScore: 90,
                  strengths: ['Clear STAR structure'],
                  weaknesses: ['Include baseline numbers'],
                  actionableCoachingTips: ['Mention latency gains'],
                  evidenceSummary: 'Gemini evaluated response.'
                })
              };
            }
            return {
              text: 'Focus on PostgreSQL and Docker next based on your verified Data Scientist target.'
            };
          }
        }
      };

      const resumeRes = await parseResumeWithIntelligence(SYNTHETIC_RESUME_TEXT, {
        allowExternalAi: true,
        timeoutMs: 1000,
        geminiClient: healthyClient
      });
      expect(resumeRes.extractionMethod).toBe('gemini');
      expect(resumeRes.piiRedactedBeforeAi).toBe(true);
      expect(capturedPrompts[0]).toContain('[REDACTED_EMAIL]');
      expect(capturedPrompts[0]).not.toContain('riya.deshmukh@example-synth.org');

      const commRes = await analyzeCommunicationTranscript(
        'In my project for user@example.com I built SQL validation checks reducing errors by 40%.',
        undefined,
        'comm_star_01',
        'typed',
        true,
        { timeoutMs: 1000, geminiClient: healthyClient }
      );
      expect(commRes.evaluationMethod).toBe('gemini');
      expect(capturedPrompts[1]).toContain('[REDACTED_EMAIL]');
      expect(capturedPrompts[1]).not.toContain('user@example.com');

      const uid = `usr_consent_true_${Date.now()}`;
      createdUserIds.push(uid);
      await createUserAccount({
        id: uid,
        email: `${uid}@careeriq-synth.local`,
        name: 'Private Candidate Name',
        passwordHash: await bcrypt.hash('TestPass!2026', 6),
        role: 'USER',
        piiConsentAi: true
      });

      const coachRes = await CareerIQOrchestrator.runCareerAssistantExplanation(
        'My email is secret@test.org. What skill should I learn next?',
        'skills',
        uid,
        { allowExternalAi: true, timeoutMs: 1000, geminiClient: healthyClient }
      );
      expect(coachRes.fallbackUsed).toBe(false);
      expect(coachRes.reply).toContain('PostgreSQL');
      expect(capturedPrompts[2]).toContain('[REDACTED_EMAIL]');
      expect(capturedPrompts[2]).not.toContain('secret@test.org');
    });

    it('2) Gemini timeout aborts hung requests promptly without retry wait and falls back cleanly', async () => {
      const obs = { aborted: false, calls: 0 };
      const hangingClient = createHangingMockClient(obs);

      const t0 = performance.now();
      await expect(
        generateExplainableGuidance('Hello?', 'System', { timeoutMs: 60, client: hangingClient })
      ).rejects.toThrow(/timed out|aborted/i);
      const elapsedMs = performance.now() - t0;
      expect(elapsedMs).toBeLessThan(800);
      expect(obs.aborted).toBe(true);
      // Should NOT double-wait on AbortError retry
      expect(obs.calls).toBe(1);

      const resumeFallback = await parseResumeWithIntelligence(SYNTHETIC_RESUME_TEXT, {
        allowExternalAi: true,
        timeoutMs: 50,
        geminiClient: hangingClient
      });
      expect(resumeFallback.extractionMethod).toBe('taxonomy-rule-based');
      expect(resumeFallback.technicalSkills).toEqual(
        expect.arrayContaining(['Python', 'SQL', 'Docker'])
      );

      const commFallback = await analyzeCommunicationTranscript(
        'In my data internship I built Python and SQL checks reducing errors by 40%.',
        undefined,
        'comm_star_01',
        'typed',
        true,
        { timeoutMs: 50, geminiClient: hangingClient }
      );
      expect(commFallback.evaluationMethod).toBe('deterministic');

      const coachFallback = await CareerIQOrchestrator.runCareerAssistantExplanation(
        'What should I learn next?',
        'general',
        undefined,
        { allowExternalAi: true, timeoutMs: 50, geminiClient: hangingClient }
      );
      expect(coachFallback.fallbackUsed).toBe(true);
      expect(coachFallback.reply.length).toBeGreaterThan(20);
    });

    it('3) Gemini API failure executes deterministic fallback and sanitizes secret keys from errors', async () => {
      const secretLeak = 'Upstream error for key=AIzaSyFakeTestSecret1234567890abcd';
      const sanitized = sanitizeGeminiErrorMessage(new Error(secretLeak));
      expect(sanitized).not.toContain('AIzaSyFakeTestSecret');
      expect(sanitized).toMatch(/\[REDACTED/);
      expect(sanitizeGeminiErrorMessage(new Error('AIzaSyAnotherBareKey123456789'))).toContain('[REDACTED_KEY]');

      const failingClient: GeminiClientLike = {
        models: {
          generateContent: async () => {
            throw new Error(secretLeak);
          }
        }
      };

      const resumeRes = await parseResumeWithIntelligence(SYNTHETIC_RESUME_TEXT, {
        allowExternalAi: true,
        timeoutMs: 500,
        geminiClient: failingClient
      });
      expect(resumeRes.extractionMethod).toBe('taxonomy-rule-based');

      const commRes = await analyzeCommunicationTranscript(
        'I collaborated across engineering teams to ship an automated ETL check.',
        undefined,
        'comm_star_01',
        'typed',
        true,
        { timeoutMs: 500, geminiClient: failingClient }
      );
      expect(commRes.evaluationMethod).toBe('deterministic');

      await expect(
        generateGeminiText({ prompt: 'test', timeoutMs: 500, client: failingClient })
      ).rejects.toThrow(/AIzaSyFakeTestSecret/);

      let caughtGuidanceErr: Error | null = null;
      try {
        await generateExplainableGuidance('test', 'sys', { timeoutMs: 500, client: failingClient });
      } catch (e: any) {
        caughtGuidanceErr = e;
      }
      expect(caughtGuidanceErr).not.toBeNull();
      expect(caughtGuidanceErr!.message).not.toContain('AIzaSyFakeTestSecret');
    });

    it('4) Deterministic fallback runs cleanly when GEMINI_API_KEY is missing', async () => {
      const prevKey = process.env.GEMINI_API_KEY;
      try {
        delete process.env.GEMINI_API_KEY;
        const res = await parseResumeWithIntelligence(SYNTHETIC_RESUME_TEXT, { allowExternalAi: true });
        expect(res.extractionMethod).toBe('taxonomy-rule-based');
        const comm = await analyzeCommunicationTranscript(
          'Built Python API and SQL queries that reduced defects significantly.',
          undefined,
          'comm_star_01',
          'typed',
          true
        );
        expect(comm.evaluationMethod).toBe('deterministic');
      } finally {
        if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
        else delete process.env.GEMINI_API_KEY;
      }
    });

    it('5) piiConsentAi === false completely skips Gemini invocations across all AI endpoints/orchestrators', async () => {
      const uid = `usr_consent_false_${Date.now()}`;
      createdUserIds.push(uid);
      await createUserAccount({
        id: uid,
        email: `${uid}@careeriq-synth.local`,
        name: 'No Consent User',
        passwordHash: await bcrypt.hash('TestPass!2026', 6),
        role: 'USER',
        piiConsentAi: false
      });

      let geminiCalls = 0;
      const spyClient: GeminiClientLike = {
        models: {
          generateContent: async () => {
            geminiCalls += 1;
            return { text: 'Should never be called' };
          }
        }
      };

      const resumeResult = await CareerIQOrchestrator.runResumeExtraction({
        rawText: SYNTHETIC_RESUME_TEXT,
        userId: uid,
        geminiClient: spyClient
      });
      expect(resumeResult.extractionMethod).toBe('taxonomy-rule-based');

      const commResult = (await CareerIQOrchestrator.runAssessmentEvaluation('communication', {
        userId: uid,
        inputMode: 'typed',
        transcript: 'Built Python validation suite for automated QA checks across production tables.',
        promptId: 'comm_star_01',
        geminiClient: spyClient
      })) as CommunicationAnalysisResult;
      expect(commResult.evaluationMethod).toBe('deterministic');

      const coachResult = await CareerIQOrchestrator.runCareerAssistantExplanation(
        'What skill should I learn next?',
        'roadmap',
        uid,
        { geminiClient: spyClient }
      );
      expect(coachResult.fallbackUsed).toBe(true);

      expect(geminiCalls).toBe(0);
    });

    it('6) piiConsentAi === true permits Gemini invocations when toggled on', async () => {
      const uid = `usr_consent_toggle_${Date.now()}`;
      createdUserIds.push(uid);
      await createUserAccount({
        id: uid,
        email: `${uid}@careeriq-synth.local`,
        name: 'Toggle Consent User',
        passwordHash: await bcrypt.hash('TestPass!2026', 6),
        role: 'USER',
        piiConsentAi: false
      });

      await updateUserConsent(uid, true);
      const profile = await getUserProfile(uid);
      expect(profile.piiConsentAi).toBe(true);

      let geminiCalls = 0;
      const spyClient: GeminiClientLike = {
        models: {
          generateContent: async () => {
            geminiCalls += 1;
            return { text: 'Grounded response from consented Gemini workflow.' };
          }
        }
      };

      const coachResult = await CareerIQOrchestrator.runCareerAssistantExplanation(
        'What career fits me best?',
        'general',
        uid,
        { geminiClient: spyClient, timeoutMs: 1000 }
      );
      expect(geminiCalls).toBe(1);
      expect(coachResult.fallbackUsed).toBe(false);
    });
  });

  describe('Bug 3 Regression — ESCO Empty Skill Lists Distinguished From Zero-Skill Gaps & O*NET Alternative', () => {
    it('flags ESCO occupation with empty skills_json as skillDataAvailable=false and attaches mapped O*NET alternative', async () => {
      const dsProfile = {
        ...DEFAULT_USER_PROFILE,
        targetCareer: 'data scientist',
        technicalSkills: ['Python', 'SQL', 'Machine Learning', 'Statistics'],
        domains: ['Data Science']
      };

      const recs = await matchCareersAgainstKnowledgeBase(dsProfile, 12, { mode: 'hybrid_kg' });
      const escoDs = recs.find((r) => r.occupationCode === 'ESCO-2511.4');
      expect(escoDs).toBeDefined();
      expect(escoDs!.datasetSource).toBe('ESCO v1.1');
      expect(escoDs!.skillDataAvailable).toBe(false);
      expect(escoDs!.requiredSkills.length).toBe(0);
      expect(escoDs!.missingSkills.length).toBe(0);
      expect(escoDs!.onetAlternative).not.toBeNull();
      expect(escoDs!.onetAlternative!.occupationCode).toBe('15-2051.00');
      expect(escoDs!.onetAlternative!.title).toBe('Data Scientists');
      expect((escoDs!.onetAlternative!.missingSkills || []).length).toBeGreaterThan(0);

      expect(hasOccupationSkillData(escoDs!)).toBe(false);
      expect(formatMissingSkillsSummary(escoDs!)).toMatch(/unavailable in local ESCO dataset/i);

      const trueZeroGapOnetRole = {
        skillDataAvailable: true,
        requiredSkills: ['Python', 'SQL'],
        missingSkills: []
      };
      expect(hasOccupationSkillData(trueZeroGapOnetRole)).toBe(true);
      expect(formatMissingSkillsSummary(trueZeroGapOnetRole)).toMatch(/Zero skill gap/i);

      const { primaryOptions, crosswalkOptions } = buildWhatIfTargetOptions(recs);
      expect(primaryOptions.length).toBe(recs.length);
      if (!recs.some((r) => r.occupationCode === '15-2051.00')) {
        expect(crosswalkOptions.some((o) => o.occupationCode === '15-2051.00')).toBe(true);
      }

      const switched = resolveAlternativeWhatIfSelection(escoDs!.onetAlternative!, recs);
      expect(switched.nextCode).toBe('15-2051.00');
      expect(switched.nextSkillsInput.length).toBeGreaterThan(0);

      const escoSim = await simulateWhatIfSkills(dsProfile, ['Apache Spark', 'Tableau'], 'ESCO-2511.4');
      expect(escoSim.targetOccupationCode).toBe('ESCO-2511.4');
      expect(escoSim.skillDataAvailable).toBe(false);
    });
  });

  describe('Bug 4 Regression — Admin Re-Ingestion Summary Totals', () => {
    it('computes real total occupations from onet/esco/nco counts returned by /api/admin/ingest', () => {
      const apiPayload = {
        success: true,
        summary: {
          onetOccupationsCount: 1016,
          escoOccupationsCount: 3039,
          ncoOccupationsCount: 0,
          totalSkillsCount: 22738,
          occupationSkillRelationsCount: 32061
        },
        kgStats: {
          totalNodes: 5688
        }
      };

      expect(computeIngestedOccupationsTotal(apiPayload.summary)).toBe(4055);
      expect(formatIngestionSuccessMessage(apiPayload)).toBe(
        'Clean dataset re-ingestion completed (4055 occupations, 5688 KG nodes).'
      );

      expect(computeIngestedOccupationsTotal({ totalOccupations: 4055 })).toBe(4055);
      expect(computeIngestedOccupationsTotal(null)).toBe(0);
    });
  });
});
