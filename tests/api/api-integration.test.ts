import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import jwt from 'jsonwebtoken';
import {
  startIsolatedTestServer,
  IsolatedServerHandle,
  SYNTHETIC_USER,
  SYNTHETIC_ADMIN,
  SYNTHETIC_RESUME_TEXT,
  buildSyntheticPdfBuffer
} from '../helpers/testFixtures.js';

describe('Express API Integration Tests (User Journey, Admin Journey, Negative & Fallback Paths)', () => {
  let server: IsolatedServerHandle;
  let userToken = '';
  let adminToken = '';

  beforeAll(async () => {
    server = await startIsolatedTestServer({
      port: 3101,
      adminPasscode: SYNTHETIC_ADMIN.passcode,
      geminiApiKey: '',
      mlServiceUrl: ''
    });
  });

  afterAll(async () => {
    if (server) {
      await server.stop();
    }
  });

  const authHeaders = (token: string, extra: Record<string, string> = {}) => ({
    Authorization: `Bearer ${token}`,
    ...extra
  });

  describe('1. System Health & Missing Optional Keys', () => {
    it('reports healthy SQLite/ML status even when GEMINI_API_KEY and ML_SERVICE_URL are unset', async () => {
      const res = await fetch(`${server.baseUrl}/api/health`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.status).toBe('healthy');
      expect(data.occupationsCount).toBe(4055);
      expect(data.skillsCount).toBe(22738);
      expect(data.geminiConfigured).toBe(false);
      expect(data.mlServiceConfigured).toBe(false);
      expect(data.localMlActive).toBe(true);
    });
  });

  describe('2. Complete Authenticated User Journey', () => {
    it('registers a new USER, logs in, and resolves /api/auth/me', async () => {
      const regRes = await fetch(`${server.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: SYNTHETIC_USER.name,
          email: SYNTHETIC_USER.email,
          password: SYNTHETIC_USER.password,
          piiConsentAi: true
        })
      });
      expect(regRes.status).toBe(201);
      const regData = await regRes.json();
      expect(regData.user.role).toBe('USER');
      expect(regData.token).toBeTruthy();

      const loginRes = await fetch(`${server.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: SYNTHETIC_USER.email,
          password: SYNTHETIC_USER.password
        })
      });
      expect(loginRes.status).toBe(200);
      const loginData = await loginRes.json();
      userToken = loginData.token;

      const meRes = await fetch(`${server.baseUrl}/api/auth/me`, {
        headers: authHeaders(userToken)
      });
      expect(meRes.status).toBe(200);
      const meData = await meRes.json();
      expect(meData.user.email).toBe(SYNTHETIC_USER.email.toLowerCase());
    });

    it('updates user profile and persists changes', async () => {
      const putRes = await fetch(`${server.baseUrl}/api/profile`, {
        method: 'PUT',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          name: SYNTHETIC_USER.name,
          email: SYNTHETIC_USER.email,
          headline: 'Junior Data Engineer',
          persona: 'fresh_graduate',
          currentCareer: 'Software Developer',
          targetCareer: 'Data Scientist',
          technicalSkills: ['Python', 'SQL', 'Docker'],
          softSkills: ['Problem Solving', 'Communication'],
          isDemoProfile: false
        })
      });
      expect(putRes.status).toBe(200);
      const putData = await putRes.json();
      expect(putData.profile.targetCareer).toBe('Data Scientist');
      expect(putData.profile.technicalSkills).toContain('Docker');
    });

    it('uploads a synthetic PDF resume, extracts skills with deterministic fallback, and saves to profile', async () => {
      const pdfBuf = buildSyntheticPdfBuffer();
      const form = new FormData();
      form.append('resume', new Blob([new Uint8Array(pdfBuf)], { type: 'application/pdf' }), 'synthetic_resume.pdf');

      const uploadRes = await fetch(`${server.baseUrl}/api/resume/upload?preview=true`, {
        method: 'POST',
        headers: authHeaders(userToken),
        body: form
      });
      expect(uploadRes.status).toBe(200);
      const uploadData = await uploadRes.json();
      expect(uploadData.extracted.extractionMethod).toBe('taxonomy-rule-based');
      expect(uploadData.extracted.technicalSkills).toEqual(
        expect.arrayContaining(['Python', 'SQL', 'Scikit-Learn', 'Docker'])
      );

      const saveRes = await fetch(`${server.baseUrl}/api/profile`, {
        method: 'PUT',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ...uploadData.extracted,
          targetCareer: 'Data Scientist',
          currentCareer: 'Software Developer',
          isDemoProfile: false
        })
      });
      expect(saveRes.status).toBe(200);
    });

    it('generates recommendations, runs What-If simulation, skill gap, and career transition', async () => {
      const recRes = await fetch(`${server.baseUrl}/api/career/recommendations`, {
        headers: authHeaders(userToken)
      });
      expect(recRes.status).toBe(200);
      const recData = await recRes.json();
      expect(recData.recommendations.length).toBeGreaterThan(0);
      expect(recData.mlFamilyPredictions.length).toBeGreaterThan(0);

      const targetCode = recData.recommendations[0].occupationCode;
      const whatIfRes = await fetch(`${server.baseUrl}/api/career/what-if`, {
        method: 'POST',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          targetOccupationCode: targetCode,
          addedSkills: ['Tableau', 'Kubernetes', 'Apache Spark']
        })
      });
      expect(whatIfRes.status).toBe(200);
      const whatIfData = await whatIfRes.json();
      expect(whatIfData.simulation.afterSkillCoverage).toBeGreaterThanOrEqual(
        whatIfData.simulation.beforeSkillCoverage
      );

      const gapRes = await fetch(`${server.baseUrl}/api/career/skill-gap?target=15-2051.01`, {
        headers: authHeaders(userToken)
      });
      expect(gapRes.status).toBe(200);
      const gapData = await gapRes.json();
      expect(gapData.totalRequiredCount).toBeGreaterThan(0);

      const transRes = await fetch(
        `${server.baseUrl}/api/career/transition?current=Software+Developer&target=Data+Scientist`,
        { headers: authHeaders(userToken) }
      );
      expect(transRes.status).toBe(200);
      const transData = await transRes.json();
      expect(transData.graphShortestPath.length).toBeGreaterThanOrEqual(2);
    });

    it('completes Aptitude, Technical, and Communication assessments and updates latest history', async () => {
      const aptQs = await fetch(`${server.baseUrl}/api/assessments/aptitude/questions?count=6`, {
        headers: authHeaders(userToken)
      }).then((r) => r.json());
      expect(aptQs.questions.length).toBe(6);

      const aptAnswers: Record<string, number> = {};
      aptQs.questions.forEach((q: any) => {
        aptAnswers[q.id] = 0;
      });
      const aptSub = await fetch(`${server.baseUrl}/api/assessments/aptitude/submit`, {
        method: 'POST',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          answers: aptAnswers,
          questionIds: aptQs.questions.map((q: any) => q.id),
          timeSpentSeconds: 95
        })
      });
      expect(aptSub.status).toBe(200);

      const techQs = await fetch(`${server.baseUrl}/api/assessments/technical/questions?domain=data_ml`, {
        headers: authHeaders(userToken)
      }).then((r) => r.json());
      expect(techQs.questions.length).toBe(8);

      const techAnswers: Record<string, number> = {};
      techQs.questions.forEach((q: any) => {
        techAnswers[q.id] = 1;
      });
      const techSub = await fetch(`${server.baseUrl}/api/assessments/technical/submit`, {
        method: 'POST',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          answers: techAnswers,
          questionIds: techQs.questions.map((q: any) => q.id),
          timeSpentSeconds: 140
        })
      });
      expect(techSub.status).toBe(200);

      const commSub = await fetch(`${server.baseUrl}/api/assessments/communication/analyze`, {
        method: 'POST',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          promptId: 'comm_star_01',
          inputMode: 'typed',
          transcript:
            'In my data internship, the situation involved messy customer records. My task was cleaning 50k rows. I wrote Python and SQL validation checks, which reduced pipeline failures by 40%.'
        })
      });
      expect(commSub.status).toBe(200);
      const commData = await commSub.json();
      expect(commData.result.wordsPerMinute).toBeNull();
      expect(commData.result.evaluationMethod).toBe('deterministic');

      const latest = await fetch(`${server.baseUrl}/api/assessments/latest`, {
        headers: authHeaders(userToken)
      }).then((r) => r.json());
      expect(latest.latest.aptitude).toBeDefined();
      expect(latest.latest.technical).toBeDefined();
      expect(latest.latest.communication).toBeDefined();
    });

    it('generates Learning Roadmap, toggles module completion, queries AI Coach fallback, and inspects KG', async () => {
      const rmRes = await fetch(`${server.baseUrl}/api/roadmap?target=15-2051.01`, {
        headers: authHeaders(userToken)
      });
      expect(rmRes.status).toBe(200);
      const rmData = await rmRes.json();
      expect(rmData.items.length).toBeGreaterThan(0);

      const firstSkill = rmData.items[0].skillName;
      const progRes = await fetch(`${server.baseUrl}/api/roadmap/progress`, {
        method: 'PUT',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ skillName: firstSkill, completed: true })
      });
      expect(progRes.status).toBe(200);

      const rmAfter = await fetch(`${server.baseUrl}/api/roadmap?target=15-2051.01`, {
        headers: authHeaders(userToken)
      }).then((r) => r.json());
      expect(rmAfter.completedCount).toBeGreaterThanOrEqual(1);

      const advRes = await fetch(`${server.baseUrl}/api/gemini/advisor`, {
        method: 'POST',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prompt: 'What skill should I learn next and why?' })
      });
      expect(advRes.status).toBe(200);
      const advData = await advRes.json();
      expect(advData.fallbackUsed).toBe(true);
      expect(advData.reply.length).toBeGreaterThan(30);

      const kgRes = await fetch(`${server.baseUrl}/api/kg/neighborhood/15-2051.01`);
      expect(kgRes.status).toBe(200);
      const kgData = await kgRes.json();
      expect(kgData.requiredSkills.length).toBeGreaterThan(0);
    });
  });

  describe('3. Admin Journey & Role Authorization Boundaries', () => {
    it('rejects wrong ADMIN_PASSCODE and blocks normal USER from all Admin routes', async () => {
      const badBoot = await fetch(`${server.baseUrl}/api/auth/bootstrap-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: SYNTHETIC_ADMIN.name,
          email: SYNTHETIC_ADMIN.email,
          password: SYNTHETIC_ADMIN.password,
          passcode: 'WRONG-PASSCODE'
        })
      });
      expect(badBoot.status).toBe(403);

      for (const [method, endpoint] of [
        ['GET', '/api/admin/overview'],
        ['POST', '/api/admin/ingest'],
        ['POST', '/api/admin/retrain-ml']
      ] as const) {
        const res = await fetch(`${server.baseUrl}${endpoint}`, {
          method,
          headers: authHeaders(userToken)
        });
        expect(res.status).toBe(403);
      }
    });

    it('bootstraps initial ADMIN with valid passcode, logs in, inspects stats, and verifies ingestion', async () => {
      const bootRes = await fetch(`${server.baseUrl}/api/auth/bootstrap-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: SYNTHETIC_ADMIN.name,
          email: SYNTHETIC_ADMIN.email,
          password: SYNTHETIC_ADMIN.password,
          passcode: SYNTHETIC_ADMIN.passcode
        })
      });
      expect(bootRes.status).toBe(201);
      const bootData = await bootRes.json();
      expect(bootData.user.role).toBe('ADMIN');
      adminToken = bootData.token;

      const secondBoot = await fetch(`${server.baseUrl}/api/auth/bootstrap-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Second Admin',
          email: 'second.admin@careeriq-synth.local',
          password: 'Password1234',
          passcode: SYNTHETIC_ADMIN.passcode
        })
      });
      expect(secondBoot.status).toBe(403);

      const overviewRes = await fetch(`${server.baseUrl}/api/admin/overview`, {
        headers: authHeaders(adminToken)
      });
      expect(overviewRes.status).toBe(200);
      const overview = await overviewRes.json();
      expect(overview.users.length).toBeGreaterThanOrEqual(2);
      expect(overview.kgStats.totalNodes).toBeGreaterThan(5000);
      expect(overview.mlStatus.localTypeScriptMl.active).toBe(true);
      expect(overview.mlStatus.pythonMlService.configured).toBe(false);

      // Testing dataset ingestion in isolated temp dir; ML retraining skipped per Phase 2 rules
      const ingestRes = await fetch(`${server.baseUrl}/api/admin/ingest`, {
        method: 'POST',
        headers: authHeaders(adminToken)
      });
      expect(ingestRes.status).toBe(200);
      const ingestData = await ingestRes.json();
      expect(ingestData.success).toBe(true);
      expect(
        ingestData.summary.onetOccupationsCount + ingestData.summary.escoOccupationsCount
      ).toBe(4055);
      expect(ingestData.kgStats.totalNodes).toBeGreaterThan(5000);
    });

    it('enforces 401 (Guest), 403 (USER), and 200 (ADMIN) on internal logs, benchmark, and stats endpoints', async () => {
      const protectedEndpoints = [
        '/api/orchestrator/logs',
        '/api/research/benchmark',
        '/api/ml/status',
        '/api/kg/stats',
        '/api/knowledge-base/stats'
      ];

      for (const endpoint of protectedEndpoints) {
        // Guest (unauthenticated) must receive 401 Unauthorized
        const guestRes = await fetch(`${server.baseUrl}${endpoint}`);
        expect(guestRes.status).toBe(401);

        // Authenticated standard USER must receive 403 Forbidden
        const userRes = await fetch(`${server.baseUrl}${endpoint}`, {
          headers: authHeaders(userToken)
        });
        expect(userRes.status).toBe(403);

        // Authenticated ADMIN must receive 200 OK
        const adminRes = await fetch(`${server.baseUrl}${endpoint}`, {
          headers: authHeaders(adminToken)
        });
        expect(adminRes.status).toBe(200);
      }

      // Verify /api/ml/status and /api/admin/overview do not expose raw internal ML_SERVICE_URL
      const mlStatusData = await fetch(`${server.baseUrl}/api/ml/status`, {
        headers: authHeaders(adminToken)
      }).then((r) => r.json());
      expect(mlStatusData.pythonMlService.url).toBeUndefined();
    });
  });

  describe('4. Negative & Security Boundary Tests', () => {
    it('rejects invalid login credentials and duplicate registration', async () => {
      const badLogin = await fetch(`${server.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: SYNTHETIC_USER.email, password: 'WrongPassword!' })
      });
      expect(badLogin.status).toBe(401);

      const dupReg = await fetch(`${server.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Dup User',
          email: SYNTHETIC_USER.email,
          password: 'Password123!'
        })
      });
      expect(dupReg.status).toBe(400);
    });

    it('rejects unauthenticated, invalid, and expired JWT requests', async () => {
      const expiredToken = jwt.sign(
        {
          sub: 'expired-user-id',
          email: SYNTHETIC_USER.email,
          name: SYNTHETIC_USER.name,
          role: 'USER'
        },
        'isolated-test-jwt-secret-key-2026',
        { expiresIn: -10 }
      );

      for (const [method, path] of [
        ['GET', '/api/auth/me'],
        ['GET', '/api/admin/overview'],
        ['PUT', '/api/privacy/consent'],
        ['DELETE', '/api/auth/account']
      ] as const) {
        const unauth = await fetch(`${server.baseUrl}${path}`, { method });
        expect(unauth.status).toBe(401);

        const badJwt = await fetch(`${server.baseUrl}${path}`, {
          method,
          headers: { Authorization: 'Bearer invalid.jwt.signature' }
        });
        expect(badJwt.status).toBe(401);

        const expJwt = await fetch(`${server.baseUrl}${path}`, {
          method,
          headers: { Authorization: `Bearer ${expiredToken}` }
        });
        expect(expJwt.status).toBe(401);
      }
    });

    it('rejects invalid resume uploads and malformed/empty request payloads', async () => {
      const badForm = new FormData();
      badForm.append('resume', new Blob(['plain text pretending to be pdf'], { type: 'application/pdf' }), 'spoof.pdf');
      const spoofRes = await fetch(`${server.baseUrl}/api/resume/upload`, {
        method: 'POST',
        body: badForm
      });
      expect(spoofRes.status).toBe(400);

      const shortPaste = await fetch(`${server.baseUrl}/api/resume/paste`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resumeText: 'Too short' })
      });
      expect(shortPaste.status).toBe(400);

      const emptyAdvisor = await fetch(`${server.baseUrl}/api/gemini/advisor`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: '' })
      });
      expect(emptyAdvisor.status).toBe(400);

      const shortComm = await fetch(`${server.baseUrl}/api/assessments/communication/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript: 'hi', inputMode: 'typed' })
      });
      expect(shortComm.status).toBe(400);

      const badWhatIf = await fetch(`${server.baseUrl}/api/career/what-if`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetOccupationCode: '15-2051.01', addedSkills: [] })
      });
      expect(badWhatIf.status).toBe(400);
    });

    it('keeps resume paste fallback functional when GEMINI_API_KEY is missing', async () => {
      const pasteRes = await fetch(`${server.baseUrl}/api/resume/paste`, {
        method: 'POST',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ resumeText: SYNTHETIC_RESUME_TEXT, preview: true })
      });
      expect(pasteRes.status).toBe(200);
      const data = await pasteRes.json();
      expect(data.extracted.extractionMethod).toBe('taxonomy-rule-based');
      expect(data.extracted.technicalSkills.length).toBeGreaterThanOrEqual(4);
    });
  });

  describe('5. Phase 2 Bug-Fix Regression Checks Over HTTP API', () => {
    it('Bug 1: evaluates exact What-If target code beyond top 60 and returns 404 for unknown occupation', async () => {
      const whatIfExact = await fetch(`${server.baseUrl}/api/career/what-if`, {
        method: 'POST',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          targetOccupationCode: '15-2051.01',
          addedSkills: ['Tableau', 'Microsoft Power BI']
        })
      });
      expect(whatIfExact.status).toBe(200);
      const exactData = await whatIfExact.json();
      expect(exactData.simulation.targetOccupationCode).toBe('15-2051.01');
      expect(exactData.simulation.afterSkillCoverage).toBeGreaterThanOrEqual(
        exactData.simulation.beforeSkillCoverage
      );

      const whatIfMissing = await fetch(`${server.baseUrl}/api/career/what-if`, {
        method: 'POST',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          targetOccupationCode: '99-9999.99',
          addedSkills: ['Python']
        })
      });
      expect(whatIfMissing.status).toBe(404);
    });

    it('Bug 2: enforces privacy consent (piiConsentAi=false) across profile save and AI routes', async () => {
      const revokeRes = await fetch(`${server.baseUrl}/api/privacy/consent`, {
        method: 'PUT',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ piiConsentAi: false })
      });
      expect(revokeRes.status).toBe(200);

      // Attempting to spoof piiConsentAi via /api/profile must not override /api/privacy/consent
      const spoofProfileRes = await fetch(`${server.baseUrl}/api/profile`, {
        method: 'PUT',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ piiConsentAi: true, headline: 'Consent Preserved Test' })
      });
      expect(spoofProfileRes.status).toBe(200);
      const spoofProfileData = await spoofProfileRes.json();
      expect(spoofProfileData.profile.piiConsentAi).toBe(false);

      const advisorRes = await fetch(`${server.baseUrl}/api/gemini/advisor`, {
        method: 'POST',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prompt: 'What skill should I learn next?' })
      });
      expect(advisorRes.status).toBe(200);
      const advisorData = await advisorRes.json();
      expect(advisorData.fallbackUsed).toBe(true);

      // Restore consent cleanly
      await fetch(`${server.baseUrl}/api/privacy/consent`, {
        method: 'PUT',
        headers: authHeaders(userToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ piiConsentAi: true })
      });
    });

    it('Bug 3: returns skillDataAvailable=false and O*NET alternative on ESCO data scientist recommendation', async () => {
      const recRes = await fetch(`${server.baseUrl}/api/career/recommendations`, {
        headers: authHeaders(userToken)
      });
      expect(recRes.status).toBe(200);
      const recData = await recRes.json();
      const escoDs = recData.recommendations.find((r: any) => r.occupationCode === 'ESCO-2511.4');
      expect(escoDs).toBeDefined();
      expect(escoDs.skillDataAvailable).toBe(false);
      expect(escoDs.onetAlternative?.occupationCode).toBe('15-2051.00');
    });
  });
});
