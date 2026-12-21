import { test, expect } from '@playwright/test';
import {
  startIsolatedTestServer,
  IsolatedServerHandle,
  SYNTHETIC_ADMIN
} from '../helpers/testFixtures.js';

let server: IsolatedServerHandle;

test.describe('Playwright E2E: Admin Journey, RBAC Boundaries & Fallback UI', () => {
  test.beforeAll(async () => {
    server = await startIsolatedTestServer({
      port: 3102,
      adminPasscode: SYNTHETIC_ADMIN.passcode,
      geminiApiKey: '',
      mlServiceUrl: ''
    });
  });

  test.afterAll(async () => {
    if (server) {
      await server.stop();
    }
  });

  test('validates first-admin bootstrap, admin governance dashboard, Gemini fallback badge, and USER RBAC', async ({
    page
  }) => {
    await page.goto(server.baseUrl, { waitUntil: 'domcontentloaded' });

    // 1. Open Admin Setup and test invalid passcode negative flow
    await page.locator('header button:has-text("Sign In")').click();
    await expect(page.locator('button:has-text("Admin Setup")')).toBeVisible();
    await page.locator('button:has-text("Admin Setup")').click();

    await page.locator('input[placeholder="e.g. Aarav Sharma"]').fill(SYNTHETIC_ADMIN.name);
    await page.locator('input[placeholder="you@example.com"]').fill(SYNTHETIC_ADMIN.email);
    await page.locator('input[placeholder="••••••••"]').fill(SYNTHETIC_ADMIN.password);
    await page.locator('input[placeholder="Enter server admin passcode"]').fill('WRONG-PASSCODE');
    await page.locator('button[type="submit"]:has-text("Initialize Admin Account")').click();
    await expect(page.locator('main')).toContainText(/Invalid admin verification passcode/i);

    // 2. Submit valid passcode -> becomes ADMIN
    await page.locator('input[placeholder="Enter server admin passcode"]').fill(SYNTHETIC_ADMIN.passcode);
    await page.locator('button[type="submit"]:has-text("Initialize Admin Account")').click();

    await expect(page.locator('header')).toContainText('ADMIN');
    await expect(page.locator('aside nav button:has-text("Admin Governance")')).toBeVisible();

    // 3. Open Admin Governance dashboard, check stats, ML controls & trigger dataset re-ingestion
    await page.locator('aside nav button:has-text("Admin Governance")').click();
    await expect(page.locator('main')).toContainText('Admin Governance & Platform Operations');
    await expect(page.locator('main')).toContainText('Not Configured (TS Active)');
    await expect(page.locator('button:has-text("Retrain ML Model")')).toBeVisible();
    await expect(page.locator('main')).toContainText('Dataset Ingestion & Validation Reports');

    await page.locator('button:has-text("Re-ingest Datasets")').click();
    await expect(page.locator('main')).toContainText(
      /Clean dataset re-ingestion completed \(4055 occupations, \d+ KG nodes\)\./,
      { timeout: 45000 }
    );
    await page.screenshot({ path: 'tests/artifacts/05-admin-governance.png', fullPage: true });

    // 4. Verify Coach shows grounded deterministic fallback badge when GEMINI_API_KEY is unset
    await page.locator('aside nav button:has-text("AI Career Assistant")').click();
    await page.locator('input[placeholder*="Ask a question"]').fill('What skill should I learn next?');
    await page.locator('button:has-text("Send")').click();
    await expect(page.locator('main')).toContainText('Grounded deterministic fallback');
    await page.screenshot({ path: 'tests/artifacts/06-coach-fallback.png', fullPage: true });

    // 5. Log out, verify Admin Setup disappears, register normal USER, confirm no Admin Governance nav
    await page.locator('header button:has-text("Sign Out")').click();
    await page.locator('header button:has-text("Sign In")').click();
    await expect(page.locator('button:has-text("Admin Setup")')).toHaveCount(0);

    await page.locator('button:has-text("Register")').click();
    await page.locator('input[placeholder="e.g. Aarav Sharma"]').fill('Standard User');
    await page.locator('input[placeholder="you@example.com"]').fill(`user.rbac.${Date.now()}@careeriq-synth.local`);
    await page.locator('input[type="password"]').fill('StandardUser!2026');
    await page.locator('button[type="submit"]:has-text("Create Account")').click();

    await expect(page.locator('header')).toContainText('USER');
    await expect(page.locator('aside nav button:has-text("Admin Governance")')).toHaveCount(0);
  });
});
