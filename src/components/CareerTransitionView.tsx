import React, { useState, useEffect } from 'react';
import { CareerTransitionAnalysis } from '../types/index.js';
import { apiFetch } from '../lib/api.js';
import {
  ArrowRight,
  ArrowDown,
  ArrowRightLeft,
  CheckCircle2,
  AlertCircle,
  Search,
  GitFork,
  Info
} from 'lucide-react';
import { InlineNotice, LoadingPanel, PageMasthead } from './ui/Primitives.js';

interface OccupationOption {
  id: string;
  code: string;
  title: string;
  datasetSource: string;
  skillsCount: number;
}

interface CareerTransitionViewProps {
  defaultCurrent?: string;
  defaultTarget?: string;
  onGoToRoadmap?: (targetCode: string) => void;
}

export const CareerTransitionView: React.FC<CareerTransitionViewProps> = ({
  defaultCurrent = '',
  defaultTarget = '',
  onGoToRoadmap
}) => {
  const [currentRoleInput, setCurrentRoleInput] = useState(defaultCurrent);
  const [targetRoleInput, setTargetRoleInput] = useState(defaultTarget);
  const [activeSearchQuery, setActiveSearchQuery] = useState('');
  const [suggestions, setSuggestions] = useState<OccupationOption[]>([]);
  const [analysis, setAnalysis] = useState<CareerTransitionAnalysis | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAnalysis = async (curr: string, targ: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (curr.trim()) params.set('current', curr.trim());
      if (targ.trim()) params.set('target', targ.trim());
      const res = await apiFetch(`/api/career/transition?${params.toString()}`);
      if (!res.ok) throw new Error('Unable to analyze career transition.');
      const data = await res.json();
      setAnalysis(data);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to analyze transition.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAnalysis(defaultCurrent, defaultTarget);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      const q = activeSearchQuery.trim();
      apiFetch(`/api/occupations/list?limit=30${q ? `&q=${encodeURIComponent(q)}` : ''}`)
        .then((r) => r.json())
        .then((d) => setSuggestions(d.occupations || []))
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [activeSearchQuery]);

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    loadAnalysis(currentRoleInput, targetRoleInput);
  };

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-8 max-w-5xl mx-auto space-y-6">
      <PageMasthead
        eyebrow="Pathway Routing"
        title="Career Transition Planner"
        description="Compare your current role against a target direction to identify transferable strengths, shortest Knowledge Graph stepping-stone routes, and skills to build."
        footer={
          <form onSubmit={handleAnalyze} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-5">
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">
                Current Career
              </label>
              <input
                type="text"
                list="transition-occupations"
                placeholder="e.g. Software Developer, Accountant, Mechanical Engineer"
                value={currentRoleInput}
                onChange={(e) => {
                  setCurrentRoleInput(e.target.value);
                  setActiveSearchQuery(e.target.value);
                }}
                className="ciq-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div className="md:col-span-5">
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">
                Target Career
              </label>
              <input
                type="text"
                list="transition-occupations"
                placeholder="e.g. Data Scientist, Business Intelligence Analyst"
                value={targetRoleInput}
                onChange={(e) => {
                  setTargetRoleInput(e.target.value);
                  setActiveSearchQuery(e.target.value);
                }}
                className="ciq-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={isLoading}
                className="ciq-btn-primary w-full py-2 px-4 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Search className="w-4 h-4" />
                Compare
              </button>
            </div>
            <datalist id="transition-occupations">
              {suggestions.map((occ) => (
                <option key={occ.id} value={occ.title} />
              ))}
            </datalist>
          </form>
        }
      />

      {isLoading ? (
        <LoadingPanel message="Mapping transition pathway..." />
      ) : errorMsg ? (
        <InlineNotice tone="error">{errorMsg}</InlineNotice>
      ) : analysis ? (
        <>
          <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#684632]">
              <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                <div>
                  <div className="text-[11px] font-mono text-[#FFAB70]">From ({analysis.currentRole.code})</div>
                  <div className="text-base font-semibold text-[#FFF0E5]">{analysis.currentRole.title}</div>
                </div>
                <ArrowRightLeft className="w-4 h-4 text-[#F47732] shrink-0 hidden sm:block" />
                <div>
                  <div className="text-[11px] font-mono text-[#FFAB70]">To ({analysis.targetRole.code})</div>
                  <div className="text-base font-semibold text-[#FFF0E5]">{analysis.targetRole.title}</div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6 text-sm shrink-0">
                <div>
                  <div className="text-xs text-[#B99D89]">Skill Overlap</div>
                  <div className="text-xl font-semibold text-[#F47732] font-mono ciq-tabular">
                    {analysis.overlapPercentage}%
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#B99D89]">Transition Effort</div>
                  <div className="text-base font-semibold text-[#FFF0E5]">
                    {analysis.transitionEffort}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#D8C2B2] ciq-tabular">
                <span>
                  Transferable overlap:{' '}
                  <strong className="text-[#4FD19B]">{analysis.transferableSkills.length}</strong> skills
                </span>
                <span>
                  Skills to build:{' '}
                  <strong className="text-[#F47732]">{analysis.missingSkills.length}</strong> skills
                </span>
              </div>
              <div className="w-full h-2.5 bg-[#261912] rounded-full overflow-hidden flex border border-[#684632]">
                <div
                  className="h-full bg-[#4FD19B]"
                  style={{
                    width: `${
                      (analysis.transferableSkills.length /
                        Math.max(1, analysis.transferableSkills.length + analysis.missingSkills.length)) *
                      100
                    }%`
                  }}
                />
                <div
                  className="h-full bg-[#F47732]"
                  style={{
                    width: `${
                      (analysis.missingSkills.length /
                        Math.max(1, analysis.transferableSkills.length + analysis.missingSkills.length)) *
                      100
                    }%`
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#FFF0E5] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#4FD19B]" />
                  Verified Profile Transferable Skills ({analysis.transferableSkills.length})
                </h3>
                {analysis.transferableSkills.length === 0 ? (
                  <p className="text-xs text-[#B99D89]">
                    No direct overlap with your current saved skills yet. Add skills to your profile to count them as transferable.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#684632] border border-[#684632] bg-[#261912]/70 rounded-lg">
                    {analysis.transferableSkills.map((skill) => (
                      <li key={skill} className="px-3.5 py-2 text-sm text-[#FFF0E5]">
                        {skill}
                      </li>
                    ))}
                  </ul>
                )}

                {analysis.inferredCurrentRoleSkills && analysis.inferredCurrentRoleSkills.length > 0 && (
                  <div className="p-3 rounded-lg bg-[#593522] border border-[#684632] text-xs space-y-1">
                    <div className="font-semibold text-[#FFF0E5] flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-[#F47732]" />
                      Common in {analysis.currentRole.title} (unconfirmed on your profile)
                    </div>
                    <p className="text-[#D8C2B2]">
                      {analysis.inferredCurrentRoleSkills.slice(0, 6).join(', ')}
                    </p>
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#FFF0E5] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-[#F47732]" />
                  Missing Skills to Learn ({analysis.missingSkills.length})
                </h3>
                {analysis.missingSkills.length === 0 ? (
                  <p className="text-xs text-[#B99D89]">
                    Your saved profile already covers the listed skills for this role.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#684632] border border-[#684632] bg-[#261912]/70 rounded-lg">
                    {analysis.missingSkills.map((skill) => (
                      <li key={skill} className="px-3.5 py-2 text-sm text-[#FFF0E5]">
                        {skill}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {analysis.graphShortestPath && analysis.graphShortestPath.length > 0 && (
            <section className="bg-[#593522] border border-[#684632] rounded-xl p-6 space-y-4">
              <div>
                <h3 className="text-base font-semibold text-[#FFF0E5] flex items-center gap-2">
                  <GitFork className="w-4 h-4 text-[#F47732]" />
                  Knowledge Graph Dijkstra Shortest Path
                </h3>
                <p className="text-xs text-[#D8C2B2] mt-0.5">
                  Ordered stepping-stone path connecting your starting role to your target occupation.
                </p>
              </div>
              <div className="flex flex-col md:flex-row md:flex-wrap items-stretch md:items-center gap-2.5">
                {analysis.graphShortestPath.map((hop, idx) => (
                  <React.Fragment key={`${hop.code}_${idx}`}>
                    <div
                      className={`p-3.5 rounded-lg border text-xs md:min-w-[180px] ${
                        idx === 0
                          ? 'border-[#684632] bg-[#261912]'
                          : idx === analysis.graphShortestPath!.length - 1
                          ? 'border-[#F47732] bg-[#754126]'
                          : 'border-[#FFAB70]/60 bg-[#432A20]'
                      }`}
                    >
                      <div className="text-[11px] font-mono text-[#FFAB70]">
                        {idx === 0
                          ? 'Origin'
                          : idx === analysis.graphShortestPath!.length - 1
                          ? 'Target'
                          : `Step ${idx}`}{' '}
                        · {hop.code}
                      </div>
                      <div className="font-semibold text-[#FFF0E5] mt-0.5 text-sm">{hop.title}</div>
                      {idx > 0 && (
                        <div className="text-[11px] text-[#D8C2B2] mt-1 capitalize">
                          {hop.edgeType === 'crosswalk' ? 'Equivalent role alignment' : 'Shared skill bridge'}
                        </div>
                      )}
                    </div>
                    {idx < analysis.graphShortestPath.length - 1 && (
                      <div className="flex items-center justify-center shrink-0">
                        <ArrowRight className="w-4 h-4 text-[#F47732] hidden md:block" />
                        <ArrowDown className="w-4 h-4 text-[#F47732] md:hidden" />
                      </div>
                    )}
                  </React.Fragment>
                ))}
              </div>
            </section>
          )}

          <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
            <div className="pb-2 border-b border-[#684632]">
              <h3 className="text-base font-semibold text-[#FFF0E5]">Possible Intermediate Bridge Roles</h3>
              <p className="text-xs text-[#B99D89]">
                Stepping-stone roles sharing meaningful overlap with both your starting background and target role.
              </p>
            </div>

            {analysis.intermediateRoles.length === 0 ? (
              <p className="text-sm text-[#D8C2B2]">
                No intermediate bridge roles matched both sides. Focusing directly on the missing skills above is the most direct path.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {analysis.intermediateRoles.map((role) => (
                  <div key={role.code} className="p-4 rounded-lg border border-[#684632] bg-[#261912]/80 space-y-1.5">
                    <div className="text-[11px] font-mono text-[#FFAB70]">
                      {role.datasetSource} · {role.code}
                    </div>
                    <div className="text-sm font-semibold text-[#FFF0E5]">{role.title}</div>
                    <div className="text-xs text-[#D8C2B2] ciq-tabular">
                      Shares {role.sharedWithCurrent} with you · {role.sharedWithTarget} with target
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#684632]">
              <div>
                <h3 className="text-base font-semibold text-[#FFF0E5]">Recommended Transition Steps</h3>
                <p className="text-xs text-[#B99D89]">
                  A practical sequence for moving toward {analysis.targetRole.title}.
                </p>
              </div>
              {onGoToRoadmap && (
                <button
                  type="button"
                  onClick={() => onGoToRoadmap(analysis.targetRole.code)}
                  className="ciq-btn-ink px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap cursor-pointer"
                >
                  View Learning Roadmap <ArrowRight className="w-3.5 h-3.5 text-[#F47732]" />
                </button>
              )}
            </div>

            <div className="divide-y divide-[#684632]">
              {analysis.recommendedSteps.map((step) => (
                <div key={step.stepNumber} className="py-3.5 flex items-start gap-3">
                  <div className="w-6 h-6 rounded-md bg-[#F47732] text-[#20120B] text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 font-mono">
                    {step.stepNumber}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-[#FFF0E5]">{step.title}</div>
                    <p className="text-xs text-[#D8C2B2] mt-0.5">{step.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
};
