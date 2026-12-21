import { PDFParse } from 'pdf-parse';
import mammoth from 'mammoth';
import {
  generateGeminiText,
  isGeminiConfigured,
  sanitizeGeminiErrorMessage,
  GeminiClientLike
} from './gemini.js';
import { getDatabase } from './db.js';
import { canonicalizeSkill, containsSkillPhrase } from './skillNormalizer.js';
import { EducationEntry, ExperienceEntry, ProjectEntry, CertificationEntry } from '../types/index.js';

export interface ExtractedResumeData {
  name: string;
  email: string;
  headline: string;
  technicalSkills: string[];
  softSkills: string[];
  education: EducationEntry[];
  experience: ExperienceEntry[];
  projects: ProjectEntry[];
  certifications: CertificationEntry[];
  domains: string[];
  interests: string[];
  rawTextLength: number;
  piiRedactedBeforeAi: boolean;
  extractionMethod: 'gemini' | 'taxonomy-rule-based';
  extractedAt: string;
}

/**
 * Validates actual file magic bytes (not just filename extension or client MIME header).
 */
export function validateFileSignature(buffer: Buffer, mimeType: string, filename: string): 'pdf' | 'docx' | 'txt' {
  const ext = filename.split('.').pop()?.toLowerCase() || '';

  if (buffer.length < 4) {
    throw new Error('The uploaded file is too small or empty to be a valid resume.');
  }

  const isPdfMagic =
    buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46; // %PDF
  const isZipMagic =
    buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07); // PK..

  if (ext === 'pdf' || mimeType === 'application/pdf') {
    if (!isPdfMagic) {
      throw new Error('File signature mismatch: this file does not have a valid PDF (%PDF) header.');
    }
    return 'pdf';
  }

  if (
    ext === 'docx' ||
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    if (!isZipMagic) {
      throw new Error('File signature mismatch: this file is not a valid Word (.docx) archive.');
    }
    return 'docx';
  }

  if (ext === 'txt' || mimeType.startsWith('text/')) {
    // Reject binary files masquerading as .txt (check for null bytes in first 1024 bytes)
    const sample = buffer.subarray(0, Math.min(1024, buffer.length));
    if (sample.includes(0x00)) {
      throw new Error('Invalid text file: binary bytes detected.');
    }
    return 'txt';
  }

  throw new Error('Unsupported file format. Please upload a PDF (.pdf), Word (.docx), or plain text (.txt) file.');
}

export async function extractTextFromBuffer(
  buffer: Buffer,
  mimeType: string,
  filename: string
): Promise<string> {
  const detectedFormat = validateFileSignature(buffer, mimeType, filename);

  if (detectedFormat === 'pdf') {
    const parser = new PDFParse({ data: buffer });
    try {
      const res = await parser.getText();
      const text = typeof res === 'string' ? res : res?.text || '';
      const trimmed = text.trim();
      if (trimmed.length < 30) {
        throw new Error(
          'This PDF appears to be a scanned image with no selectable text. Built-in OCR (Tesseract) is not available in this server environment; please export a text-based PDF, upload a .docx file, or paste your resume text.'
        );
      }
      return text;
    } catch (err: any) {
      throw new Error(err?.message || 'Unable to read text from this PDF file.');
    } finally {
      await parser.destroy().catch(() => {});
    }
  }

  if (detectedFormat === 'docx') {
    try {
      const result = await mammoth.extractRawText({ buffer });
      if (!result.value || !result.value.trim()) {
        throw new Error('This DOCX file appears to be empty.');
      }
      return result.value;
    } catch (err: any) {
      throw new Error(err?.message || 'Unable to read text from this DOCX file.');
    }
  }

  return buffer.toString('utf-8');
}

/**
 * Redacts personal contact details (emails, phone numbers, URL handles, PIN/postal codes)
 * before sending resume text to external Gemini APIs.
 */
export function redactPIIForAI(rawText: string): string {
  return rawText
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED_EMAIL]')
    .replace(/(\+?\d{1,3}[\s.-]?)?\(?\d{3,5}\)?[\s.-]?\d{3,5}[\s.-]?\d{3,5}/g, '[REDACTED_PHONE]')
    .replace(/https?:\/\/(www\.)?(linkedin\.com|github\.com|twitter\.com|x\.com)\/[^\s)]+/gi, '[REDACTED_PROFILE_URL]')
    .replace(/\b\d{6}\b/g, '[REDACTED_PINCODE]');
}

let cachedTaxonomyTerms: Array<{ name: string; category: string }> | null = null;

export function invalidateTaxonomyCache() {
  cachedTaxonomyTerms = null;
}

async function getCleanTaxonomyTerms(): Promise<Array<{ name: string; category: string }>> {
  if (cachedTaxonomyTerms) return cachedTaxonomyTerms;
  const db = await getDatabase();
  const stmt = db.prepare(`
    SELECT DISTINCT name, category
    FROM skills_taxonomy
    WHERE length(name) >= 2 AND length(name) <= 45
      AND (source = 'O*NET 29.1' OR source_id LIKE 'http://data.europa.eu/esco/skill/%')
    LIMIT 6500
  `);
  const list: Array<{ name: string; category: string }> = [];
  while (stmt.step()) {
    const r = stmt.getAsObject();
    list.push({ name: String(r.name), category: String(r.category) });
  }
  stmt.free();
  cachedTaxonomyTerms = list;
  return list;
}

const SOFT_SKILL_LEXICON = [
  'Communication', 'Leadership', 'Teamwork', 'Problem Solving', 'Project Management',
  'Analytical Thinking', 'Collaboration', 'Presentation', 'Time Management',
  'Critical Thinking', 'Adaptability', 'Decision Making', 'Active Listening'
];

const TECH_SEED_LEXICON = [
  'Python', 'Java', 'JavaScript', 'TypeScript', 'SQL', 'C++', 'C#', 'React', 'Node.js',
  'Express', 'HTML', 'CSS', 'Tailwind CSS', 'Git', 'Docker', 'AWS', 'Linux', 'Pandas',
  'NumPy', 'TensorFlow', 'PyTorch', 'PostgreSQL', 'MySQL', 'MongoDB', 'Microsoft Excel',
  'Tableau', 'Power BI', 'Kubernetes', 'Scikit-Learn', 'R', 'Apache Spark', 'Microsoft Azure',
  'Google Cloud Platform', 'FastAPI', 'Django', 'Flask', 'Machine Learning', 'Deep Learning',
  'Natural Language Processing', 'Data Analysis', 'Data Visualization', 'Statistics'
];

const TECH_ALIAS_SCAN = [
  'JS', 'TS', 'Python3', 'sklearn', 'Postgres', 'NodeJS', 'ReactJS',
  'HTML5', 'CSS3', 'TailwindCSS', 'CI/CD', 'PowerBI', 'GCP', 'K8s', 'Git/GitHub'
];

export async function extractSkillsAgainstTaxonomy(text: string): Promise<{
  technicalSkills: string[];
  softSkills: string[];
}> {
  const taxonomy = await getCleanTaxonomyTerms();
  const lowerText = text.toLowerCase();

  const seenCanonical = new Set<string>();
  const technicalSkills: string[] = [];

  // 1. Check high-signal tech seed + canonical aliases first
  for (const term of [...TECH_SEED_LEXICON, ...TECH_ALIAS_SCAN]) {
    if (containsSkillPhrase(text, term)) {
      const canon = canonicalizeSkill(term);
      if (!seenCanonical.has(canon)) {
        seenCanonical.add(canon);
        // Store normalized readable form when alias matched
        const display =
          canon === 'scikit-learn' ? 'Scikit-Learn' :
          canon === 'postgresql' ? 'PostgreSQL' :
          canon === 'javascript' ? 'JavaScript' :
          canon === 'typescript' ? 'TypeScript' :
          canon === 'python' ? 'Python' :
          canon === 'node.js' ? 'Node.js' :
          canon === 'tailwind css' ? 'Tailwind CSS' :
          canon === 'continuous integration' ? 'CI/CD' :
          canon === 'power bi' ? 'Power BI' :
          canon === 'google cloud platform' ? 'Google Cloud Platform' :
          canon === 'kubernetes' ? 'Kubernetes' :
          canon === 'git' ? 'Git' :
          term;
        technicalSkills.push(display);
      }
    }
  }

  // 2. Scan SQLite skills_taxonomy (O*NET + clean ESCO) with fast length/substring pre-filter + boundary guard
  for (const entry of taxonomy) {
    const tLower = entry.name.toLowerCase();
    if (tLower.length < 3) continue;
    // Skip generic multi-word verbs from ESCO unless exact phrase match
    if (entry.name.split(/\s+/).length > 4) continue;
    if (!lowerText.includes(tLower)) continue;
    if (containsSkillPhrase(text, entry.name)) {
      const canon = canonicalizeSkill(entry.name);
      if (!seenCanonical.has(canon)) {
        seenCanonical.add(canon);
        technicalSkills.push(entry.name);
        if (technicalSkills.length >= 35) break;
      }
    }
  }

  const softSkills = SOFT_SKILL_LEXICON.filter((s) => containsSkillPhrase(text, s));
  return { technicalSkills, softSkills };
}

export async function parseResumeWithIntelligence(
  rawText: string,
  options: { allowExternalAi?: boolean; timeoutMs?: number; geminiClient?: GeminiClientLike } = {}
): Promise<ExtractedResumeData> {
  const cleanedText = rawText.trim();
  if (cleanedText.length < 50) {
    throw new Error('Resume text is too short or empty to extract candidate details (minimum 50 characters).');
  }

  // Extract PII locally before redacting for AI
  const emailRegex = /([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi;
  const emailMatch = cleanedText.match(emailRegex);
  const foundEmail = emailMatch ? emailMatch[0] : '';

  const firstLineName =
    cleanedText
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l.length > 2 && l.length < 50 && !l.includes('@') && !/\d{5,}/.test(l)) || '';

  const taxonomySkills = await extractSkillsAgainstTaxonomy(cleanedText);

  let parsedJson: any = null;
  let extractionMethod: 'gemini' | 'taxonomy-rule-based' = 'taxonomy-rule-based';
  let piiRedactedBeforeAi = false;

  const allowExternalAi = options.allowExternalAi !== false;

  if (allowExternalAi && (options.geminiClient || isGeminiConfigured())) {
    const redactedText = redactPIIForAI(cleanedText);
    piiRedactedBeforeAi = true;

    const prompt = `You are a strict, accurate Resume Extraction Assistant.
Personal contact details have been redacted for privacy. Extract candidate qualifications from the resume text below into valid JSON.

CRITICAL RULES:
- ONLY extract details explicitly written in the resume text.
- DO NOT invent, guess, or add any skills, jobs, degrees, projects, or certifications not written in the text.
- If a section is not present in the resume, return an empty array [] or empty string "".
- Return ONLY valid JSON matching this structure:
{
  "headline": "Current role or summary title or empty string",
  "technicalSkills": ["skill1", "skill2"],
  "softSkills": ["skill1", "skill2"],
  "education": [
    {
      "id": "edu_1",
      "degree": "Degree name",
      "field": "Field of study",
      "institution": "School or university",
      "graduationYear": "Year",
      "gpa": "GPA or CGPA if stated, else empty string"
    }
  ],
  "experience": [
    {
      "id": "exp_1",
      "role": "Job title",
      "company": "Organization name",
      "duration": "Dates or duration",
      "description": "Summary of responsibilities"
    }
  ],
  "projects": [
    {
      "id": "proj_1",
      "title": "Project name",
      "description": "Short summary",
      "technologies": ["tech1"],
      "url": "URL if present else empty string"
    }
  ],
  "certifications": [
    {
      "id": "cert_1",
      "name": "Certification name",
      "issuer": "Issuing organization",
      "year": "Year if mentioned else empty string"
    }
  ],
  "domains": ["domain1"],
  "interests": ["interest1"]
}

REDACTED RESUME TEXT:
${redactedText.slice(0, 12000)}`;

    try {
      const responseText = await generateGeminiText({
        prompt,
        responseMimeType: 'application/json',
        timeoutMs: options.timeoutMs,
        client: options.geminiClient
      });

      if (responseText) {
        parsedJson = JSON.parse(responseText.trim());
        extractionMethod = 'gemini';
      }
    } catch (err: unknown) {
      console.warn(
        'Gemini resume extraction unavailable, using taxonomy rule-based extractor:',
        sanitizeGeminiErrorMessage(err)
      );
    }
  }

  if (!parsedJson) {
    parsedJson = deterministicSectionExtraction(cleanedText, taxonomySkills.technicalSkills, taxonomySkills.softSkills);
    extractionMethod = 'taxonomy-rule-based';
  }

  // Merge AI + taxonomy skills while normalizing canonical duplicates
  const mergedTech: string[] = [];
  const seenCanon = new Set<string>();
  for (const s of [...(Array.isArray(parsedJson.technicalSkills) ? parsedJson.technicalSkills : []), ...taxonomySkills.technicalSkills]) {
    if (typeof s !== 'string' || !s.trim()) continue;
    const c = canonicalizeSkill(s);
    if (!seenCanon.has(c)) {
      seenCanon.add(c);
      mergedTech.push(s.trim());
    }
  }

  const mergedSoft: string[] = Array.from(
    new Set([
      ...(Array.isArray(parsedJson.softSkills) ? parsedJson.softSkills.filter((x: any) => typeof x === 'string' && x.trim()) : []),
      ...taxonomySkills.softSkills
    ])
  );

  return {
    name: firstLineName,
    email: foundEmail,
    headline: typeof parsedJson.headline === 'string' ? parsedJson.headline.trim() : '',
    technicalSkills: mergedTech,
    softSkills: mergedSoft,
    education: Array.isArray(parsedJson.education) ? parsedJson.education : [],
    experience: Array.isArray(parsedJson.experience) ? parsedJson.experience : [],
    projects: Array.isArray(parsedJson.projects) ? parsedJson.projects : [],
    certifications: Array.isArray(parsedJson.certifications) ? parsedJson.certifications : [],
    domains: Array.isArray(parsedJson.domains) ? parsedJson.domains : [],
    interests: Array.isArray(parsedJson.interests) ? parsedJson.interests : [],
    rawTextLength: cleanedText.length,
    piiRedactedBeforeAi,
    extractionMethod,
    extractedAt: new Date().toISOString()
  };
}

function deterministicSectionExtraction(
  text: string,
  technicalSkills: string[],
  softSkills: string[]
): any {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const education: EducationEntry[] = [];
  const experience: ExperienceEntry[] = [];
  const projects: ProjectEntry[] = [];
  const certifications: CertificationEntry[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/\b(b\.?tech|b\.?e\.?|b\.?sc|m\.?tech|m\.?sc|mca|bca|bachelor|master)\b/i.test(line) && education.length < 3) {
      const yearMatch = line.match(/\b(20\d{2}|19\d{2})\b/);
      education.push({
        id: `edu_${education.length + 1}`,
        degree: line.slice(0, 80),
        field: '',
        institution: lines[i + 1]?.slice(0, 100) || '',
        graduationYear: yearMatch ? yearMatch[1] : '',
        gpa: ''
      });
    } else if (/\b(intern|engineer|developer|analyst|assistant|associate)\b/i.test(line) && line.length < 90 && experience.length < 4) {
      experience.push({
        id: `exp_${experience.length + 1}`,
        role: line,
        company: lines[i + 1]?.slice(0, 80) || '',
        duration: '',
        description: lines[i + 2]?.slice(0, 200) || ''
      });
    } else if (/^project[:\-\s]/i.test(line) && projects.length < 4) {
      projects.push({
        id: `proj_${projects.length + 1}`,
        title: line.replace(/^project[:\-\s]+/i, '').slice(0, 100),
        description: lines[i + 1]?.slice(0, 220) || '',
        technologies: technicalSkills.filter((t) => containsSkillPhrase(`${line} ${lines[i + 1] || ''}`, t)),
        url: ''
      });
    } else if (/\b(certified|certification|certificate)\b/i.test(line) && line.length < 110 && certifications.length < 4) {
      const yearMatch = line.match(/\b(20\d{2})\b/);
      certifications.push({
        id: `cert_${certifications.length + 1}`,
        name: line.slice(0, 100),
        issuer: '',
        year: yearMatch ? yearMatch[1] : ''
      });
    }
  }

  return {
    headline: lines[1]?.length && lines[1].length < 80 && !lines[1].includes('@') ? lines[1] : '',
    technicalSkills,
    softSkills,
    education,
    experience,
    projects,
    certifications,
    domains: [],
    interests: []
  };
}
