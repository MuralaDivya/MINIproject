import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, ChildProcess } from 'child_process';

export const SYNTHETIC_USER = {
  name: 'Riya Deshmukh',
  email: `riya.test.${Date.now()}@careeriq-synth.local`,
  password: 'SynthUser!Pass2026'
};

export const SYNTHETIC_ADMIN = {
  name: 'Audit Admin',
  email: `admin.test.${Date.now()}@careeriq-synth.local`,
  password: 'SynthAdmin!Pass2026',
  passcode: 'SynthAdminCode!2026'
};

export const SYNTHETIC_RESUME_LINES = [
  'Riya Deshmukh',
  'Email: riya.deshmukh@example-synth.org | Phone: +91-9876543210',
  'Headline: Computer Science Graduate & Junior Data Engineer',
  'Technical Skills: Python, SQL, Pandas, Scikit-Learn, PostgreSQL, Docker, React, Git',
  'Soft Skills: Problem Solving, Technical Communication, Teamwork',
  'Education: B.Tech in Computer Science, Pune Institute of Engineering, 2025',
  'Experience: Data Engineering Intern at MetroAnalytics (2024-2025) - Built automated ETL pipelines with Python, SQL, and PostgreSQL.',
  'Projects: Customer Churn Pipeline - Trained Scikit-Learn classifier and deployed service with Docker.',
  'Certifications: Google Data Analytics Certificate, Coursera, 2024'
];

export const SYNTHETIC_RESUME_TEXT = SYNTHETIC_RESUME_LINES.join('\n');

/**
 * Generates a real, spec-compliant text-selectable PDF-1.4 binary buffer
 * compatible with pdf-parse without extra external dependencies.
 */
export function buildSyntheticPdfBuffer(lines: string[] = SYNTHETIC_RESUME_LINES): Buffer {
  const escaped = lines
    .map((line, i) => {
      const safe = line.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
      return `${i === 0 ? '' : '0 -14 Td '}(${safe}) Tj`;
    })
    .join('\n');
  const stream = `BT\n/F1 11 Tf\n50 750 Td\n${escaped}\nET`;
  const objs = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
    `4 0 obj << /Length ${Buffer.byteLength(stream, 'utf8')} >>\nstream\n${stream}\nendstream\nendobj\n`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer << /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

export interface IsolatedServerHandle {
  baseUrl: string;
  tempDir: string;
  stop: () => Promise<void>;
}

/**
 * Spawns an isolated CareerIQ Express+Vite server against a temporary copy of data/
 * so production SQLite state and ML model files are never modified.
 */
export async function startIsolatedTestServer(options: {
  port: number;
  adminPasscode?: string;
  geminiApiKey?: string;
  mlServiceUrl?: string;
  jwtSecret?: string;
}): Promise<IsolatedServerHandle> {
  const repoRoot = process.cwd();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `careeriq-test-${options.port}-`));
  const tempDataDir = path.join(tempDir, 'data');
  const tempModelsDir = path.join(tempDataDir, 'models');
  fs.mkdirSync(tempModelsDir, { recursive: true });

  // Copy SQLite & trained model JSON (never mutating repo /data)
  fs.copyFileSync(path.join(repoRoot, 'data', 'careeriq.sqlite'), path.join(tempDataDir, 'careeriq.sqlite'));
  const modelSrc = path.join(repoRoot, 'data', 'models', 'tfidf_logreg_v1.json');
  if (fs.existsSync(modelSrc)) {
    fs.copyFileSync(modelSrc, path.join(tempModelsDir, 'tfidf_logreg_v1.json'));
  }
  // Symlink read-only datasets + node_modules + src + config files so server.ts resolves everything in cwd
  const datasetsSrc = path.join(repoRoot, 'data', 'datasets');
  if (fs.existsSync(datasetsSrc)) {
    fs.symlinkSync(datasetsSrc, path.join(tempDataDir, 'datasets'));
  }
  for (const entry of ['node_modules', 'src', 'server.ts', 'vite.config.ts', 'tsconfig.json', 'index.html', 'package.json']) {
    const srcPath = path.join(repoRoot, entry);
    if (fs.existsSync(srcPath)) {
      fs.symlinkSync(srcPath, path.join(tempDir, entry));
    }
  }

  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    PORT: String(options.port),
    NODE_ENV: 'development',
    DISABLE_HMR: 'true',
    JWT_SECRET: options.jwtSecret || 'isolated-test-jwt-secret-key-2026',
    ADMIN_PASSCODE: options.adminPasscode ?? '',
    GEMINI_API_KEY: options.geminiApiKey ?? '',
    ML_SERVICE_URL: options.mlServiceUrl ?? ''
  };

  const tsxBin = path.join(repoRoot, 'node_modules', '.bin', 'tsx');
  const proc: ChildProcess = spawn(tsxBin, ['server.ts'], {
    cwd: tempDir,
    env,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let stderrBuf = '';
  proc.stderr?.on('data', (d) => {
    stderrBuf += d.toString();
  });

  const baseUrl = `http://127.0.0.1:${options.port}`;
  const deadline = Date.now() + 45000;
  let healthy = false;
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Isolated test server exited early (${proc.exitCode}): ${stderrBuf}`);
    }
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) {
        healthy = true;
        break;
      }
    } catch {
      // retry until ready
    }
    await new Promise((res) => setTimeout(res, 350));
  }

  if (!healthy) {
    proc.kill('SIGTERM');
    throw new Error(`Timed out waiting for isolated server on ${baseUrl}. stderr: ${stderrBuf}`);
  }

  return {
    baseUrl,
    tempDir,
    stop: async () => {
      if (proc.exitCode === null) {
        proc.kill('SIGTERM');
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            try {
              proc.kill('SIGKILL');
            } catch {}
            resolve();
          }, 3000);
          proc.once('exit', () => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  };
}
