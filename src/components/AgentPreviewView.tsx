import React, { useState, useEffect } from 'react';
import {
  OrchestratorLogEntry,
  ResearchBenchmarkReport,
  BlackboardExecutionTrace
} from '../types/index.js';
import { apiFetch } from '../lib/api.js';
import {
  RefreshCw,
  FlaskConical,
  CheckCircle2,
  XCircle,
  ShieldCheck,
  ArrowLeft
} from 'lucide-react';
import { NavItemKey } from './Sidebar.js';
import {
  PageMasthead,
  SectionHeader,
  InlineNotice,
  SegmentedControl,
  LoadingPanel,
  EmptyState
} from './ui/Primitives.js';

interface AgentPreviewViewProps {
  moduleKey?: NavItemKey;
  onNavigate: (tab: NavItemKey) => void;
}

export const AgentPreviewView: React.FC<AgentPreviewViewProps> = ({
  moduleKey,
  onNavigate
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'system' | 'logs'>(
    moduleKey === 'logs' ? 'logs' : 'system'
  );
  const [logs, setLogs] = useState<OrchestratorLogEntry[]>([]);
  const [traces, setTraces] = useState<BlackboardExecutionTrace[]>([]);
  const [health, setHealth] = useState<any>(null);
  const [benchmark, setBenchmark] = useState<ResearchBenchmarkReport | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRunningBenchmark, setIsRunningBenchmark] = useState(false);

  useEffect(() => {
    setActiveSubTab(moduleKey === 'logs' ? 'logs' : 'system');
  }, [moduleKey]);

  const loadSystemData = async () => {
    setIsLoading(true);
    try {
      const [hRes, lRes] = await Promise.all([
        apiFetch('/api/health'),
        apiFetch('/api/orchestrator/logs')
      ]);
      if (hRes.ok) setHealth(await hRes.json());
      if (lRes.ok) {
        const lData = await lRes.json();
        setLogs(lData.logs || []);
        setTraces(lData.traces || []);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const runBenchmark = async () => {
    setIsRunningBenchmark(true);
    try {
      const res = await apiFetch('/api/research/benchmark');
      if (res.ok) {
        setBenchmark(await res.json());
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsRunningBenchmark(false);
    }
  };

  useEffect(() => {
    loadSystemData();
  }, []);

  const handleTabSwitch = (next: 'system' | 'logs') => {
    setActiveSubTab(next);
    onNavigate(next);
  };

  const modules = [
    {
      name: 'Canonical Skill Normalizer & Alias Scanner',
      detail:
        'Normalizes skill aliases (e.g., sklearn, Postgres, JS) and prevents substring collisions (Java vs JavaScript, C vs CSS).'
    },
    {
      name: 'Evidence Confidence Engine',
      detail:
        'Weights each skill from 35% (self-reported) up to 100% (verified across experience, projects, certifications, and technical assessments).'
    },
    {
      name: 'Hybrid Retrieval & ML Classifier',
      detail:
        'Combines BM25 lexical similarity, TF-IDF word/char cosine similarity, L2 Multinomial Logistic Regression (SOC groups), and KG centrality.'
    },
    {
      name: 'Multi-Relational Knowledge Graph Engine',
      detail:
        'Connects occupations, skills, prerequisites, O*NET-to-ESCO crosswalks, and verified learning resources with Dijkstra shortest-path traversal.'
    },
    {
      name: 'Blackboard & Critic Verification Orchestrator',
      detail:
        'Coordinates typed CareerState steps with CriticVerificationAgent grounding checks, URL allowlists, and deterministic fallbacks.'
    },
    {
      name: 'Multi-Domain Assessments & Career Assistant',
      detail:
        'Serves 24-question randomized aptitude banks, 4-track technical assessments, separated voice/typed communication scoring, and persisted chat history.'
    }
  ];

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-8 max-w-6xl mx-auto space-y-6">
      <PageMasthead
        eyebrow="Admin Evaluation & Diagnostics"
        title={
          activeSubTab === 'logs'
            ? 'Agent Logs & Blackboard Execution Traces'
            : 'System Architecture & Reproducible Evaluation'
        }
        description={
          activeSubTab === 'logs'
            ? 'Inspect persisted Blackboard multi-agent workflows, Critic verification checks, and SQLite orchestrator event logs.'
            : 'Inspect active backend modules, taxonomy indexing health, and reproducible retrieval/ML ablation benchmarks.'
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="ciq-btn-ink px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#F47732]" />
              Admin Governance
            </button>
            <button
              type="button"
              onClick={loadSystemData}
              disabled={isLoading}
              className="ciq-btn-ink px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#FFAB70] ${isLoading ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
          </>
        }
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl
              value={activeSubTab}
              options={[
                { value: 'system', label: 'System Evaluation' },
                { value: 'logs', label: `Agent Logs (${traces.length + logs.length})` }
              ]}
              onChange={handleTabSwitch}
            />
            {health && (
              <div className="text-xs text-[#D8C2B2] font-mono ciq-tabular">
                {health.occupationsCount} occupations · {health.skillsCount} skills · Local ML:{' '}
                {health.localMlActive ? 'Active' : 'Inactive'}
              </div>
            )}
          </div>
        }
      />

      {isLoading ? (
        <LoadingPanel message="Loading evaluation telemetry and agent logs..." />
      ) : activeSubTab === 'system' ? (
        <>
          {health && (
            <section className="bg-[#261912] border border-[#684632] rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#684632]">
              <div className="p-5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                  Database Engine
                </div>
                <div className="text-sm font-semibold text-[#FFF0E5] mt-2">{health.database}</div>
              </div>
              <div className="p-5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                  Occupations Indexed
                </div>
                <div className="text-2xl font-semibold text-[#F47732] font-mono ciq-tabular mt-1">
                  {health.occupationsCount}
                </div>
              </div>
              <div className="p-5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                  Skills Taxonomy
                </div>
                <div className="text-2xl font-semibold text-[#FFAB70] font-mono ciq-tabular mt-1">
                  {health.skillsCount}
                </div>
              </div>
              <div className="p-5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#B99D89]">
                  ML & AI Runtime
                </div>
                <div className="text-xs font-semibold text-[#FFF0E5] mt-2">
                  Local ML: {health.localMlActive ? 'Active' : 'Inactive'} · AI:{' '}
                  {health.geminiConfigured ? 'Ready' : 'Fallback'}
                </div>
              </div>
            </section>
          )}

          <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[#FFF0E5] flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-[#F47732]" />
                  Reproducible Research Evaluation Suite
                </h3>
                <p className="text-xs text-[#D8C2B2] mt-0.5">
                  Benchmarks skill extraction F1, 4 retrieval ablations (Hit@K, MRR, NDCG@5),
                  held-out ML classification, Knowledge Graph validity, Critic checks, and evidence
                  ablation.
                </p>
              </div>
              <button
                type="button"
                onClick={runBenchmark}
                disabled={isRunningBenchmark}
                className="ciq-btn-primary px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isRunningBenchmark ? 'animate-spin' : ''}`}
                />
                {isRunningBenchmark ? 'Running Suite (~30s)...' : 'Run Evaluation Suite'}
              </button>
            </div>

            {benchmark && (
              <div className="space-y-5 pt-4 border-t border-[#684632]">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-4 rounded-lg border border-[#684632] bg-[#261912] space-y-2.5">
                    <div className="text-xs font-semibold text-[#FFAB70]">
                      System Invariants ({benchmark.invariantsPassed}/{benchmark.invariantsTotal}{' '}
                      passed)
                    </div>
                    <ul className="space-y-1.5 text-xs">
                      {benchmark.invariantDetails.map((inv, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          {inv.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#4FD19B] shrink-0 mt-0.5" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-[#FF847C] shrink-0 mt-0.5" />
                          )}
                          <div>
                            <span className="font-semibold text-[#FFF0E5]">{inv.name}: </span>
                            <span className="text-[#D8C2B2]">{inv.detail}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-3">
                    <div className="p-4 rounded-lg border border-[#684632] bg-[#261912] space-y-2.5">
                      <div className="text-xs font-semibold text-[#FFAB70]">
                        Skill Extraction ({benchmark.skillExtractionBenchmark.evaluatedSamples}{' '}
                        resumes) & Evidence Ablation
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs font-mono ciq-tabular">
                        <div>
                          <div className="text-[#B99D89] font-sans">Precision</div>
                          <div className="font-semibold text-[#FFF0E5]">
                            {benchmark.skillExtractionBenchmark.precision.toFixed(3)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#B99D89] font-sans">Recall</div>
                          <div className="font-semibold text-[#FFF0E5]">
                            {benchmark.skillExtractionBenchmark.recall.toFixed(3)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#B99D89] font-sans">F1 Score</div>
                          <div className="font-semibold text-[#F47732]">
                            {benchmark.skillExtractionBenchmark.f1Score.toFixed(3)}
                          </div>
                        </div>
                      </div>
                      <div className="pt-2 border-t border-[#684632] grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <div className="text-[#B99D89]">Claimed-Only Top Match</div>
                          <div className="font-semibold text-[#FFF0E5] font-mono ciq-tabular">
                            {benchmark.evidenceAblation.unverifiedProfileTopScore}%
                          </div>
                        </div>
                        <div>
                          <div className="text-[#B99D89]">Evidenced Top Match</div>
                          <div className="font-semibold text-[#FFAB70] font-mono ciq-tabular">
                            {benchmark.evidenceAblation.evidencedProfileTopScore}% (+
                            {benchmark.evidenceAblation.scoreSensitivityDelta}%)
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 rounded-lg border border-[#684632] bg-[#261912] grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-[#B99D89]">KG Crosswalk P@1 / Validity</div>
                        <div className="font-semibold text-[#FFF0E5] font-mono ciq-tabular mt-0.5">
                          {benchmark.knowledgeGraphBenchmark.crosswalkPrecisionAt1.toFixed(2)} /{' '}
                          {benchmark.knowledgeGraphBenchmark.pathValidityRate.toFixed(2)} · DAG:{' '}
                          {benchmark.knowledgeGraphBenchmark.prerequisiteDagAcyclic
                            ? 'Acyclic'
                            : 'Cyclic'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[#B99D89]">Critic Hallucination Gate</div>
                        <div className="font-semibold text-[#4FD19B] font-mono ciq-tabular mt-0.5">
                          Raw{' '}
                          {(benchmark.multiAgentBenchmark.singlePromptUnsupportedRate * 100).toFixed(
                            0
                          )}
                          % to Verified{' '}
                          {(
                            benchmark.multiAgentBenchmark.verifiedBlackboardUnsupportedRate * 100
                          ).toFixed(0)}
                          %
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#684632] text-[#B99D89]">
                        <th className="py-2.5 pr-4 font-semibold">
                          Retrieval Method ({benchmark.retrievalComparison[0]?.evaluatedQueries || 0}{' '}
                          held-out queries)
                        </th>
                        <th className="py-2.5 px-2.5 font-semibold">Hit@1</th>
                        <th className="py-2.5 px-2.5 font-semibold">Hit@3</th>
                        <th className="py-2.5 px-2.5 font-semibold">Hit@5</th>
                        <th className="py-2.5 px-2.5 font-semibold">MRR</th>
                        <th className="py-2.5 px-2.5 font-semibold">NDCG@5</th>
                        <th className="py-2.5 pl-2.5 font-semibold">Latency</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#684632] font-mono ciq-tabular">
                      {benchmark.retrievalComparison.map((m) => (
                        <tr key={m.methodName} className="hover:bg-[#593522]/60">
                          <td className="py-2.5 pr-4 font-sans font-semibold text-[#FFF0E5]">
                            {m.methodName}
                          </td>
                          <td className="py-2.5 px-2.5 text-[#FFF0E5]">{m.hitAt1.toFixed(3)}</td>
                          <td className="py-2.5 px-2.5 text-[#FFF0E5]">{m.hitAt3.toFixed(3)}</td>
                          <td className="py-2.5 px-2.5 text-[#FFF0E5]">{m.hitAt5.toFixed(3)}</td>
                          <td className="py-2.5 px-2.5 font-semibold text-[#FFAB70]">
                            {m.mrr.toFixed(3)}
                          </td>
                          <td className="py-2.5 px-2.5 font-semibold text-[#F47732]">
                            {m.ndcgAt5.toFixed(3)}
                          </td>
                          <td className="py-2.5 pl-2.5 text-[#D8C2B2]">{m.meanLatencyMs} ms</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {benchmark.classificationComparison &&
                  benchmark.classificationComparison.length > 0 && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#684632] text-[#B99D89]">
                            <th className="py-2.5 pr-4 font-semibold">
                              Zero-Leakage ML Classifier
                            </th>
                            <th className="py-2.5 px-3 font-semibold">Train / Test</th>
                            <th className="py-2.5 px-3 font-semibold">Classes</th>
                            <th className="py-2.5 px-3 font-semibold">Test Accuracy</th>
                            <th className="py-2.5 px-3 font-semibold">Macro-F1</th>
                            <th className="py-2.5 pl-3 font-semibold">5-Fold CV Macro-F1</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#684632] font-mono ciq-tabular">
                          {benchmark.classificationComparison.map((c) => (
                            <tr key={c.modelName} className="hover:bg-[#593522]/60">
                              <td className="py-2.5 pr-4 font-sans font-semibold text-[#FFF0E5]">
                                {c.modelName}
                              </td>
                              <td className="py-2.5 px-3 text-[#FFF0E5]">
                                {c.trainSize} / {c.testSize}
                              </td>
                              <td className="py-2.5 px-3 text-[#FFF0E5]">{c.numClasses}</td>
                              <td className="py-2.5 px-3 font-semibold text-[#FFF0E5]">
                                {(c.accuracy * 100).toFixed(1)}%
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-[#F47732]">
                                {c.macroF1.toFixed(3)}
                              </td>
                              <td className="py-2.5 pl-3 text-[#D8C2B2]">
                                {c.cvMeanMacroF1.toFixed(3)} ± {c.cvStdMacroF1.toFixed(3)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                <InlineNotice tone="info">{benchmark.limitationsNote}</InlineNotice>
              </div>
            )}
          </section>

          <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
            <SectionHeader
              title="Implemented Backend Modules"
              subtitle="Deterministic scoring, ML ranking, Knowledge Graph traversal, and Critic verification."
            />
            <div className="divide-y divide-[#684632]">
              {modules.map((m) => (
                <div key={m.name} className="py-3.5">
                  <div className="text-sm font-semibold text-[#FFF0E5]">{m.name}</div>
                  <p className="text-xs text-[#D8C2B2] mt-1 leading-relaxed">{m.detail}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : (
        <>
          {traces.length === 0 && logs.length === 0 ? (
            <EmptyState
              icon={<ShieldCheck className="w-5 h-5" />}
              title="No Agent Traces Logged Yet"
              description="Run career matching, transition planning, or AI Career Assistant queries to populate persisted Blackboard Critic traces and SQLite orchestrator logs."
            />
          ) : (
            <>
              <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
                <SectionHeader
                  title={`Recent Blackboard Multi-Agent Traces (${traces.length})`}
                  subtitle="Step-by-step execution trace with Critic claim grounding results."
                />
                {traces.length === 0 ? (
                  <p className="text-xs text-[#B99D89]">No Blackboard execution traces yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#684632] text-[#B99D89]">
                          <th className="py-2.5 pr-4 font-semibold">Workflow</th>
                          <th className="py-2.5 pr-4 font-semibold">Status</th>
                          <th className="py-2.5 pr-4 font-semibold">Agent Pipeline</th>
                          <th className="py-2.5 pr-4 font-semibold">Critic Check</th>
                          <th className="py-2.5 font-semibold">Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#684632]">
                        {traces.slice(0, 12).map((t) => (
                          <tr key={t.traceId} className="hover:bg-[#593522]/60">
                            <td className="py-2.5 pr-4 font-semibold text-[#FFF0E5]">
                              {t.workflow}
                            </td>
                            <td className="py-2.5 pr-4">
                              <span
                                className={`font-mono text-[11px] font-semibold uppercase ${
                                  t.status === 'completed' ? 'text-[#4FD19B]' : 'text-[#FFAB70]'
                                }`}
                              >
                                {t.status}
                              </span>
                            </td>
                            <td className="py-2.5 pr-4 text-[#D8C2B2]">
                              {t.steps.map((s) => s.agentName).join(' -> ')}
                            </td>
                            <td className="py-2.5 pr-4 font-mono ciq-tabular text-[#FFF0E5]">
                              {t.criticReport.checkedClaims} checked ·{' '}
                              {t.criticReport.unsupportedClaims.length} flagged
                            </td>
                            <td className="py-2.5 font-mono ciq-tabular text-[#FFAB70]">
                              {t.totalDurationMs} ms
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
                <SectionHeader
                  title="Recent Processing Events"
                  subtitle="Persisted SQLite orchestrator event stream."
                />
                {logs.length === 0 ? (
                  <p className="text-xs text-[#B99D89]">No events logged yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#684632] text-[#B99D89]">
                          <th className="py-2.5 pr-4 font-semibold">Time</th>
                          <th className="py-2.5 pr-4 font-semibold">Module</th>
                          <th className="py-2.5 pr-4 font-semibold">Event</th>
                          <th className="py-2.5 font-semibold">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#684632]">
                        {logs.map((log) => (
                          <tr key={log.id} className="hover:bg-[#593522]/60">
                            <td className="py-2.5 pr-4 font-mono ciq-tabular text-[#B99D89] whitespace-nowrap">
                              {new Date(log.timestamp).toLocaleString()}
                            </td>
                            <td className="py-2.5 pr-4 font-medium text-[#FFF0E5] whitespace-nowrap">
                              {log.agentName}
                            </td>
                            <td className="py-2.5 pr-4 font-mono text-[#FFAB70] whitespace-nowrap">
                              {log.eventType}
                            </td>
                            <td className="py-2.5 text-[#D8C2B2] font-mono text-[11px]">
                              {JSON.stringify(log.payload)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
};
