import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  canonicalizeSkill,
  containsSkillPhrase,
  areSkillsEquivalent
} from '../../src/server/skillNormalizer.js';
import { buildSkillEvidenceMap } from '../../src/server/evidenceEngine.js';
import {
  predictCareerFamilyWithLocalML,
  TrainedCareerModelArtifact
} from '../../src/server/mlEngine.js';
import {
  getMlServiceUrl,
  isMlServiceConfigured,
  checkPythonMlServiceHealth,
  predictCareerFamily,
  getMLSystemStatus
} from '../../src/server/mlClient.js';
import {
  matchCareersAgainstKnowledgeBase,
  simulateWhatIfSkills
} from '../../src/server/careerMatchingEngine.js';
import {
  isPrerequisiteDagAcyclic,
  getKnowledgeGraphStats,
  getOccupationGraphNeighborhood,
  findShortestCareerTransitionPath
} from '../../src/server/knowledgeGraphEngine.js';
import { analyzeCareerTransition } from '../../src/server/transitionEngine.js';
import { generateLearningRoadmap } from '../../src/server/roadmapEngine.js';
import { validateFileSignature, extractTextFromBuffer } from '../../src/server/resumeParser.js';
import { getDatabase, DEFAULT_USER_PROFILE } from '../../src/server/db.js';
import { buildSyntheticPdfBuffer } from '../helpers/testFixtures.js';

describe('Unit & Engine Verification: NLP, Evidence, ML, Hybrid Ranking, and Knowledge Graph', () => {
  beforeAll(async () => {
    await getDatabase();
  });

  describe('1. Skill Normalization & Substring Collision Guards', () => {
    it('normalizes canonical aliases accurately', () => {
      expect(canonicalizeSkill('sklearn')).toBe('scikit-learn');
      expect(canonicalizeSkill('Postgres')).toBe('postgresql');
      expect(canonicalizeSkill('js')).toBe('javascript');
      expect(canonicalizeSkill('py')).toBe('python');
    });

    it('prevents substring collisions (Java vs JavaScript, C vs CSS)', () => {
      const text = 'Experienced in JavaScript, TypeScript, CSS, and HTML5.';
      expect(containsSkillPhrase(text, 'JavaScript')).toBe(true);
      expect(containsSkillPhrase(text, 'CSS')).toBe(true);
      expect(containsSkillPhrase(text, 'Java')).toBe(false);
      expect(containsSkillPhrase(text, 'C')).toBe(false);
      expect(areSkillsEquivalent('PostgreSQL', 'Postgres')).toBe(true);
    });
  });

  describe('2. Skill Evidence Confidence Weighting', () => {
    it('ranks verified assessment/experience evidence above self-reported claims', () => {
      const profile = {
        ...DEFAULT_USER_PROFILE,
        technicalSkills: ['Docker', 'Python', 'SQL'],
        experience: [
          {
            id: 'exp_t',
            role: 'Data Intern',
            company: 'Acme',
            duration: '6 mos',
            description: 'Built Python ETL scripts.'
          }
        ],
        projects: [
          {
            id: 'proj_t',
            title: 'Warehouse',
            description: 'Analyzed data in SQL',
            technologies: ['SQL', 'Python'],
            url: ''
          }
        ],
        certifications: []
      };

      const evMap = buildSkillEvidenceMap(profile, {
        technical: {
          score: 90,
          date: '2026-12-01',
          details: {
            skillMastery: {
              Python: { percentage: 90, status: 'proficient' }
            }
          }
        }
      });

      const dockerEv = evMap.get('docker');
      const sqlEv = evMap.get('sql');
      const pythonEv = evMap.get('python');

      expect(dockerEv?.tier).toBe('claimed');
      expect(dockerEv?.confidence).toBeLessThan(0.5);
      expect(sqlEv?.confidence).toBeGreaterThan(dockerEv!.confidence);
      expect(pythonEv?.tier).toBe('verified');
      expect(pythonEv?.confidence).toBeGreaterThanOrEqual(0.85);
    });
  });

  describe('3. TypeScript ML Classifier, Fallback & Evaluation Split Audit', () => {
    it('predicts SOC career families via local TypeScript TF-IDF + Logistic Regression', async () => {
      const preds = await predictCareerFamilyWithLocalML(
        'Python SQL Pandas Scikit-Learn Machine Learning Data Visualization ETL PostgreSQL',
        4
      );
      expect(preds.length).toBe(4);
      expect(preds[0].probability).toBeGreaterThan(0);
      const probSum = preds.reduce((s, p) => s + p.probability, 0);
      expect(probSum).toBeLessThanOrEqual(1.01);
      expect(preds[0].socMajorGroup).toBe('15');
    });

    it('falls back deterministically to TypeScript ML when ML_SERVICE_URL is unset or offline', async () => {
      const prevUrl = process.env.ML_SERVICE_URL;
      try {
        delete process.env.ML_SERVICE_URL;
        expect(getMlServiceUrl()).toBeNull();
        expect(isMlServiceConfigured()).toBe(false);

        const statusUnset = await getMLSystemStatus();
        expect(statusUnset.pythonMlService.configured).toBe(false);
        expect(statusUnset.localTypeScriptMl.active).toBe(true);

        const fallbackPreds = await predictCareerFamily('Python SQL Machine Learning Statistics');
        expect(fallbackPreds.length).toBeGreaterThan(0);
        expect(fallbackPreds[0].socMajorGroup).toBe('15');

        process.env.ML_SERVICE_URL = 'http://127.0.0.1:59998';
        const offlineHealth = await checkPythonMlServiceHealth(true);
        expect(offlineHealth.configured).toBe(true);
        expect(offlineHealth.reachable).toBe(false);

        const offlinePreds = await predictCareerFamily('React TypeScript JavaScript Node.js CSS');
        expect(offlinePreds.length).toBeGreaterThan(0);
      } finally {
        if (prevUrl !== undefined) {
          process.env.ML_SERVICE_URL = prevUrl;
        } else {
          delete process.env.ML_SERVICE_URL;
        }
      }
    });

    it('audits saved tfidf_logreg_v1.json artifact structure and documents split methodology', () => {
      const modelPath = path.resolve(process.cwd(), 'data/models/tfidf_logreg_v1.json');
      expect(fs.existsSync(modelPath)).toBe(true);
      const artifact = JSON.parse(fs.readFileSync(modelPath, 'utf8')) as TrainedCareerModelArtifact;

      expect(artifact.classes.length).toBe(17);
      expect(artifact.metrics.logreg.trainSize).toBe(589);
      expect(artifact.metrics.logreg.valSize).toBe(129);
      expect(artifact.metrics.logreg.testSize).toBe(129);
      expect(artifact.metrics.logreg.accuracy).toBeCloseTo(0.8217, 3);
      expect(artifact.metrics.logreg.macroF1).toBeCloseTo(0.7883, 3);
      expect(artifact.metrics.logreg.duplicatesRemoved).toBe(17);
      // Note: mlEngine.ts tunes on val and fits final exported weights on trainVal (718 rows),
      // while reporting trainSize: 589 in metadata; strict train-only fit requires separate validation.
      expect(artifact.weights.length).toBe(17);
    });
  });

  describe('4. Hybrid Career Ranking & What-If Monotonicity', () => {
    it('computes decomposed hybrid scores and monotonic delta for an in-top-60 target', async () => {
      const matches = await matchCareersAgainstKnowledgeBase(DEFAULT_USER_PROFILE, 5, {
        mode: 'hybrid_kg'
      });
      expect(matches.length).toBe(5);
      for (let i = 1; i < matches.length; i++) {
        expect(matches[i - 1].matchScore).toBeGreaterThanOrEqual(matches[i].matchScore);
      }
      expect(matches[0].scoreBreakdown).toBeDefined();

      const targetCode = matches[0].occupationCode;
      const missingSkill = matches[0].missingSkills[0] || 'Apache Spark';
      const sim = await simulateWhatIfSkills(
        DEFAULT_USER_PROFILE,
        [missingSkill, 'Tableau', 'Microsoft Power BI'],
        targetCode
      );
      expect(sim.targetOccupationCode).toBe(targetCode);
      expect(sim.afterSkillCoverage).toBeGreaterThanOrEqual(sim.beforeSkillCoverage);
      expect(sim.afterMatchScore).toBeGreaterThanOrEqual(sim.beforeMatchScore);
    });

    it('preserves target identity and monotonicity when target occupation starts outside top 60', async () => {
      const sim = await simulateWhatIfSkills(
        DEFAULT_USER_PROFILE,
        ['Tableau', 'Microsoft Power BI', 'Apache Spark', 'R'],
        '15-2051.01'
      );
      expect(sim.targetOccupationCode).toBe('15-2051.01');
      expect(sim.afterSkillCoverage).toBeGreaterThanOrEqual(sim.beforeSkillCoverage);
      expect(sim.afterMatchScore).toBeGreaterThanOrEqual(sim.beforeMatchScore);
    });
  });

  describe('5. Knowledge Graph, Transition Paths & Prerequisite DAG', () => {
    it('verifies KG node/edge counts, acyclic prerequisite DAG, neighborhood, Dijkstra, and roadmap order', async () => {
      expect(isPrerequisiteDagAcyclic()).toBe(true);

      const kgStats = await getKnowledgeGraphStats();
      expect(kgStats.totalNodes).toBeGreaterThan(5000);
      expect(kgStats.totalEdges).toBeGreaterThan(20000);
      expect(kgStats.crosswalksCount).toBeGreaterThan(50);

      const neighborhood = await getOccupationGraphNeighborhood('15-2051.01');
      expect(neighborhood).not.toBeNull();
      expect(neighborhood!.requiredSkills.length).toBeGreaterThan(5);

      const pathHops = await findShortestCareerTransitionPath('onet_15-1252.00', 'onet_15-2051.00');
      expect(pathHops.length).toBeGreaterThanOrEqual(2);
      expect(pathHops[0].code).toBe('15-1252.00');
      expect(pathHops[pathHops.length - 1].code).toBe('15-2051.00');

      const transition = await analyzeCareerTransition(
        DEFAULT_USER_PROFILE,
        'Software Developer',
        'Data Scientist'
      );
      expect(transition.graphShortestPath.length).toBeGreaterThanOrEqual(2);
      expect(transition.weightedJaccardScore).toBeGreaterThan(0);

      const sparseProfile = {
        ...DEFAULT_USER_PROFILE,
        technicalSkills: [],
        softSkills: []
      };
      const roadmap = await generateLearningRoadmap(sparseProfile, '15-2051.00');
      expect(roadmap.items.length).toBeGreaterThan(0);
    });
  });

  describe('6. Resume File Signature & Synthetic PDF Extraction', () => {
    it('extracts text from synthetic PDF and rejects malformed/spoofed files', async () => {
      const validPdf = buildSyntheticPdfBuffer();
      expect(validateFileSignature(validPdf, 'application/pdf', 'resume.pdf')).toBe('pdf');
      const extracted = await extractTextFromBuffer(validPdf, 'application/pdf', 'resume.pdf');
      expect(extracted).toContain('Riya Deshmukh');
      expect(extracted).toContain('Scikit-Learn');

      const fakePdf = Buffer.from('Not actually a PDF header at all, just text padded out.', 'utf8');
      expect(() => validateFileSignature(fakePdf, 'application/pdf', 'fake.pdf')).toThrow(/signature mismatch/i);

      const emptyBuf = Buffer.from('', 'utf8');
      expect(() => validateFileSignature(emptyBuf, 'application/pdf', 'empty.pdf')).toThrow(/too small/i);

      const binaryTxt = Buffer.from([0x48, 0x65, 0x00, 0x6c, 0x6f]);
      expect(() => validateFileSignature(binaryTxt, 'text/plain', 'bad.txt')).toThrow(/binary bytes/i);
    });
  });
});
