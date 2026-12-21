export type UserPersona = 'fresh_graduate' | 'mid_career_professional' | 'career_switcher';
export type UserRole = 'ADMIN' | 'USER';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  piiConsentAi: boolean;
  createdAt: string;
}

export interface EducationEntry {
  id: string;
  degree: string;
  field: string;
  institution: string;
  graduationYear: string;
  gpa?: string;
}

export interface ExperienceEntry {
  id: string;
  role: string;
  company: string;
  duration: string;
  description: string;
}

export interface ProjectEntry {
  id: string;
  title: string;
  description: string;
  technologies: string[];
  url?: string;
}

export interface CertificationEntry {
  id: string;
  name: string;
  issuer: string;
  year: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  headline: string;
  persona: UserPersona;
  currentCareer: string;
  targetCareer: string;
  technicalSkills: string[];
  softSkills: string[];
  education: EducationEntry[];
  experience: ExperienceEntry[];
  projects: ProjectEntry[];
  certifications: CertificationEntry[];
  domains: string[];
  interests: string[];
  isDemoProfile?: boolean;
  piiConsentAi?: boolean;
  updatedAt: string;
}

export type DatasetSource = 'O*NET 29.1' | 'ESCO v1.1' | 'NCO-2015';

export interface CareerRecommendation {
  id: string;
  occupationCode: string;
  title: string;
  datasetSource: DatasetSource;
  matchScore: number;
  lexicalScore: number;
  bm25Score: number;
  tfidfCosineScore: number;
  semanticSimilarity: number;
  semanticMethod: 'ml_service_embedding' | 'tfidf_char_ngram_cosine' | 'unavailable';
  skillCoverageScore: number;
  profileRelevanceScore: number;
  interestAlignmentScore: number;
  evidenceFactor: number;
  kgCentralityBoost?: number;
  matchedSkills: string[];
  verifiedMatchedSkills: string[];
  selfReportedMatchedSkills: string[];
  missingSkills: string[];
  requiredSkills: string[];
  skillDataAvailable?: boolean;
  onetAlternative?: {
    occupationCode: string;
    title: string;
    missingSkills?: string[];
    matchScore?: number;
  } | null;
  whyRecommended: string;
  nextRecommendedAction: string;
  scoreBreakdown: {
    skillCoverage: number;
    lexicalBm25: number;
    semanticVector: number;
    profileRelevance: number;
    interestAlignment: number;
    evidenceConfidence: number;
  };
  salaryMedianUsd?: number;
  jobGrowthRate?: string;
}

export interface SkillGapItem {
  skillName: string;
  canonicalName?: string;
  status: 'strong' | 'moderate' | 'missing';
  importance: 'critical' | 'high' | 'medium';
  onetElementId?: string;
  importanceScore?: number | null;
  levelScore?: number | null;
  prioritySource: 'onet_importance' | 'esco_relation' | 'dataset_order';
  reason: string;
  evidenceTier: 'verified' | 'corroborated' | 'claimed' | 'inferred' | 'missing';
  evidenceConfidence: number;
  evidenceSources: string[];
}

export interface LearningResourceLink {
  title: string;
  provider: string;
  url: string;
  verified?: boolean;
}

export interface LearningRoadmapItem {
  id: string;
  order: number;
  skillName: string;
  importance: 'critical' | 'high' | 'medium';
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  whyItMatters: string;
  prerequisites: string[];
  unmetPrerequisites?: string[];
  estimatedHours: number;
  resources: LearningResourceLink[];
  completed: boolean;
  completedAt?: string;
}

export interface LearningRoadmapResponse {
  targetOccupation: {
    code: string;
    title: string;
    datasetSource: string;
  };
  totalItems: number;
  completedCount: number;
  items: LearningRoadmapItem[];
}

export interface CareerTransitionAnalysis {
  currentRole: {
    code: string;
    title: string;
    datasetSource: string;
    skills: string[];
  };
  targetRole: {
    code: string;
    title: string;
    datasetSource: string;
    skills: string[];
  };
  transferableSkills: string[];
  inferredCurrentRoleSkills: string[];
  missingSkills: string[];
  overlapPercentage: number;
  transitionEffort: 'Low' | 'Moderate' | 'High';
  weightedJaccardScore: number;
  directTransitionCost: number;
  graphShortestPath: Array<{
    code: string;
    title: string;
    datasetSource: string;
    edgeType: string;
    edgeCost: number;
  }>;
  intermediateRoles: Array<{
    code: string;
    title: string;
    datasetSource: string;
    sharedWithCurrent: number;
    sharedWithTarget: number;
    bridgeScore: number;
    hopCostReduction: number;
  }>;
  recommendedSteps: Array<{
    stepNumber: number;
    title: string;
    description: string;
  }>;
}

export interface AptitudeResult {
  overallScore: number;
  totalQuestions: number;
  correctCount: number;
  accuracyPercentage: number;
  timeSpentSeconds: number;
  categoryBreakdown: Record<string, {
    total: number;
    correct: number;
    accuracy: number;
    status: 'strong' | 'moderate' | 'needs_work';
  }>;
  strengths: string[];
  weaknesses: string[];
  itemReview: Array<{
    id: string;
    category: string;
    difficulty: string;
    question: string;
    options: string[];
    selectedAnswerIndex: number | null;
    correctAnswerIndex: number;
    isCorrect: boolean;
    explanation: string;
  }>;
}

export interface CommunicationPrompt {
  id: string;
  title: string;
  category: 'behavioral' | 'technical_explanation' | 'conflict_resolution';
  prompt: string;
  targetDurationSeconds: number;
}

export interface CommunicationAnalysisResult {
  overallScore: number;
  inputMode: 'voice' | 'typed';
  wordCount: number;
  durationSeconds: number | null;
  wordsPerMinute: number | null;
  wpmAssessment: 'optimal' | 'slightly_slow' | 'too_slow' | 'slightly_fast' | 'too_fast' | 'not_applicable';
  fillerWordsCount: number;
  fillerWordDensity: number;
  detectedFillerWords: Array<{ word: string; count: number }>;
  lexicalDiversityTTR: number;
  structureStarScore: number;
  clarityAndGrammarScore: number;
  contentRelevanceScore: number;
  strengths: string[];
  weaknesses: string[];
  actionableCoachingTips: string[];
  evidenceSummary: string;
  evaluationMethod: 'gemini' | 'deterministic';
}

export interface TechnicalAssessmentResult {
  overallScore: number;
  domain: string;
  totalQuestions: number;
  correctCount: number;
  accuracyPercentage: number;
  timeSpentSeconds: number;
  skillMastery: Record<string, {
    total: number;
    correct: number;
    percentage: number;
    status: 'proficient' | 'review_recommended';
  }>;
  strengths: string[];
  weaknesses: string[];
  itemReview: Array<{
    id: string;
    skillTag: string;
    question: string;
    codeSnippet?: string;
    options: string[];
    selectedAnswerIndex: number | null;
    correctAnswerIndex: number;
    isCorrect: boolean;
    explanation: string;
  }>;
}

export interface EmployabilityBreakdown {
  overallScore: number;
  disclaimer: string;
  components: {
    technicalSkillReadiness: { score: number; weight: number };
    careerFit: { score: number; weight: number };
    aptitude: { score: number; weight: number };
    communication: { score: number; weight: number };
    projectReadiness: { score: number; weight: number };
    learningReadiness: { score: number; weight: number };
    roadmapProgress: { score: number; weight: number };
  };
  explanation: string;
  evidenceFactors: string[];
  improvementPriorities: string[];
}

export interface OrchestratorLogEntry {
  id: string;
  timestamp: string;
  agentName: string;
  eventType: string;
  payload: any;
}

export interface AgentTraceStep {
  stepIndex: number;
  agentName: string;
  status: 'completed' | 'failed' | 'retried' | 'skipped';
  durationMs: number;
  inputSummary: string;
  outputSummary: string;
  error?: string;
}

export interface CriticVerificationReport {
  passed: boolean;
  checkedClaims: number;
  unsupportedClaims: string[];
  conflictsDetected: string[];
  correctedItems: string[];
}

export interface BlackboardExecutionTrace {
  traceId: string;
  userId: string;
  workflow: string;
  status: 'completed' | 'completed_with_warnings' | 'failed';
  totalDurationMs: number;
  steps: AgentTraceStep[];
  criticReport: CriticVerificationReport;
  createdAt: string;
}

export interface SkillEvidenceRecord {
  skillName: string;
  canonicalName: string;
  confidence: number;
  tier: 'verified' | 'corroborated' | 'claimed';
  sources: string[];
}

export interface WhatIfSimulationResult {
  addedSkills: string[];
  targetOccupationCode: string;
  targetOccupationTitle: string;
  beforeMatchScore: number;
  afterMatchScore: number;
  delta: number;
  beforeSkillCoverage: number;
  afterSkillCoverage: number;
  newlyMatchedSkills: string[];
  remainingMissingSkills: string[];
  skillDataAvailable?: boolean;
}

export interface KnowledgeGraphStats {
  totalNodes: number;
  totalEdges: number;
  nodesByType: Record<string, number>;
  edgesByRelation: Record<string, number>;
  crosswalksCount: number;
}

export interface DatasetIngestionReport {
  id: string;
  datasetName: string;
  inputRecords: number;
  processedRecords: number;
  rejectedRecords: number;
  duplicateRecords: number;
  missingFieldsCount: number;
  relationshipsCount: number;
  validationErrors: string[];
  createdAt: string;
}

export interface ChatMessageRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: string[];
  fallbackUsed?: boolean;
  createdAt: string;
}

export interface BenchmarkMethodMetrics {
  methodName: string;
  hitAt1: number;
  hitAt3: number;
  hitAt5: number;
  mrr: number;
  ndcgAt5: number;
  meanLatencyMs: number;
  evaluatedQueries: number;
}

export interface ResearchBenchmarkReport {
  generatedAt: string;
  limitationsNote: string;
  corpusStats: {
    totalOccupations: number;
    onetOccupations: number;
    escoOccupations: number;
    ncoOccupations: number;
    skillsTaxonomyCount: number;
    occupationSkillEdgesCount: number;
    kgNodesCount: number;
    kgEdgesCount: number;
    crosswalksCount: number;
  };
  invariantsPassed: number;
  invariantsTotal: number;
  invariantDetails: Array<{ name: string; passed: boolean; detail: string }>;
  skillExtractionBenchmark: {
    evaluatedSamples: number;
    precision: number;
    recall: number;
    f1Score: number;
  };
  retrievalComparison: BenchmarkMethodMetrics[];
  classificationComparison?: Array<{
    modelName: string;
    trainSize: number;
    testSize: number;
    numClasses: number;
    accuracy: number;
    macroF1: number;
    cvMeanMacroF1: number;
    cvStdMacroF1: number;
  }>;
  knowledgeGraphBenchmark: {
    crosswalkPairsEvaluated: number;
    crosswalkPrecisionAt1: number;
    pathValidityRate: number;
    prerequisiteDagAcyclic: boolean;
  };
  multiAgentBenchmark: {
    scenariosEvaluated: number;
    singlePromptUnsupportedRate: number;
    verifiedBlackboardUnsupportedRate: number;
    executionSuccessRate: number;
  };
  evidenceAblation: {
    unverifiedProfileTopScore: number;
    evidencedProfileTopScore: number;
    scoreSensitivityDelta: number;
    verifiedSkillsDetected: number;
    claimedOnlySkillsDetected: number;
  };
}
