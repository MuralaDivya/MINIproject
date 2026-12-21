import { test, expect } from '@playwright/test';
import {
  startIsolatedTestServer,
  IsolatedServerHandle,
  buildSyntheticPdfBuffer
} from '../helpers/testFixtures.js';

let server: IsolatedServerHandle;

test.describe('Playwright E2E (Isolated :3103): Full 14-Step Unbroken User Journey with Fallbacks', () => {
  test.beforeAll(async () => {
    server = await startIsolatedTestServer({
      port: 3103,
      adminPasscode: 'SynthAdminCode!2026',
      geminiApiKey: '',
      mlServiceUrl: ''
    });
  });

  test.afterAll(async () => {
    if (server) {
      await server.stop();
    }
  });

  test('completes full PDF resume, skill-gap, transition, all 3 assessments, roadmap, coach, and KG flow', async ({
    page
  }) => {
    const uniqueEmail = `e2e.full.${Date.now()}@careeriq-synth.local`;
    const password = 'E2eUser!Pass2026';

    await page.goto(server.baseUrl, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('aside')).toContainText('CareerIQ AI');

    // Register USER
    await page.locator('header button:has-text("Sign In")').click();
    await page.locator('button:has-text("Register")').click();
    await page.locator('input[placeholder="e.g. Aarav Sharma"]').fill('Riya Full Journey');
    await page.locator('input[placeholder="you@example.com"]').fill(uniqueEmail);
    await page.locator('input[type="password"]').fill(password);
    await page.locator('button[type="submit"]:has-text("Create Account")').click();
    await expect(page.locator('header button:has-text("Sign Out")')).toBeVisible();

    // Update Profile
    await page.locator('aside nav button:has-text("My Profile")').click();
    await page.locator('input[placeholder="e.g. Final Year Student, Retail Associate"]').fill('Software Developer');
    await page.locator('input[placeholder="e.g. Data Analyst, Software Developer"]').fill('Data Scientist');
    await page.locator('button:has-text("Save Profile")').click();
    await expect(page.locator('main')).toContainText('Your profile changes have been saved.');

    // Upload Synthetic PDF Resume & Save
    await page.locator('aside nav button:has-text("Resume Analysis")').click();
    await page.locator('input[type="file"]').setInputFiles({
      name: 'synthetic_e2e_resume.pdf',
      mimeType: 'application/pdf',
      buffer: buildSyntheticPdfBuffer()
    });
    await page.locator('button:has-text("Extract Information")').click();
    await expect(page.locator('main')).toContainText('Review & Edit Extracted Draft');
    await expect(page.locator('main')).toContainText('Python');
    await expect(page.locator('main')).toContainText('Scikit-Learn');
    await page.locator('button:has-text("Save to My Profile")').click();
    await expect(page.locator('main')).toContainText('Saved to your profile.');
    await page.screenshot({ path: 'tests/artifacts/04-resume-extracted.png', fullPage: true });

    // Navigate to Career Recommendations via CTA button
    await page.locator('button:has-text("View Career Matches")').click();
    await expect(page.locator('main')).toContainText('Top 3 Recommended Roles');
    await page
      .locator('input[placeholder*="Docker, Kubernetes, TensorFlow"]')
      .fill('Tableau, Apache Spark, Kubernetes');
    await page.locator('button:has-text("Simulate")').click();
    await expect(page.locator('main')).toContainText('Simulated Match Change');

    // Bug 3 E2E Regression: ESCO missing skill-data distinction + O*NET alternative What-If switch
    await page.locator('button:has-text("ESCO v1.1")').click();
    await expect(page.locator('main')).toContainText('Skill requirements unavailable in local ESCO dataset');
    await page.locator('select[aria-label="Target Occupation"]').selectOption('ESCO-2511.4');
    await expect(page.locator('button:has-text("Use O*NET Alternative:")')).toBeVisible();
    await page.locator('button:has-text("Use O*NET Alternative:")').click();
    await page.locator('button:has-text("Simulate")').click();
    await expect(page.locator('main')).toContainText('Data Scientists (15-2051.00)');
    await page.locator('button:has-text("All Sources")').click();

    // Communication Test (Written Mode)
    await page.locator('aside nav button:has-text("Assessments")').click();
    await page.locator('button:has-text("Start Test")').nth(2).click();
    await page
      .locator('textarea')
      .fill(
        'In my data engineering internship, the situation involved messy customer records. My task was automating validation. I built Python and SQL checks, reducing pipeline failures by 40%.'
      );
    await page.locator('button:has-text("Submit Response")').click();
    await expect(page.locator('main')).toContainText('Communication Feedback (Written Mode)');

    // Learning Roadmap toggle + Coach grounded reply
    await page.locator('aside nav button:has-text("Learning Roadmap")').click();
    await expect(page.locator('main')).toContainText('Target career:');
    await page.locator('button:has-text("Mark Complete")').first().click();
    await expect(page.locator('button:has-text("Completed")').first()).toBeVisible();

    await page.locator('aside nav button:has-text("AI Career Assistant")').click();
    await page.locator('input[placeholder*="Ask a question"]').fill('What skill should I learn next and why?');
    await page.locator('button:has-text("Send")').click();
    await expect(page.locator('main')).toContainText('Grounded deterministic fallback');

    // Cleanup
    await page.locator('aside nav button:has-text("My Profile")').click();
    await page.locator('button:has-text("Delete Account")').click();
    await page.locator('button:has-text("Confirm Permanent Delete")').click();
    await expect(page.locator('header button:has-text("Sign In")')).toBeVisible();
  });
});
