import express, { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import multer from 'multer';
import {
  getDatabase,
  getUserProfile,
  saveUserProfile,
  DEFAULT_USER_PROFILE,
  createBlankProfile,
  saveAssessmentRecord,
  getLatestAssessmentScores,
  getAssessmentHistory,
  setLearningProgressItem,
  getOrchestratorLogs,
  logOrchestratorEvent,
  getOrchestratorTraces,
  getChatHistory,
  clearChatHistory,
  countAdminUsers,
  listAllUsersAdmin,
  getIngestionReports,
  updateUserConsent,
  deleteUserDataAccount
} from './src/server/db.js';
import { calculateExplainableEmployability } from './src/server/employabilityEngine.js';
import { isGeminiConfigured } from './src/server/gemini.js';
import {
  searchOccupationsList,
  simulateWhatIfSkills,
  invalidateOccupationIndexCache
} from './src/server/careerMatchingEngine.js';
import { getSampledAptitudeQuestions } from './src/server/aptitudeEngine.js';
import { COMMUNICATION_PROMPTS } from './src/server/communicationEngine.js';
import { getTechnicalQuestionsForDomain } from './src/server/technicalAssessmentEngine.js';
import { CareerIQOrchestrator } from './src/server/orchestrator.js';
import { buildSkillEvidenceMap } from './src/server/evidenceEngine.js';
import { runResearchEvaluationBenchmark } from './src/server/integrationTest.js';
import { validateFileSignature } from './src/server/resumeParser.js';
import {
  buildKnowledgeGraphAndCrosswalks,
  getKnowledgeGraphStats,
  getOccupationGraphNeighborhood
} from './src/server/knowledgeGraphEngine.js';
import { getMLSystemStatus, predictCareerFamily } from './src/server/mlClient.js';
import { trainCareerMLModels } from './src/server/mlEngine.js';
import { runDatasetIngestion } from './src/server/ingestDatasets.js';
import {
  AuthenticatedRequest,
  optionalAuthMiddleware,
  requireAuthMiddleware,
  requireAdminMiddleware,
  resolveEffectiveUserId,
  registerStandardUser,
  loginUserWithCredentials,
  bootstrapInitialAdmin,
  checkAuthRateLimit
} from './src/server/auth.js';
import {
  profileUpdateSchema,
  resumePasteSchema,
  roadmapProgressSchema,
  mcqSubmissionSchema,
  communicationAnalyzeSchema,
  advisorPromptSchema,
  whatIfSchema,
  authRegisterSchema,
  authLoginSchema,
  adminBootstrapSchema,
  consentSchema
} from './src/server/validators.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json({ limit: '2mb' }));
app.use(optionalAuthMiddleware);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

function sanitizeError(err: unknown, fallback: string = 'Request failed'): string {
  if (err instanceof Error) {
    const msg = err.message;
    // Never expose raw SQL syntax errors or stack traces
    if (/sqlite|sql|syntax error|enoent|econnrefused/i.test(msg)) {
      return fallback;
    }
    return msg;
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// 1. Health & System Summary
// ---------------------------------------------------------------------------
app.get('/api/health', async (_req: Request, res: Response) => {
  try {
    const db = await getDatabase();
    const hasKey = isGeminiConfigured();

    const profCount = Number(db.exec('SELECT count(*) FROM profiles')[0]?.values[0]?.[0] || 0);
    const occCount = Number(db.exec('SELECT count(*) FROM occupations')[0]?.values[0]?.[0] || 0);
    const skillCount = Number(db.exec('SELECT count(*) FROM skills_taxonomy')[0]?.values[0]?.[0] || 0);
    const mlStatus = await getMLSystemStatus();

    res.json({
      status: 'healthy',
      database: 'SQLite (sql.js)',
      profileCount: profCount,
      occupationsCount: occCount,
      skillsCount: skillCount,
      geminiConfigured: hasKey,
      mlServiceConfigured: mlStatus.pythonMlService.configured,
      mlServiceReachable: mlStatus.pythonMlService.reachable,
      localMlActive: mlStatus.localTypeScriptMl.active,
      activeAgents: [
        'Resume Agent',
        'Skill Intelligence Agent',
        'Career Recommendation Agent',
        'Assessment Agent',
        'Skill Gap Agent',
        'Career Transition Agent',
        'Learning Roadmap Agent',
        'Explanation Agent',
        'Critic Verification Agent'
      ],
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    res.status(500).json({ status: 'error', error: sanitizeError(err, 'Health check failed') });
  }
});

// ---------------------------------------------------------------------------
// 2. Authentication, RBAC (ADMIN & USER only) & Privacy Controls
// ---------------------------------------------------------------------------
app.get('/api/auth/status', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const adminCount = await countAdminUsers();
    res.json({
      authenticated: Boolean(req.user),
      user: req.user || null,
      hasAdmin: adminCount > 0,
      adminPasscodeRequired: Boolean(process.env.ADMIN_PASSCODE?.trim())
    });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to check auth status') });
  }
});

app.get('/api/auth/me', requireAuthMiddleware, async (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.user });
});

app.post('/api/auth/register', async (req: Request, res: Response) => {
  try {
    if (!checkAuthRateLimit(`reg:${req.ip}`)) {
      res.status(429).json({ error: 'Too many authentication attempts. Please try again later.' });
      return;
    }
    const parsed = authRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration details' });
      return;
    }
    const { user, token } = await registerStandardUser(parsed.data);
    res.status(201).json({ success: true, user, token });
  } catch (err) {
    res.status(400).json({ error: sanitizeError(err, 'Registration failed') });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  try {
    if (!checkAuthRateLimit(`login:${req.ip}`)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please try again later.' });
      return;
    }
    const parsed = authLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password are required.' });
      return;
    }
    const { user, token } = await loginUserWithCredentials(parsed.data);
    res.json({ success: true, user, token });
  } catch (err) {
    res.status(401).json({ error: sanitizeError(err, 'Invalid credentials') });
  }
});

app.post('/api/auth/bootstrap-admin', async (req: Request, res: Response) => {
  try {
    if (!checkAuthRateLimit(`admin_boot:${req.ip}`)) {
      res.status(429).json({ error: 'Too many admin verification attempts. Please try again later.' });
      return;
    }
    const parsed = adminBootstrapSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid admin bootstrap payload' });
      return;
    }
    const { user, token } = await bootstrapInitialAdmin(parsed.data);
    res.status(201).json({ success: true, user, token });
  } catch (err) {
    const msg = sanitizeError(err, 'Admin bootstrap failed');
    const code = /already exists/i.test(msg) ? 403 : /passcode/i.test(msg) ? 403 : 400;
    res.status(code).json({ error: msg });
  }
});

app.put('/api/privacy/consent', requireAuthMiddleware, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = consentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'piiConsentAi boolean is required' });
      return;
    }
    await updateUserConsent(req.user!.id, parsed.data.piiConsentAi);
    res.json({ success: true, piiConsentAi: parsed.data.piiConsentAi });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to update privacy consent') });
  }
});

app.delete('/api/auth/account', requireAuthMiddleware, async (req: AuthenticatedRequest, res: Response) => {
  try {
    await deleteUserDataAccount(req.user!.id);
    res.json({ success: true, message: 'Account and all personal CareerIQ records have been deleted.' });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Account deletion failed') });
  }
});

// ---------------------------------------------------------------------------
// 3. Admin Management & Governance Routes (Strictly ADMIN role)
// ---------------------------------------------------------------------------
app.get(
  '/api/admin/overview',
  requireAuthMiddleware,
  requireAdminMiddleware,
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const users = await listAllUsersAdmin();
      const ingestionReports = await getIngestionReports();
      const kgStats = await getKnowledgeGraphStats();
      const rawMlStatus = await getMLSystemStatus();
      const { url: _internalMlUrl, ...safePythonStatus } = rawMlStatus.pythonMlService;
      const mlStatus = {
        ...rawMlStatus,
        pythonMlService: safePythonStatus
      };
      const traces = await getOrchestratorTraces(20);
      res.json({
        users,
        ingestionReports,
        kgStats,
        mlStatus,
        traces
      });
    } catch (err) {
      res.status(500).json({ error: sanitizeError(err, 'Failed to load admin overview') });
    }
  }
);

app.post(
  '/api/admin/ingest',
  requireAuthMiddleware,
  requireAdminMiddleware,
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const summary = await runDatasetIngestion({ createBackup: true });
      invalidateOccupationIndexCache();
      const kgStats = await buildKnowledgeGraphAndCrosswalks(true);
      res.json({ success: true, summary, kgStats });
    } catch (err) {
      res.status(500).json({ error: sanitizeError(err, 'Dataset re-ingestion failed') });
    }
  }
);

app.post(
  '/api/admin/retrain-ml',
  requireAuthMiddleware,
  requireAdminMiddleware,
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const artifact = await trainCareerMLModels(true);
      invalidateOccupationIndexCache();
      res.json({ success: true, version: artifact.version, metrics: artifact.metrics });
    } catch (err) {
      res.status(500).json({ error: sanitizeError(err, 'Model retraining failed') });
    }
  }
);

// ---------------------------------------------------------------------------
// 4. Knowledge Base, Knowledge Graph & ML Endpoints
// ---------------------------------------------------------------------------
app.get(
  '/api/knowledge-base/stats',
  requireAuthMiddleware,
  requireAdminMiddleware,
  async (_req: AuthenticatedRequest, res: Response) => {
  try {
    const db = await getDatabase();
    const onetCount = Number(
      db.exec(`SELECT count(*) FROM occupations WHERE dataset_source = 'O*NET 29.1'`)[0]?.values[0]?.[0] || 0
    );
    const escoCount = Number(
      db.exec(`SELECT count(*) FROM occupations WHERE dataset_source = 'ESCO v1.1'`)[0]?.values[0]?.[0] || 0
    );
    const ncoCount = Number(
      db.exec(`SELECT count(*) FROM occupations WHERE dataset_source = 'NCO-2015'`)[0]?.values[0]?.[0] || 0
    );
    const skillCount = Number(db.exec(`SELECT count(*) FROM skills_taxonomy`)[0]?.values[0]?.[0] || 0);
    const kgStats = await getKnowledgeGraphStats();

    res.json({
      onetOccupations: onetCount,
      escoOccupations: escoCount,
      ncoOccupations: ncoCount,
      totalOccupations: onetCount + escoCount + ncoCount,
      skillsTaxonomyCount: skillCount,
      kgStats,
      sources: ['O*NET 29.1 (US Department of Labor)', 'ESCO v1.1 (European Commission)']
    });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to query knowledge base stats') });
  }
});

app.get('/api/knowledge-base/search', async (req: Request, res: Response) => {
  try {
    const query = String(req.query.q || '').trim();
    if (!query) {
      res.json({ occupations: [], skills: [] });
      return;
    }

    const db = await getDatabase();
    const occStmt = db.prepare(`
      SELECT id, code, title, dataset_source, description, skills_json, source_uri
      FROM occupations
      WHERE title LIKE :q OR description LIKE :q OR code LIKE :q
      ORDER BY CASE WHEN dataset_source = 'O*NET 29.1' THEN 0 ELSE 1 END, title ASC
      LIMIT 20
    `);
    occStmt.bind({ ':q': `%${query}%` });

    const occupations: any[] = [];
    while (occStmt.step()) {
      const row = occStmt.getAsObject();
      occupations.push({
        ...row,
        skills: JSON.parse((row.skills_json as string) || '[]')
      });
    }
    occStmt.free();

    const skillStmt = db.prepare(`
      SELECT id, name, category, source, alt_labels_json
      FROM skills_taxonomy
      WHERE name LIKE :q
      LIMIT 25
    `);
    skillStmt.bind({ ':q': `%${query}%` });

    const skills: any[] = [];
    while (skillStmt.step()) {
      const sRow = skillStmt.getAsObject();
      skills.push({
        ...sRow,
        altLabels: JSON.parse((sRow.alt_labels_json as string) || '[]'),
        dataset_source: sRow.source
      });
    }
    skillStmt.free();

    res.json({ occupations, skills });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Search failed') });
  }
});

app.get('/api/occupations/list', async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || '');
    const limit = Math.min(50, Math.max(5, Number(req.query.limit || 25)));
    const occupations = await searchOccupationsList(q, limit);
    res.json({ occupations });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to list occupations') });
  }
});

app.get(
  '/api/kg/stats',
  requireAuthMiddleware,
  requireAdminMiddleware,
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const stats = await getKnowledgeGraphStats();
      res.json(stats);
    } catch (err) {
      res.status(500).json({ error: sanitizeError(err, 'Failed to load Knowledge Graph stats') });
    }
  }
);

app.get('/api/kg/neighborhood/:code', async (req: Request, res: Response) => {
  try {
    const data = await getOccupationGraphNeighborhood(String(req.params.code || ''));
    if (!data) {
      res.status(404).json({ error: 'Occupation node not found in Knowledge Graph' });
      return;
    }
    res.json(data);
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to inspect graph neighborhood') });
  }
});

app.get(
  '/api/ml/status',
  requireAuthMiddleware,
  requireAdminMiddleware,
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const status = await getMLSystemStatus();
      const { url: _internalUrl, ...safePythonStatus } = status.pythonMlService;
      res.json({
        ...status,
        pythonMlService: safePythonStatus
      });
    } catch (err) {
      res.status(500).json({ error: sanitizeError(err, 'Failed to inspect ML status') });
    }
  }
);

app.post('/api/ml/predict-family', async (req: Request, res: Response) => {
  try {
    const text = String(req.body?.text || '').trim();
    if (text.length < 3) {
      res.status(400).json({ error: 'Please provide skills or text to classify.' });
      return;
    }
    const predictions = await predictCareerFamily(text);
    res.json({ predictions });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Career family classification failed') });
  }
});

// ---------------------------------------------------------------------------
// 5. Resume Upload & Parsing (Magic-Byte Validation + Preview Draft Flow)
// ---------------------------------------------------------------------------
app.post('/api/resume/upload', upload.single('resume'), async (req: AuthenticatedRequest, res: Response) => {
  try {
    if (!req.file) {
      res.status(400).json({ error: 'No resume file uploaded' });
      return;
    }

    try {
      validateFileSignature(req.file.buffer, req.file.mimetype || '', req.file.originalname);
    } catch (sigErr: any) {
      res.status(400).json({ error: sigErr?.message || 'Invalid or unsupported resume file format' });
      return;
    }

    const userId = resolveEffectiveUserId(req);
    const autoSave = req.query.preview !== 'true' && req.body?.preview !== 'true';
    const extracted = await CareerIQOrchestrator.runResumeExtraction({
      buffer: req.file.buffer,
      mimeType: req.file.mimetype,
      filename: req.file.originalname,
      userId,
      allowExternalAi: req.user ? req.user.piiConsentAi === true : undefined
    });

    if (autoSave) {
      const existingProfile = await getUserProfile(userId);
      const updatedProfile = {
        ...existingProfile,
        name: extracted.name || existingProfile.name,
        email: extracted.email || existingProfile.email,
        headline: extracted.headline || existingProfile.headline,
        technicalSkills:
          extracted.technicalSkills.length > 0 ? extracted.technicalSkills : existingProfile.technicalSkills,
        softSkills: extracted.softSkills.length > 0 ? extracted.softSkills : existingProfile.softSkills,
        education: extracted.education.length > 0 ? extracted.education : existingProfile.education,
        experience: extracted.experience.length > 0 ? extracted.experience : existingProfile.experience,
        projects: extracted.projects.length > 0 ? extracted.projects : existingProfile.projects,
        certifications:
          extracted.certifications.length > 0 ? extracted.certifications : existingProfile.certifications,
        domains: extracted.domains.length > 0 ? extracted.domains : existingProfile.domains,
        interests: extracted.interests.length > 0 ? extracted.interests : existingProfile.interests,
        isDemoProfile: false,
        updatedAt: new Date().toISOString()
      };
      await saveUserProfile(updatedProfile);
      res.json({
        success: true,
        saved: true,
        extracted,
        profile: updatedProfile,
        filename: req.file.originalname,
        filesize: req.file.size
      });
      return;
    }

    res.json({
      success: true,
      saved: false,
      extracted,
      filename: req.file.originalname,
      filesize: req.file.size
    });
  } catch (err) {
    res.status(400).json({ error: sanitizeError(err, 'Resume parsing failed') });
  }
});

app.post('/api/resume/paste', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = resumePasteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid resume text' });
      return;
    }

    const userId = resolveEffectiveUserId(req);
    const { resumeText, preview } = parsed.data;
    const extracted = await CareerIQOrchestrator.runResumeExtraction({
      rawText: resumeText,
      userId,
      allowExternalAi: req.user ? req.user.piiConsentAi === true : undefined
    });
    const autoSave = preview !== true;

    if (autoSave) {
      const existingProfile = await getUserProfile(userId);
      const updatedProfile = {
        ...existingProfile,
        name: extracted.name || existingProfile.name,
        email: extracted.email || existingProfile.email,
        headline: extracted.headline || existingProfile.headline,
        technicalSkills:
          extracted.technicalSkills.length > 0 ? extracted.technicalSkills : existingProfile.technicalSkills,
        softSkills: extracted.softSkills.length > 0 ? extracted.softSkills : existingProfile.softSkills,
        education: extracted.education.length > 0 ? extracted.education : existingProfile.education,
        experience: extracted.experience.length > 0 ? extracted.experience : existingProfile.experience,
        projects: extracted.projects.length > 0 ? extracted.projects : existingProfile.projects,
        certifications:
          extracted.certifications.length > 0 ? extracted.certifications : existingProfile.certifications,
        domains: extracted.domains.length > 0 ? extracted.domains : existingProfile.domains,
        interests: extracted.interests.length > 0 ? extracted.interests : existingProfile.interests,
        isDemoProfile: false,
        updatedAt: new Date().toISOString()
      };
      await saveUserProfile(updatedProfile);
      res.json({ success: true, saved: true, extracted, profile: updatedProfile });
      return;
    }

    res.json({ success: true, saved: false, extracted });
  } catch (err) {
    res.status(400).json({ error: sanitizeError(err, 'Text parsing failed') });
  }
});

// ---------------------------------------------------------------------------
// 6. Career Recommendations, What-If Simulator, Skill Gap & Transition
// ---------------------------------------------------------------------------
app.get('/api/career/recommendations', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    const { profile, recommendations, traceId, criticReport } = await CareerIQOrchestrator.runCareerRecommendations(
      12,
      userId
    );
    const mlPredictions =
      profile.technicalSkills.length > 0 || profile.targetCareer
        ? await predictCareerFamily(`${profile.technicalSkills.join(' ')} ${profile.targetCareer}`)
        : [];
    res.json({
      recommendations,
      candidateSkillsCount: profile.technicalSkills.length,
      mlFamilyPredictions: mlPredictions,
      traceId,
      criticReport
    });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Career recommendation failed') });
  }
});

app.post('/api/career/what-if', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = whatIfSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid What-If simulation request' });
      return;
    }
    const userId = resolveEffectiveUserId(req);
    const profile = await getUserProfile(userId);
    const simulation = await simulateWhatIfSkills(
      profile,
      parsed.data.addedSkills,
      parsed.data.targetOccupationCode
    );
    res.json({ simulation });
  } catch (err) {
    const msg = sanitizeError(err, 'What-If simulation failed');
    const status = /was not found/i.test(msg) ? 404 : /required/i.test(msg) ? 400 : 500;
    res.status(status).json({ error: msg });
  }
});

app.get('/api/career/skill-gap', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    const target = String(req.query.target || '').trim();
    const gapResult = await CareerIQOrchestrator.runSkillGapAnalysis(target, userId);
    res.json(gapResult);
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Skill gap calculation failed') });
  }
});

app.get('/api/career/transition', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    const current = String(req.query.current || '').trim();
    const target = String(req.query.target || '').trim();
    const transition = await CareerIQOrchestrator.runCareerTransition(current, target, userId);
    res.json(transition);
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Career transition analysis failed') });
  }
});

// ---------------------------------------------------------------------------
// 7. Learning Roadmap & Progress
// ---------------------------------------------------------------------------
app.get('/api/roadmap', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    const target = String(req.query.target || '').trim();
    const roadmap = await CareerIQOrchestrator.runLearningRoadmap(target, userId);
    res.json(roadmap);
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to generate learning roadmap') });
  }
});

app.put('/api/roadmap/progress', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = roadmapProgressSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'skillName and boolean completed are required' });
      return;
    }
    const userId = resolveEffectiveUserId(req);
    await setLearningProgressItem(userId, parsed.data.skillName, parsed.data.completed);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to update learning progress') });
  }
});

// ---------------------------------------------------------------------------
// 8. User Profile GET / PUT / Reset / Start Fresh
// ---------------------------------------------------------------------------
app.get('/api/profile', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    const profile = await getUserProfile(userId);
    res.json(profile);
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to fetch user profile') });
  }
});

app.put('/api/profile', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields' });
      return;
    }
    const userId = resolveEffectiveUserId(req);
    const existing = await getUserProfile(userId);
    const merged = {
      ...existing,
      ...parsed.data,
      id: userId,
      piiConsentAi: req.user ? req.user.piiConsentAi === true : existing.piiConsentAi === true,
      isDemoProfile: parsed.data.isDemoProfile !== undefined ? parsed.data.isDemoProfile : false
    };
    const updated = await saveUserProfile(merged);
    res.json({ success: true, profile: updated });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to save user profile') });
  }
});

app.post('/api/profile/reset', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    const reset = await saveUserProfile({
      ...DEFAULT_USER_PROFILE,
      id: userId,
      isDemoProfile: true,
      updatedAt: new Date().toISOString()
    });
    res.json({ success: true, profile: reset });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to load sample profile') });
  }
});

app.post('/api/profile/start-fresh', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    const blank = await saveUserProfile(
      createBlankProfile(userId, req.user?.name || '', req.user?.email || '')
    );
    res.json({ success: true, profile: blank });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to clear profile') });
  }
});

// ---------------------------------------------------------------------------
// 9. Dashboard Endpoint
// ---------------------------------------------------------------------------
app.get('/api/dashboard', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    const profile = await getUserProfile(userId);
    const latestScores = await getLatestAssessmentScores(userId);

    const realCareerMatches = await CareerIQOrchestrator.runCareerRecommendations(5, userId);
    const roadmap =
      profile.technicalSkills.length > 0 || profile.targetCareer.trim()
        ? await CareerIQOrchestrator.runLearningRoadmap(profile.targetCareer, userId)
        : null;

    const roadmapRatio =
      roadmap && roadmap.totalItems > 0 ? roadmap.completedCount / roadmap.totalItems : 0;

    const employability = calculateExplainableEmployability(
      profile,
      latestScores.aptitude?.score,
      latestScores.communication?.score,
      latestScores.technical?.score,
      roadmapRatio
    );

    let completionScore = 0;
    if (profile.name.trim() && profile.headline.trim()) completionScore += 15;
    if (profile.education && profile.education.length > 0) completionScore += 20;
    if (profile.experience && profile.experience.length > 0) completionScore += 20;
    if (profile.technicalSkills && profile.technicalSkills.length >= 3) completionScore += 20;
    if (profile.projects && profile.projects.length >= 1) completionScore += 15;
    if (profile.certifications && profile.certifications.length >= 1) completionScore += 10;
    completionScore = Math.min(100, completionScore);

    const recentAssessments = {
      aptitude: latestScores.aptitude
        ? {
            taken: true,
            lastTakenDate: new Date(latestScores.aptitude.date).toLocaleDateString('en-US', {
              month: 'short',
              day: '2-digit',
              year: 'numeric'
            }),
            overallAccuracy: latestScores.aptitude.score,
            attemptedCount: latestScores.aptitude.details?.totalQuestions || 12
          }
        : null,
      communication: latestScores.communication
        ? {
            taken: true,
            lastTakenDate: new Date(latestScores.communication.date).toLocaleDateString('en-US', {
              month: 'short',
              day: '2-digit',
              year: 'numeric'
            }),
            overallScore: latestScores.communication.score,
            inputMode: latestScores.communication.details?.inputMode || 'typed',
            wordsPerMinute: latestScores.communication.details?.wordsPerMinute ?? null
          }
        : null,
      technical: latestScores.technical
        ? {
            taken: true,
            lastTakenDate: new Date(latestScores.technical.date).toLocaleDateString('en-US', {
              month: 'short',
              day: '2-digit',
              year: 'numeric'
            }),
            score: latestScores.technical.score
          }
        : null
    };

    const topMatches = realCareerMatches.recommendations;
    const missingSkillsPreview = roadmap
      ? roadmap.items.filter((i) => !i.completed).slice(0, 5)
      : [];

    const recommendedNextActions: Array<{
      id: string;
      title: string;
      description: string;
      targetTab: string;
      actionLabel: string;
    }> = [];

    if (completionScore < 60) {
      recommendedNextActions.push({
        id: 'act_profile',
        title: 'Complete your profile',
        description: 'Add your education, experience, and skills so recommendations reflect your background.',
        targetTab: 'profile',
        actionLabel: 'Edit Profile'
      });
    }
    if (profile.technicalSkills.length === 0) {
      recommendedNextActions.push({
        id: 'act_resume',
        title: 'Upload your resume',
        description: 'Extract your skills, education, and work history from a PDF, DOCX, or TXT file.',
        targetTab: 'resume',
        actionLabel: 'Upload Resume'
      });
    }
    if (topMatches.length > 0) {
      recommendedNextActions.push({
        id: 'act_careers',
        title: 'Explore your career matches',
        description: `Review why ${topMatches[0].title} matched your skills (${topMatches[0].matchScore}% alignment).`,
        targetTab: 'careers',
        actionLabel: 'View Matches'
      });
    }
    if (!recentAssessments.aptitude || !recentAssessments.technical || !recentAssessments.communication) {
      recommendedNextActions.push({
        id: 'act_assess',
        title: 'Complete a skills assessment',
        description: 'Practice aptitude, technical, or communication questions and track your scores.',
        targetTab: 'assessments',
        actionLabel: 'Open Assessments'
      });
    }

    res.json({
      profile,
      employability,
      profileCompletionPercentage: completionScore,
      topCareerMatches: topMatches.slice(0, 3),
      missingSkillsPreview,
      learningPlanPreview: roadmap ? roadmap.items.filter((i) => !i.completed).slice(0, 3) : [],
      recentAssessments,
      recommendedNextActions
    });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to generate dashboard data') });
  }
});

// ---------------------------------------------------------------------------
// 10. Assessments APIs (Categorized/Randomized Aptitude, Domain Technical, Typed vs Voice Comm)
// ---------------------------------------------------------------------------
app.get('/api/assessments/aptitude/questions', (req: Request, res: Response) => {
  const category = String(req.query.category || 'all');
  const difficulty = String(req.query.difficulty || 'all');
  const count = Math.min(24, Math.max(4, Number(req.query.count || 12)));
  const questions = getSampledAptitudeQuestions({ category, difficulty, count });
  const sanitized = questions.map(({ correctIndex, explanation, ...rest }) => rest);
  res.json({ questions: sanitized, total: sanitized.length });
});

app.post('/api/assessments/aptitude/submit', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = mcqSubmissionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid assessment submission format' });
      return;
    }
    const userId = resolveEffectiveUserId(req);
    const result = await CareerIQOrchestrator.runAssessmentEvaluation('aptitude', parsed.data);
    await saveAssessmentRecord(userId, 'aptitude', result.overallScore, result);
    res.json({ success: true, result });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Aptitude evaluation failed') });
  }
});

app.get('/api/assessments/communication/prompts', (_req: Request, res: Response) => {
  res.json({ prompts: COMMUNICATION_PROMPTS });
});

app.post('/api/assessments/communication/analyze', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = communicationAnalyzeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid response payload' });
      return;
    }
    const userId = resolveEffectiveUserId(req);
    const profile = await getUserProfile(userId);
    const result = await CareerIQOrchestrator.runAssessmentEvaluation('communication', {
      ...parsed.data,
      userId,
      allowExternalAi: req.user ? req.user.piiConsentAi === true : profile.piiConsentAi === true
    });
    await saveAssessmentRecord(userId, 'communication', result.overallScore, result);
    res.json({ success: true, result });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Communication analysis failed') });
  }
});

app.get('/api/assessments/technical/questions', async (req: AuthenticatedRequest, res: Response) => {
  const userId = resolveEffectiveUserId(req);
  const profile = await getUserProfile(userId);
  const domain = String(req.query.domain || 'auto');
  const questions = getTechnicalQuestionsForDomain(domain, profile.targetCareer);
  const sanitized = questions.map(({ correctIndex, explanation, ...rest }) => rest);
  res.json({ questions: sanitized, total: sanitized.length, domain });
});

app.post('/api/assessments/technical/submit', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = mcqSubmissionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid technical submission format' });
      return;
    }
    const userId = resolveEffectiveUserId(req);
    const result = await CareerIQOrchestrator.runAssessmentEvaluation('technical', parsed.data);
    await saveAssessmentRecord(userId, 'technical', result.overallScore, result);
    res.json({ success: true, result });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Technical assessment evaluation failed') });
  }
});

app.get('/api/assessments/latest', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    const latest = await getLatestAssessmentScores(userId);
    const history = await getAssessmentHistory(userId);
    res.json({ latest, history });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to fetch assessments history') });
  }
});

// ---------------------------------------------------------------------------
// 11. Gemini Career Assistant API + Persisted Conversation History
// ---------------------------------------------------------------------------
app.get('/api/gemini/history', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    const messages = await getChatHistory(userId, 50);
    res.json({ messages });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to load chat history') });
  }
});

app.delete('/api/gemini/history', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    await clearChatHistory(userId);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to clear chat history') });
  }
});

app.post('/api/gemini/advisor', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const parsed = advisorPromptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please enter a valid question.' });
      return;
    }
    const userId = resolveEffectiveUserId(req);
    const result = await CareerIQOrchestrator.runCareerAssistantExplanation(
      parsed.data.prompt,
      parsed.data.topic,
      userId
    );
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Unable to generate guidance right now.') });
  }
});

// ---------------------------------------------------------------------------
// 12. Orchestrator Activity Logs, Blackboard Traces, Evidence & Research Benchmark
// ---------------------------------------------------------------------------
app.get(
  '/api/orchestrator/logs',
  requireAuthMiddleware,
  requireAdminMiddleware,
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const logs = await getOrchestratorLogs(40);
      const traces = await getOrchestratorTraces(15);
      res.json({ logs, traces });
    } catch (err) {
      res.status(500).json({ error: sanitizeError(err, 'Failed to load activity logs') });
    }
  }
);

app.get('/api/profile/evidence', async (req: AuthenticatedRequest, res: Response) => {
  try {
    const userId = resolveEffectiveUserId(req);
    const profile = await getUserProfile(userId);
    const latest = await getLatestAssessmentScores(userId);
    const evMap = buildSkillEvidenceMap(profile, latest);
    res.json({
      skills: Array.from(evMap.values()).sort((a, b) => b.confidence - a.confidence)
    });
  } catch (err) {
    res.status(500).json({ error: sanitizeError(err, 'Failed to analyze skill evidence') });
  }
});

app.get(
  '/api/research/benchmark',
  requireAuthMiddleware,
  requireAdminMiddleware,
  async (_req: AuthenticatedRequest, res: Response) => {
    try {
      const report = await runResearchEvaluationBenchmark();
      res.json(report);
    } catch (err) {
      res.status(500).json({ error: sanitizeError(err, 'Failed to execute research benchmark') });
    }
  }
);

// ---------------------------------------------------------------------------
// 13. Start Server & Vite Middleware
// ---------------------------------------------------------------------------
async function startServer() {
  const httpServer = http.createServer(app);
  const isProduction = process.env.NODE_ENV === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR !== 'true' ? { server: httpServer } : false
      },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    logOrchestratorEvent('System', 'SERVER_STARTED', { port: PORT }).catch(() => {});
    console.log(`CareerIQ AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});
