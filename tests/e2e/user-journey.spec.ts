import { test, expect } from '@playwright/test';
import { buildSyntheticPdfBuffer } from '../helpers/testFixtures.js';

const LIVE_URL = 'http://127.0.0.1:3000';

test.describe('Playwright E2E (Live :3000): User Journey & Live Gemini Hang Check', () => {
  test('executes live :3000 auth, profile, recommendations, gap, transition, assessments, roadmap, KG, and cleanup', async ({
    page
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const txt = msg.text();
        if (!/WebSocket/i.test(txt)) {
          consoleErrors.push(txt);
        }
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    const uniqueEmail = `e2e.live.${Date.now()}@careeriq-synth.local`;
    const password = 'E2eUser!Pass2026';

    // 1. Load live dashboard
    await page.goto(LIVE_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('aside')).toContainText('CareerIQ AI');
    await expect(page.locator('header h1')).toContainText('Dashboard');

    // 2. Negative UI check: invalid login
    await page.locator('header button:has-text("Sign In")').click();
    await page.locator('input[placeholder="you@example.com"]').fill('nonexistent.e2e@careeriq-synth.local');
    await page.locator('input[type="password"]').fill('BadPassword123!');
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator('main')).toContainText(/Invalid email or password/i);

    // 3. Register new synthetic USER
    await page.locator('button:has-text("Register")').click();
    await page.locator('input[placeholder="e.g. Aarav Sharma"]').fill('Riya Live Deshmukh');
    await page.locator('input[placeholder="you@example.com"]').fill(uniqueEmail);
    await page.locator('input[type="password"]').fill(password);
    await page.locator('button[type="submit"]:has-text("Create Account")').click();
    await expect(page.locator('header button:has-text("Sign Out")')).toBeVisible();
    await expect(page.locator('header')).toContainText('USER');

    // 4. Log out and log back in
    await page.locator('header button:has-text("Sign Out")').click();
    await expect(page.locator('header button:has-text("Sign In")')).toBeVisible();
    await page.locator('header button:has-text("Sign In")').click();
    await page.locator('input[placeholder="you@example.com"]').fill(uniqueEmail);
    await page.locator('input[type="password"]').fill(password);
    await page.locator('form button[type="submit"]').click();
    await expect(page.locator('header button:has-text("Sign Out")')).toBeVisible();

    // 4b. Verify consented user PDF extraction responds cleanly within 15s (Bug 2 live timeout/fallback guard)
    await page.locator('aside nav button:has-text("Resume Analysis")').click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'synthetic_consented_live.pdf',
      mimeType: 'application/pdf',
      buffer: buildSyntheticPdfBuffer()
    });
    await page.locator('button:has-text("Extract Information")').click();
    await expect(page.locator('main')).toContainText('Review & Edit Extracted Draft', { timeout: 15000 });

    // 5. Update Profile with skills & target role
    await page.locator('aside nav button:has-text("My Profile")').click();
    await page.locator('input[placeholder="e.g. Final Year Student, Retail Associate"]').fill('Software Developer');
    await page.locator('input[placeholder="e.g. Data Analyst, Software Developer"]').fill('Data Scientist');
    const techInput = page.locator('input[placeholder*="Add a technical skill"]');
    for (const sk of ['Python', 'SQL', 'Scikit-Learn', 'Docker']) {
      await techInput.fill(sk);
      await techInput.press('Enter');
    }
    await page.locator('button:has-text("Save Profile")').click();
    await expect(page.locator('main')).toContainText('Your profile changes have been saved.');

    // 6. Career Recommendations, Aligned Career Fields, What-If & Compare
    await page.locator('aside nav button:has-text("Career Recommendations")').click();
    await expect(page.locator('main')).toContainText('Top 3 Recommended Roles');
    await expect(page.locator('main')).toContainText('Aligned Career Fields');
    await page
      .locator('input[placeholder*="Docker, Kubernetes, TensorFlow"]')
      .fill('Tableau, Apache Spark, Kubernetes');
    await page.locator('button:has-text("Simulate")').click();
    await expect(page.locator('main')).toContainText('Simulated Match Change');

    const compareButtons = page.locator('button:has-text("Compare")');
    await compareButtons.nth(0).click();
    await compareButtons.nth(1).click();
    await expect(page.locator('main')).toContainText('Compare Selected Careers (2)');
    await page.screenshot({ path: 'tests/artifacts/01-live-recommendations.png', fullPage: true });

    // 7. Skill Gap Analysis (select O*NET Data Scientist to inspect real O*NET IM/LV weights)
    await page.locator('main button:has-text("Skill Gaps")').first().click();
    await page.locator('main button:has-text("Data Scientist")').first().click();
    await expect(page.locator('main')).toContainText('Skills Covered');
    await expect(page.locator('main')).toContainText('Skills I Am Missing');

    // 8. Career Transition + KG Dijkstra
    await page.locator('aside nav button:has-text("Career Transition")').click();
    await page.locator('input[placeholder*="Software Developer"]').fill('Software Developer');
    await page.locator('input[placeholder*="Data Scientist"]').fill('Data Scientist');
    await page.locator('form button:has-text("Compare")').click();
    await expect(page.locator('main')).toContainText('Knowledge Graph Dijkstra Shortest Path');

    // 9. Assessments (Aptitude + Technical)
    await page.locator('aside nav button:has-text("Assessments")').click();
    await page.locator('button:has-text("Start Test")').nth(0).click();
    await page.locator('button:has-text("Start Aptitude Test")').click();
    for (let i = 0; i < 12; i++) {
      await page.locator('button:has(span:text-is("A"))').first().click();
      const submitBtn = page.locator('button:has-text("Submit Answers")');
      if (await submitBtn.isVisible()) {
        await submitBtn.click();
        break;
      }
      await page.locator('button:has-text("Next")').click();
    }
    await expect(page.locator('main')).toContainText('Your Aptitude Test Results');
    await page.locator('button:has-text("Back to All Assessments")').click();

    await page.locator('button:has-text("Start Test")').nth(0).click();
    await page.locator('button:has-text("Start Technical Test")').click();
    for (let i = 0; i < 12; i++) {
      await page.locator('button:has(span:text-is("A"))').first().click();
      const submitBtn = page.locator('button:has-text("Submit Answers")');
      if (await submitBtn.isVisible()) {
        await submitBtn.click();
        break;
      }
      await page.locator('button:has-text("Next")').click();
    }
    await expect(page.locator('main')).toContainText('Technical Test Results');
    await page.screenshot({ path: 'tests/artifacts/02-live-assessments.png', fullPage: true });

    // 10. Learning Roadmap + Module Completion
    await page.locator('aside nav button:has-text("Learning Roadmap")').click();
    await expect(page.locator('main')).toContainText('Target career:');
    await page.locator('button:has-text("Mark Complete")').first().click();
    await expect(page.locator('button:has-text("Completed")').first()).toBeVisible();
    await expect(page.locator('main')).toContainText(/1 \/ \d+ completed/);

    // 11. Occupational Knowledge Base & KG Inspector
    await page.locator('aside nav button:has-text("Occupational Knowledge Base")').click();
    await expect(page.locator('main')).toContainText('Matching Occupations');
    await page.locator('button:has-text("Inspect Graph")').first().click();
    await expect(page.locator('main')).toContainText('Knowledge Graph Neighborhood');
    await page.screenshot({ path: 'tests/artifacts/03-live-knowledge-graph.png', fullPage: true });

    // 12. Delete Account cleanup
    await page.locator('aside nav button:has-text("My Profile")').click();
    await page.locator('button:has-text("Delete Account")').click();
    await page.locator('button:has-text("Confirm Permanent Delete")').click();
    await expect(page.locator('header button:has-text("Sign In")')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors.filter((e) => !/401/.test(e))).toEqual([]);
  });

  test('verifies live :3000 PDF resume extraction responds within 15s', async ({ page }) => {
    await page.goto(LIVE_URL, { waitUntil: 'domcontentloaded' });
    await page.locator('aside nav button:has-text("Resume Analysis")').click();
    const pdfBuf = buildSyntheticPdfBuffer();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'synthetic_live_probe.pdf',
      mimeType: 'application/pdf',
      buffer: pdfBuf
    });
    await page.locator('button:has-text("Extract Information")').click();
    await expect(page.locator('main')).toContainText('Review & Edit Extracted Draft', { timeout: 15000 });
  });
});
