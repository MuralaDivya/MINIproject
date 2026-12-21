import initSqlJs, { Database } from 'sql.js';
import fs from 'fs';
import path from 'path';
import {
  UserProfile,
  OrchestratorLogEntry,
  AuthUser,
  UserRole,
  ChatMessageRecord,
  BlackboardExecutionTrace,
  DatasetIngestionReport
} from '../types/index.js';

let dbInstance: Database | null = null;
let dbInitPromise: Promise<Database> | null = null;
let flushTimer: NodeJS.Timeout | null = null;
let isFlushing = false;
let pendingFlush = false;

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'careeriq.sqlite');
const DB_TMP_FILE = path.join(DATA_DIR, 'careeriq.sqlite.tmp');

export const DEFAULT_USER_PROFILE: UserProfile = {
  id: 'usr_default_01',
  name: 'Alex Morgan',
  email: 'alex.morgan@university.edu',
  headline: 'Aspiring Data & AI Specialist | Computer Science Senior',
  persona: 'fresh_graduate',
  currentCareer: 'Student / Junior Developer',
  targetCareer: 'Data Analyst / Junior ML Engineer',
  technicalSkills: [
    'Python',
    'SQL',
    'Pandas',
    'Data Analysis',
    'Git',
    'JavaScript',
    'HTML/CSS',
    'NumPy',
    'Scikit-Learn'
  ],
  softSkills: [
    'Analytical Thinking',
    'Problem Solving',
    'Team Collaboration',
    'Technical Communication'
  ],
  education: [
    {
      id: 'edu_1',
      degree: 'Bachelor of Science',
      field: 'Computer Science & Information Systems',
      institution: 'State Technical University',
      graduationYear: '2026',
      gpa: '3.78 / 4.0'
    }
  ],
  experience: [
    {
      id: 'exp_1',
      role: 'Undergraduate Research Assistant (Data Lab)',
      company: 'University Informatics Institute',
      duration: 'Jun 2025 – Present (10 mos)',
      description: 'Cleaned and processed 50,000+ tabular records using Python and Pandas. Constructed exploratory dashboards and performed regression analyses.'
    },
    {
      id: 'exp_2',
      role: 'Software Development Intern',
      company: 'Apex Cloud Solutions',
      duration: 'May 2024 – Aug 2024 (3 mos)',
      description: 'Built RESTful endpoints in Node.js and maintained PostgreSQL relational schemas for internal analytics service.'
    }
  ],
  projects: [
    {
      id: 'proj_1',
      title: 'Retail Sales Demand Forecasting & EDA',
      description: 'Engineered an end-to-end data pipeline using Python, Pandas, and Matplotlib to forecast weekly retail SKU sales across 15 store locations.',
      technologies: ['Python', 'Pandas', 'SQL', 'Scikit-Learn'],
      url: ''
    },
    {
      id: 'proj_2',
      title: 'Portfolio Tracker & Analyzer',
      description: 'Interactive dashboard tracking asset allocation and risk metrics with automated variance calculation and CSV ingestion.',
      technologies: ['TypeScript', 'React', 'Tailwind CSS'],
      url: ''
    }
  ],
  certifications: [
    {
      id: 'cert_1',
      name: 'Google Data Analytics Professional Certificate',
      issuer: 'Coursera / Google Career Certificates',
      year: '2025'
    }
  ],
  domains: ['Data Analytics', 'Machine Learning', 'Cloud Computing'],
  interests: ['Exploratory Data Analysis', 'Statistical Inference', 'Predictive Modeling'],
  isDemoProfile: true,
  piiConsentAi: false,
  updatedAt: new Date().toISOString()
};

export function createBlankProfile(userId: string = 'usr_default_01', name: string = '', email: string = ''): UserProfile {
  return {
    id: userId,
    name,
    email,
    headline: '',
    persona: 'fresh_graduate',
    currentCareer: '',
    targetCareer: '',
    technicalSkills: [],
    softSkills: [],
    education: [],
    experience: [],
    projects: [],
    certifications: [],
    domains: [],
    interests: [],
    isDemoProfile: false,
    piiConsentAi: false,
    updatedAt: new Date().toISOString()
  };
}

export const BLANK_USER_PROFILE: UserProfile = createBlankProfile('usr_default_01');

function ensureDataDirectory() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function createDatabaseBackup(tag: string = 'manual'): string | null {
  try {
    if (!fs.existsSync(DB_FILE)) return null;
    const backupDir = path.join(DATA_DIR, 'backups');
    if (!fs.existsSync(backupDir)) {
      fs.mkdirSync(backupDir, { recursive: true });
    }
    const safeTag = tag.replace(/[^a-zA-Z0-9_-]/g, '_');
    const dest = path.join(backupDir, `careeriq_${safeTag}_${Date.now()}.sqlite`);
    fs.copyFileSync(DB_FILE, dest);
    return dest;
  } catch (err) {
    console.error('Failed creating database backup:', err);
    return null;
  }
}

export async function getDatabase(): Promise<Database> {
  if (dbInstance) {
    return dbInstance;
  }
  if (dbInitPromise) {
    return dbInitPromise;
  }

  dbInitPromise = (async () => {
    ensureDataDirectory();
    const SQL = await initSqlJs();

    if (fs.existsSync(DB_FILE)) {
      try {
        const fileBuffer = fs.readFileSync(DB_FILE);
        dbInstance = new SQL.Database(fileBuffer);
      } catch (err) {
        console.warn('Failed reading existing sqlite db, attempting backup or creating new one:', err);
        dbInstance = new SQL.Database();
      }
    } else {
      dbInstance = new SQL.Database();
    }

    initTables(dbInstance);
    saveDatabaseToDisk(dbInstance);
    return dbInstance;
  })();

  try {
    return await dbInitPromise;
  } finally {
    dbInitPromise = null;
  }
}

function safeAlter(db: Database, sql: string) {
  try {
    db.run(sql);
  } catch {
    // Column already exists
  }
}

function initTables(db: Database) {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('ADMIN', 'USER')),
      pii_consent_ai INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS profiles (
      id TEXT PRIMARY KEY,
      data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS occupations (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      dataset_source TEXT NOT NULL,
      description TEXT NOT NULL,
      skills_json TEXT NOT NULL,
      source_uri TEXT,
      salary_median REAL,
      job_growth TEXT,
      created_at TEXT NOT NULL
    );
  `);
  safeAlter(db, `ALTER TABLE occupations ADD COLUMN source_uri TEXT;`);

  db.run(`
    CREATE TABLE IF NOT EXISTS skills_taxonomy (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      source TEXT NOT NULL,
      onet_element_id TEXT,
      dataset_source TEXT,
      source_id TEXT,
      alt_labels_json TEXT
    );
  `);
  safeAlter(db, `ALTER TABLE skills_taxonomy ADD COLUMN dataset_source TEXT;`);
  safeAlter(db, `ALTER TABLE skills_taxonomy ADD COLUMN source_id TEXT;`);
  safeAlter(db, `ALTER TABLE skills_taxonomy ADD COLUMN alt_labels_json TEXT;`);

  db.run(`
    CREATE TABLE IF NOT EXISTS occupation_skills (
      id TEXT PRIMARY KEY,
      occupation_id TEXT NOT NULL,
      skill_name TEXT NOT NULL,
      canonical_skill TEXT,
      importance_score REAL,
      level_score REAL,
      skill_type TEXT NOT NULL,
      dataset_source TEXT
    );
  `);
  safeAlter(db, `ALTER TABLE occupation_skills ADD COLUMN canonical_skill TEXT;`);
  safeAlter(db, `ALTER TABLE occupation_skills ADD COLUMN level_score REAL;`);
  safeAlter(db, `ALTER TABLE occupation_skills ADD COLUMN dataset_source TEXT;`);

  db.run(`
    CREATE TABLE IF NOT EXISTS assessments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      assessment_type TEXT NOT NULL,
      score REAL NOT NULL,
      details_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS orchestrator_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      event_type TEXT NOT NULL,
      payload_json TEXT
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS learning_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      skill_name TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS kg_nodes (
      id TEXT PRIMARY KEY,
      node_type TEXT NOT NULL,
      code TEXT NOT NULL,
      label TEXT NOT NULL,
      dataset_source TEXT NOT NULL,
      metadata_json TEXT
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS kg_edges (
      id TEXT PRIMARY KEY,
      source_id TEXT NOT NULL,
      target_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      weight REAL NOT NULL DEFAULT 1.0,
      provenance TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 1.0
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS crosswalks (
      id TEXT PRIMARY KEY,
      source_taxonomy TEXT NOT NULL,
      source_code TEXT NOT NULL,
      target_taxonomy TEXT NOT NULL,
      target_code TEXT NOT NULL,
      mapping_method TEXT NOT NULL,
      confidence REAL NOT NULL,
      provenance TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS chat_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      citations_json TEXT,
      fallback_used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS orchestrator_traces (
      trace_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      workflow TEXT NOT NULL,
      status TEXT NOT NULL,
      steps_json TEXT NOT NULL,
      critic_report_json TEXT NOT NULL,
      total_duration_ms REAL NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS ingestion_reports (
      id TEXT PRIMARY KEY,
      dataset_name TEXT NOT NULL,
      input_records INTEGER NOT NULL,
      processed_records INTEGER NOT NULL,
      rejected_records INTEGER NOT NULL,
      duplicate_records INTEGER NOT NULL,
      missing_fields_count INTEGER NOT NULL,
      relationships_count INTEGER NOT NULL,
      validation_errors_json TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS ml_models (
      id TEXT PRIMARY KEY,
      model_name TEXT NOT NULL,
      version TEXT NOT NULL,
      algorithm TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      artifact_path TEXT NOT NULL,
      trained_at TEXT NOT NULL,
      dataset_summary TEXT NOT NULL
    );
  `);

  // Helpful indexes for fast lookup
  try {
    db.run(`CREATE INDEX IF NOT EXISTS idx_occupations_title ON occupations(title);`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_occupations_code ON occupations(code);`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_occ_skills_occ ON occupation_skills(occupation_id);`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_occ_skills_canon ON occupation_skills(canonical_skill);`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_kg_edges_src ON kg_edges(source_id);`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_kg_edges_tgt ON kg_edges(target_id);`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_kg_edges_rel ON kg_edges(relation_type);`);
    db.run(`CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_history(user_id, created_at);`);
  } catch {
    // Ignore
  }

  // Seed default sample demo profile ONLY if no profile exists at all
  const stmt = db.prepare('SELECT id FROM profiles WHERE id = :id');
  stmt.bind({ ':id': DEFAULT_USER_PROFILE.id });
  const hasProfile = stmt.step();
  stmt.free();

  if (!hasProfile) {
    const insertStmt = db.prepare(`
      INSERT INTO profiles (id, data, updated_at)
      VALUES (:id, :data, :updated_at)
    `);
    insertStmt.run({
      ':id': DEFAULT_USER_PROFILE.id,
      ':data': JSON.stringify(DEFAULT_USER_PROFILE),
      ':updated_at': DEFAULT_USER_PROFILE.updatedAt
    });
    insertStmt.free();
  }
}

/**
 * Atomic disk persistence: writes to temp file then atomically renames over target SQLite file.
 */
export function saveDatabaseToDisk(db: Database) {
  if (isFlushing) {
    pendingFlush = true;
    return;
  }
  isFlushing = true;
  try {
    ensureDataDirectory();
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_TMP_FILE, buffer);
    fs.renameSync(DB_TMP_FILE, DB_FILE);
  } catch (err) {
    console.error('Failed to persist SQLite database to disk:', err);
  } finally {
    isFlushing = false;
    if (pendingFlush) {
      pendingFlush = false;
      scheduleDatabaseFlush(db);
    }
  }
}

/**
 * Coalesces rapid non-critical flushes (such as orchestrator logs) to prevent write storms.
 */
export function scheduleDatabaseFlush(db: Database, delayMs: number = 600) {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    saveDatabaseToDisk(db);
  }, delayMs);
}

export async function getUserProfile(id: string = DEFAULT_USER_PROFILE.id): Promise<UserProfile> {
  const db = await getDatabase();
  const stmt = db.prepare('SELECT data FROM profiles WHERE id = :id');
  stmt.bind({ ':id': id });
  if (stmt.step()) {
    const row = stmt.getAsObject();
    stmt.free();
    const parsed = JSON.parse(row.data as string) as UserProfile;
    if (parsed.isDemoProfile === undefined && parsed.email === 'alex.morgan@university.edu' && parsed.name === 'Alex Morgan') {
      parsed.isDemoProfile = true;
    }
    return parsed;
  }
  stmt.free();

  if (id === DEFAULT_USER_PROFILE.id) {
    return DEFAULT_USER_PROFILE;
  }

  // Provision blank profile if authenticated user has none yet
  const userRow = await getAuthUserById(id);
  const blank = createBlankProfile(id, userRow?.name || '', userRow?.email || '');
  blank.piiConsentAi = userRow?.piiConsentAi || false;
  await saveUserProfile(blank);
  return blank;
}

export async function saveUserProfile(profile: UserProfile): Promise<UserProfile> {
  const db = await getDatabase();
  profile.updatedAt = new Date().toISOString();

  const stmt = db.prepare(`
    INSERT OR REPLACE INTO profiles (id, data, updated_at)
    VALUES (:id, :data, :updated_at)
  `);

  stmt.run({
    ':id': profile.id || DEFAULT_USER_PROFILE.id,
    ':data': JSON.stringify(profile),
    ':updated_at': profile.updatedAt
  });
  stmt.free();

  await logOrchestratorEvent('ProfileAgent', 'PROFILE_UPDATED', {
    userId: profile.id,
    persona: profile.persona,
    isDemoProfile: Boolean(profile.isDemoProfile)
  });

  saveDatabaseToDisk(db);
  return profile;
}

export async function logOrchestratorEvent(agentName: string, eventType: string, payload: any) {
  try {
    const db = await getDatabase();
    const stmt = db.prepare(`
      INSERT INTO orchestrator_logs (id, timestamp, agent_name, event_type, payload_json)
      VALUES (:id, :timestamp, :agent_name, :event_type, :payload_json)
    `);
    stmt.run({
      ':id': `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      ':timestamp': new Date().toISOString(),
      ':agent_name': agentName,
      ':event_type': eventType,
      ':payload_json': JSON.stringify(payload ?? {})
    });
    stmt.free();
    scheduleDatabaseFlush(db);
  } catch (e) {
    console.error('Error logging orchestrator event:', e);
  }
}

export async function getOrchestratorLogs(limit: number = 30): Promise<OrchestratorLogEntry[]> {
  const db = await getDatabase();
  const stmt = db.prepare(`
    SELECT id, timestamp, agent_name, event_type, payload_json
    FROM orchestrator_logs
    ORDER BY timestamp DESC
    LIMIT :limit
  `);
  stmt.bind({ ':limit': limit });
  const logs: OrchestratorLogEntry[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    let payload: any = {};
    try {
      payload = JSON.parse((row.payload_json as string) || '{}');
    } catch {
      payload = {};
    }
    logs.push({
      id: String(row.id),
      timestamp: String(row.timestamp),
      agentName: String(row.agent_name),
      eventType: String(row.event_type),
      payload
    });
  }
  stmt.free();
  return logs;
}

export async function saveAssessmentRecord(
  userId: string,
  assessmentType: 'aptitude' | 'communication' | 'technical',
  score: number,
  details: any
): Promise<string> {
  const db = await getDatabase();
  const id = `asmt_${assessmentType}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
  const now = new Date().toISOString();

  const stmt = db.prepare(`
    INSERT INTO assessments (id, user_id, assessment_type, score, details_json, created_at)
    VALUES (:id, :user_id, :assessment_type, :score, :details_json, :created_at)
  `);

  stmt.run({
    ':id': id,
    ':user_id': userId,
    ':assessment_type': assessmentType,
    ':score': score,
    ':details_json': JSON.stringify(details),
    ':created_at': now
  });
  stmt.free();

  await logOrchestratorEvent('AssessmentAgent', 'ASSESSMENT_COMPLETED', {
    userId,
    assessmentType,
    score
  });

  saveDatabaseToDisk(db);
  return id;
}

export async function getLatestAssessmentScores(userId: string = DEFAULT_USER_PROFILE.id): Promise<{
  aptitude?: { score: number; date: string; details: any };
  communication?: { score: number; date: string; details: any };
  technical?: { score: number; date: string; details: any };
}> {
  const db = await getDatabase();
  const types = ['aptitude', 'communication', 'technical'] as const;
  const result: any = {};

  for (const type of types) {
    const stmt = db.prepare(`
      SELECT score, details_json, created_at
      FROM assessments
      WHERE user_id = :userId AND assessment_type = :type
      ORDER BY created_at DESC
      LIMIT 1
    `);
    stmt.bind({ ':userId': userId, ':type': type });
    if (stmt.step()) {
      const row = stmt.getAsObject();
      result[type] = {
        score: Number(row.score),
        date: row.created_at,
        details: JSON.parse((row.details_json as string) || '{}')
      };
    }
    stmt.free();
  }

  return result;
}

export async function getAssessmentHistory(userId: string = DEFAULT_USER_PROFILE.id): Promise<any[]> {
  const db = await getDatabase();
  const stmt = db.prepare(`
    SELECT id, assessment_type, score, details_json, created_at
    FROM assessments
    WHERE user_id = :userId
    ORDER BY created_at DESC
    LIMIT 25
  `);
  stmt.bind({ ':userId': userId });
  const list: any[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    list.push({
      id: row.id,
      assessmentType: row.assessment_type,
      score: Number(row.score),
      details: JSON.parse((row.details_json as string) || '{}'),
      createdAt: row.created_at
    });
  }
  stmt.free();
  return list;
}

export async function getLearningProgressMap(
  userId: string = DEFAULT_USER_PROFILE.id
): Promise<Map<string, { completed: boolean; completedAt?: string }>> {
  const db = await getDatabase();
  const stmt = db.prepare(`
    SELECT skill_name, completed, completed_at
    FROM learning_progress
    WHERE user_id = :userId
  `);
  stmt.bind({ ':userId': userId });
  const map = new Map<string, { completed: boolean; completedAt?: string }>();
  while (stmt.step()) {
    const row = stmt.getAsObject();
    map.set(String(row.skill_name).toLowerCase(), {
      completed: Number(row.completed) === 1,
      completedAt: row.completed_at ? String(row.completed_at) : undefined
    });
  }
  stmt.free();
  return map;
}

export async function setLearningProgressItem(
  userId: string,
  skillName: string,
  completed: boolean
): Promise<void> {
  const db = await getDatabase();
  const normalizedKey = `${userId}_${skillName.toLowerCase().trim()}`;
  const now = completed ? new Date().toISOString() : null;

  const stmt = db.prepare(`
    INSERT OR REPLACE INTO learning_progress (id, user_id, skill_name, completed, completed_at)
    VALUES (:id, :user_id, :skill_name, :completed, :completed_at)
  `);
  stmt.run({
    ':id': normalizedKey,
    ':user_id': userId,
    ':skill_name': skillName.trim(),
    ':completed': completed ? 1 : 0,
    ':completed_at': now
  });
  stmt.free();

  await logOrchestratorEvent('LearningRoadmapAgent', 'LEARNING_PROGRESS_UPDATED', {
    userId,
    skillName,
    completed
  });

  saveDatabaseToDisk(db);
}

// --- Chat History Persistence ---
export async function saveChatMessage(
  userId: string,
  role: 'user' | 'assistant',
  content: string,
  citations: string[] = [],
  fallbackUsed: boolean = false
): Promise<ChatMessageRecord> {
  const db = await getDatabase();
  const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const createdAt = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO chat_history (id, user_id, role, content, citations_json, fallback_used, created_at)
    VALUES (:id, :user_id, :role, :content, :citations_json, :fallback_used, :created_at)
  `);
  stmt.run({
    ':id': id,
    ':user_id': userId,
    ':role': role,
    ':content': content,
    ':citations_json': JSON.stringify(citations),
    ':fallback_used': fallbackUsed ? 1 : 0,
    ':created_at': createdAt
  });
  stmt.free();
  scheduleDatabaseFlush(db);
  return { id, role, content, citations, fallbackUsed, createdAt };
}

export async function getChatHistory(userId: string, limit: number = 40): Promise<ChatMessageRecord[]> {
  const db = await getDatabase();
  const stmt = db.prepare(`
    SELECT id, role, content, citations_json, fallback_used, created_at
    FROM chat_history
    WHERE user_id = :userId
    ORDER BY created_at ASC
    LIMIT :limit
  `);
  stmt.bind({ ':userId': userId, ':limit': limit });
  const list: ChatMessageRecord[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    list.push({
      id: String(row.id),
      role: row.role as 'user' | 'assistant',
      content: String(row.content),
      citations: JSON.parse((row.citations_json as string) || '[]'),
      fallbackUsed: Number(row.fallback_used) === 1,
      createdAt: String(row.created_at)
    });
  }
  stmt.free();
  return list;
}

export async function clearChatHistory(userId: string): Promise<void> {
  const db = await getDatabase();
  const stmt = db.prepare(`DELETE FROM chat_history WHERE user_id = :userId`);
  stmt.run({ ':userId': userId });
  stmt.free();
  saveDatabaseToDisk(db);
}

// --- Multi-Agent Blackboard Execution Traces ---
export async function saveOrchestratorTrace(trace: BlackboardExecutionTrace): Promise<void> {
  const db = await getDatabase();
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO orchestrator_traces
    (trace_id, user_id, workflow, status, steps_json, critic_report_json, total_duration_ms, created_at)
    VALUES (:trace_id, :user_id, :workflow, :status, :steps_json, :critic_report_json, :total_duration_ms, :created_at)
  `);
  stmt.run({
    ':trace_id': trace.traceId,
    ':user_id': trace.userId,
    ':workflow': trace.workflow,
    ':status': trace.status,
    ':steps_json': JSON.stringify(trace.steps),
    ':critic_report_json': JSON.stringify(trace.criticReport),
    ':total_duration_ms': trace.totalDurationMs,
    ':created_at': trace.createdAt
  });
  stmt.free();
  scheduleDatabaseFlush(db);
}

export async function getOrchestratorTraces(limit: number = 15, userId?: string): Promise<BlackboardExecutionTrace[]> {
  const db = await getDatabase();
  const stmt = userId
    ? db.prepare(`SELECT * FROM orchestrator_traces WHERE user_id = :userId ORDER BY created_at DESC LIMIT :limit`)
    : db.prepare(`SELECT * FROM orchestrator_traces ORDER BY created_at DESC LIMIT :limit`);
  stmt.bind(userId ? { ':userId': userId, ':limit': limit } : { ':limit': limit });
  const list: BlackboardExecutionTrace[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    list.push({
      traceId: String(row.trace_id),
      userId: String(row.user_id),
      workflow: String(row.workflow),
      status: row.status as any,
      totalDurationMs: Number(row.total_duration_ms),
      steps: JSON.parse((row.steps_json as string) || '[]'),
      criticReport: JSON.parse((row.critic_report_json as string) || '{}'),
      createdAt: String(row.created_at)
    });
  }
  stmt.free();
  return list;
}

// --- Dataset Ingestion Reports ---
export async function saveIngestionReport(report: DatasetIngestionReport): Promise<void> {
  const db = await getDatabase();
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO ingestion_reports
    (id, dataset_name, input_records, processed_records, rejected_records, duplicate_records, missing_fields_count, relationships_count, validation_errors_json, created_at)
    VALUES (:id, :dataset_name, :input_records, :processed_records, :rejected_records, :duplicate_records, :missing_fields_count, :relationships_count, :validation_errors_json, :created_at)
  `);
  stmt.run({
    ':id': report.id,
    ':dataset_name': report.datasetName,
    ':input_records': report.inputRecords,
    ':processed_records': report.processedRecords,
    ':rejected_records': report.rejectedRecords,
    ':duplicate_records': report.duplicateRecords,
    ':missing_fields_count': report.missingFieldsCount,
    ':relationships_count': report.relationshipsCount,
    ':validation_errors_json': JSON.stringify(report.validationErrors.slice(0, 50)),
    ':created_at': report.createdAt
  });
  stmt.free();
  saveDatabaseToDisk(db);
}

export async function getIngestionReports(): Promise<DatasetIngestionReport[]> {
  const db = await getDatabase();
  const stmt = db.prepare(`SELECT * FROM ingestion_reports ORDER BY created_at DESC LIMIT 30`);
  const list: DatasetIngestionReport[] = [];
  while (stmt.step()) {
    const row = stmt.getAsObject();
    list.push({
      id: String(row.id),
      datasetName: String(row.dataset_name),
      inputRecords: Number(row.input_records),
      processedRecords: Number(row.processed_records),
      rejectedRecords: Number(row.rejected_records),
      duplicateRecords: Number(row.duplicate_records),
      missingFieldsCount: Number(row.missing_fields_count),
      relationshipsCount: Number(row.relationships_count),
      validationErrors: JSON.parse((row.validation_errors_json as string) || '[]'),
      createdAt: String(row.created_at)
    });
  }
  stmt.free();
  return list;
}

// --- User Accounts (ADMIN and USER roles only) ---
export async function countAdminUsers(): Promise<number> {
  const db = await getDatabase();
  const stmt = db.prepare(`SELECT COUNT(*) as cnt FROM users WHERE role = 'ADMIN'`);
  stmt.step();
  const cnt = Number(stmt.getAsObject().cnt || 0);
  stmt.free();
  return cnt;
}

export async function getAuthUserByEmail(email: string): Promise<(AuthUser & { passwordHash: string }) | null> {
  const db = await getDatabase();
  const stmt = db.prepare(`SELECT * FROM users WHERE lower(email) = lower(:email) LIMIT 1`);
  stmt.bind({ ':email': email.trim() });
  if (stmt.step()) {
    const r = stmt.getAsObject();
    stmt.free();
    return {
      id: String(r.id),
      email: String(r.email),
      name: String(r.name),
      passwordHash: String(r.password_hash),
      role: r.role as UserRole,
      piiConsentAi: Number(r.pii_consent_ai) === 1,
      createdAt: String(r.created_at)
    };
  }
  stmt.free();
  return null;
}

export async function getAuthUserById(id: string): Promise<AuthUser | null> {
  const db = await getDatabase();
  const stmt = db.prepare(`SELECT id, email, name, role, pii_consent_ai, created_at FROM users WHERE id = :id LIMIT 1`);
  stmt.bind({ ':id': id });
  if (stmt.step()) {
    const r = stmt.getAsObject();
    stmt.free();
    return {
      id: String(r.id),
      email: String(r.email),
      name: String(r.name),
      role: r.role as UserRole,
      piiConsentAi: Number(r.pii_consent_ai) === 1,
      createdAt: String(r.created_at)
    };
  }
  stmt.free();
  return null;
}

export async function createUserAccount(params: {
  id?: string;
  email: string;
  name: string;
  passwordHash: string;
  role: UserRole;
  piiConsentAi?: boolean;
}): Promise<AuthUser> {
  const db = await getDatabase();
  const id = params.id || `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const stmt = db.prepare(`
    INSERT INTO users (id, email, name, password_hash, role, pii_consent_ai, created_at, updated_at)
    VALUES (:id, :email, :name, :password_hash, :role, :pii_consent_ai, :created_at, :updated_at)
  `);
  stmt.run({
    ':id': id,
    ':email': params.email.trim().toLowerCase(),
    ':name': params.name.trim(),
    ':password_hash': params.passwordHash,
    ':role': params.role,
    ':pii_consent_ai': params.piiConsentAi ? 1 : 0,
    ':created_at': now,
    ':updated_at': now
  });
  stmt.free();

  // Initialize user's blank profile
  const blank = createBlankProfile(id, params.name.trim(), params.email.trim().toLowerCase());
  blank.piiConsentAi = Boolean(params.piiConsentAi);
  await saveUserProfile(blank);
  saveDatabaseToDisk(db);

  return {
    id,
    email: params.email.trim().toLowerCase(),
    name: params.name.trim(),
    role: params.role,
    piiConsentAi: Boolean(params.piiConsentAi),
    createdAt: now
  };
}

export async function listAllUsersAdmin(): Promise<AuthUser[]> {
  const db = await getDatabase();
  const stmt = db.prepare(`SELECT id, email, name, role, pii_consent_ai, created_at FROM users ORDER BY created_at DESC`);
  const list: AuthUser[] = [];
  while (stmt.step()) {
    const r = stmt.getAsObject();
    list.push({
      id: String(r.id),
      email: String(r.email),
      name: String(r.name),
      role: r.role as UserRole,
      piiConsentAi: Number(r.pii_consent_ai) === 1,
      createdAt: String(r.created_at)
    });
  }
  stmt.free();
  return list;
}

export async function updateUserConsent(userId: string, piiConsentAi: boolean): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  const stmt = db.prepare(`UPDATE users SET pii_consent_ai = :consent, updated_at = :now WHERE id = :id`);
  stmt.run({ ':consent': piiConsentAi ? 1 : 0, ':now': now, ':id': userId });
  stmt.free();

  const prof = await getUserProfile(userId);
  prof.piiConsentAi = piiConsentAi;
  await saveUserProfile(prof);
  saveDatabaseToDisk(db);
}

export async function deleteUserDataAccount(userId: string): Promise<void> {
  const db = await getDatabase();
  for (const table of ['profiles', 'assessments', 'learning_progress', 'chat_history', 'orchestrator_traces']) {
    const col = table === 'profiles' ? 'id' : 'user_id';
    const stmt = db.prepare(`DELETE FROM ${table} WHERE ${col} = :uid`);
    stmt.run({ ':uid': userId });
    stmt.free();
  }
  const uStmt = db.prepare(`DELETE FROM users WHERE id = :uid`);
  uStmt.run({ ':uid': userId });
  uStmt.free();
  saveDatabaseToDisk(db);
}
