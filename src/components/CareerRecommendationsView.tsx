import React, { useState, useEffect } from 'react';
import { CareerRecommendation, WhatIfSimulationResult } from '../types/index.js';
import { apiFetch } from '../lib/api.js';
import {
  hasOccupationSkillData,
  formatMissingSkillsSummary,
  buildWhatIfTargetOptions,
  resolveAlternativeWhatIfSelection
} from '../lib/uiHelpers.js';
import {
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  ArrowRight,
  RefreshCw,
  Columns3,
  SlidersHorizontal,
  Sparkles,
  Info
} from 'lucide-react';
import { InlineNotice, LoadingPanel, PageMasthead, SegmentedControl } from './ui/Primitives.js';

interface CareerRecommendationsViewProps {
  onSelectRoleForGap: (roleCode: string) => void;
}

export const CareerRecommendationsView: React.FC<CareerRecommendationsViewProps> = ({
  onSelectRoleForGap
}) => {
  const [recommendations, setRecommendations] = useState<CareerRecommendation[]>([]);
  const [mlPredictions, setMlPredictions] = useState<
    Array<{
      socMajorGroup?: string;
      groupName?: string;
      probability?: number;
      label?: string;
      confidence?: number;
      method?: string;
    }>
  >([]);
  const [filterSource, setFilterSource] = useState<'all' | 'O*NET 29.1' | 'ESCO v1.1'>('all');
  const [compareCodes, setCompareCodes] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [whatIfCode, setWhatIfCode] = useState<string>('');
  const [whatIfSkillsInput, setWhatIfSkillsInput] = useState<string>('');
  const [whatIfResult, setWhatIfResult] = useState<WhatIfSimulationResult | null>(null);
  const [whatIfError, setWhatIfError] = useState<string | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);

  const fetchRecommendations = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch('/api/career/recommendations');
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      const recs: CareerRecommendation[] = data.recommendations || [];
      setRecommendations(recs);
      setMlPredictions(data.mlFamilyPredictions || []);
      if (recs.length > 0 && !whatIfCode) {
        setWhatIfCode(recs[0].occupationCode);
        if (recs[0].missingSkills.length > 0) {
          setWhatIfSkillsInput(recs[0].missingSkills.slice(0, 2).join(', '));
        }
      }
    } catch (e: any) {
      setErrorMsg(e.message || 'Could not load career recommendations.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchRecommendations();
  }, []);

  const handleRunWhatIf = async (e: React.FormEvent) => {
    e.preventDefault();
    const addedSkills = whatIfSkillsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!whatIfCode || addedSkills.length === 0) return;

    setIsSimulating(true);
    setWhatIfError(null);
    try {
      const res = await apiFetch('/api/career/what-if', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          addedSkills,
          targetOccupationCode: whatIfCode
        })
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setWhatIfResult(data.simulation || null);
      } else {
        setWhatIfResult(null);
        setWhatIfError(data.error || `Simulation failed (${res.status}).`);
      }
    } catch (e: any) {
      setWhatIfError(e?.message || 'Simulation request failed.');
    } finally {
      setIsSimulating(false);
    }
  };

  const handleUseOnetAlternative = (alt: NonNullable<CareerRecommendation['onetAlternative']>) => {
    const { nextCode, nextSkillsInput } = resolveAlternativeWhatIfSelection(alt, recommendations);
    setWhatIfCode(nextCode);
    if (nextSkillsInput) {
      setWhatIfSkillsInput(nextSkillsInput);
    } else if (!whatIfSkillsInput.trim()) {
      setWhatIfSkillsInput('Tableau, Apache Spark');
    }
    setWhatIfResult(null);
    setWhatIfError(null);
  };

  const toggleCompare = (code: string) => {
    setCompareCodes((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= 3) return [...prev.slice(1), code];
      return [...prev, code];
    });
  };

  const filtered = recommendations.filter(
    (r) => filterSource === 'all' || r.datasetSource === filterSource
  );
  const topThree = filtered.slice(0, 3);
  const moreRoles = filtered.slice(3);
  const comparedRoles = recommendations.filter((r) => compareCodes.includes(r.occupationCode));
  const selectedWhatIfRec = recommendations.find((r) => r.occupationCode === whatIfCode) || null;
  const { primaryOptions, crosswalkOptions } = buildWhatIfTargetOptions(recommendations);

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-8 max-w-6xl mx-auto space-y-8">
      <PageMasthead
        eyebrow="Multi-Taxonomy Matching"
        title="Career Recommendations"
        description="Roles matched to your verified skills, experience, and qualifications. Match scores measure skill alignment—not hiring probability."
        actions={
          <button
            type="button"
            onClick={fetchRecommendations}
            disabled={isLoading}
            className="ciq-btn-ink px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#F47732] ${isLoading ? 'animate-spin' : ''}`} />
            Refresh Matches
          </button>
        }
        footer={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SegmentedControl
              value={filterSource}
              onChange={setFilterSource}
              options={[
                { value: 'all', label: 'All Sources' },
                { value: 'O*NET 29.1', label: 'O*NET 29.1' },
                { value: 'ESCO v1.1', label: 'ESCO v1.1' }
              ]}
            />

            {compareCodes.length > 0 && (
              <button
                type="button"
                onClick={() => setCompareCodes([])}
                className="text-xs font-semibold text-[#FFAB70] hover:text-[#F47732] hover:underline cursor-pointer"
              >
                Clear comparison ({compareCodes.length} selected)
              </button>
            )}
          </div>
        }
      />

      {mlPredictions.length > 0 && (
        <section className="bg-[#432A20] border border-[#684632] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#684632]">
            <h3 className="text-sm font-semibold text-[#FFF0E5]">
              Aligned Career Fields
            </h3>
            <span className="text-xs text-[#B99D89]">
              Broad occupational domains best aligned with your skills and experience
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {mlPredictions.slice(0, 3).map((pred, idx) => {
              const title =
                pred.groupName ||
                pred.label ||
                (pred.socMajorGroup ? `SOC ${pred.socMajorGroup}` : 'Occupation Family');
              const pct = Math.min(
                100,
                Math.max(0, Math.round((pred.probability ?? pred.confidence ?? 0) * 100))
              );
              return (
                <div key={idx} className="space-y-1.5">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-medium text-[#FFF0E5] truncate pr-2">{title}</span>
                    <span className="font-mono ciq-tabular font-semibold text-[#FFAB70]">{pct}%</span>
                  </div>
                  <div className="w-full h-2 bg-[#261912] rounded-full overflow-hidden">
                    <div
                      className={idx === 0 ? 'h-full bg-[#F47732]' : idx === 1 ? 'h-full bg-[#FFAB70]' : 'h-full bg-[#E65D25]'}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {recommendations.length > 0 && (
        <section className="bg-[#593522] border border-[#684632] rounded-xl p-6 space-y-4">
          <div>
            <h3 className="text-base font-semibold text-[#FFF0E5] flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#F47732]" />
              What-If Skill Simulator
            </h3>
            <p className="text-xs text-[#D8C2B2] mt-0.5">
              Test how learning new skills would affect your match for a target role before changing your saved profile.
            </p>
          </div>

          <form onSubmit={handleRunWhatIf} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">Target Occupation</label>
              <select
                aria-label="Target Occupation"
                value={whatIfCode}
                onChange={(e) => {
                  const nextCode = e.target.value;
                  setWhatIfCode(nextCode);
                  const found = recommendations.find((r) => r.occupationCode === nextCode);
                  if (found && found.missingSkills.length > 0) {
                    setWhatIfSkillsInput(found.missingSkills.slice(0, 2).join(', '));
                  } else {
                    const altOwner = recommendations.find(
                      (r) => r.onetAlternative?.occupationCode === nextCode
                    );
                    if (altOwner?.onetAlternative?.missingSkills?.length) {
                      setWhatIfSkillsInput(altOwner.onetAlternative.missingSkills.slice(0, 2).join(', '));
                    }
                  }
                  setWhatIfResult(null);
                  setWhatIfError(null);
                }}
                className="ciq-input w-full px-3 py-2 text-xs"
              >
                <optgroup label="Recommended Occupations">
                  {primaryOptions.map((opt) => (
                    <option key={opt.occupationCode} value={opt.occupationCode}>
                      {opt.title} ({opt.matchScore ?? 0}% · {opt.datasetSource})
                    </option>
                  ))}
                </optgroup>
                {crosswalkOptions.length > 0 && (
                  <optgroup label="O*NET Crosswalk Alternatives">
                    {crosswalkOptions.map((opt) => (
                      <option key={opt.occupationCode} value={opt.occupationCode}>
                        {opt.title} ({opt.occupationCode} · O*NET Alternative)
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>

            <div className="md:col-span-6">
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">
                Skills to test (comma-separated)
              </label>
              <input
                type="text"
                value={whatIfSkillsInput}
                onChange={(e) => setWhatIfSkillsInput(e.target.value)}
                placeholder="e.g. Docker, Kubernetes, TensorFlow"
                className="ciq-input w-full px-3 py-2 text-xs"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                disabled={isSimulating || !whatIfSkillsInput.trim()}
                className="ciq-btn-primary w-full py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {isSimulating ? 'Running...' : 'Simulate'}
              </button>
            </div>
          </form>

          {selectedWhatIfRec && !hasOccupationSkillData(selectedWhatIfRec) && (
            <InlineNotice
              tone="warning"
              action={
                selectedWhatIfRec.onetAlternative ? (
                  <button
                    type="button"
                    onClick={() => handleUseOnetAlternative(selectedWhatIfRec.onetAlternative!)}
                    className="ciq-btn-ink px-3 py-1.5 rounded-md text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    Use O*NET Alternative: {selectedWhatIfRec.onetAlternative.title} (
                    {selectedWhatIfRec.onetAlternative.occupationCode})
                  </button>
                ) : undefined
              }
            >
              This {selectedWhatIfRec.datasetSource} entry does not include a structured skill list in the local dataset (not a zero-skill gap). You can enter custom skills above or switch to a mapped O*NET role.
            </InlineNotice>
          )}

          {whatIfError && <InlineNotice tone="error">{whatIfError}</InlineNotice>}

          {whatIfResult && (
            <div className="p-4 rounded-lg bg-[#261912] border border-[#684632] grid grid-cols-1 md:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-[#B99D89]">Simulated Match Change</div>
                <div className="text-lg font-semibold text-[#FFF0E5] font-mono ciq-tabular mt-0.5">
                  {whatIfResult.beforeMatchScore}% → {whatIfResult.afterMatchScore}%{' '}
                  <span className={whatIfResult.delta >= 0 ? 'text-[#4FD19B]' : 'text-[#B99D89]'}>
                    ({whatIfResult.delta >= 0 ? `+${whatIfResult.delta}` : whatIfResult.delta}%)
                  </span>
                </div>
                <div className="text-[11px] text-[#B99D89] mt-0.5">
                  {whatIfResult.targetOccupationTitle} ({whatIfResult.targetOccupationCode})
                </div>
              </div>
              <div>
                <div className="text-[#B99D89]">Skill Coverage</div>
                <div className="text-sm font-semibold text-[#FFAB70] font-mono ciq-tabular mt-1">
                  {whatIfResult.skillDataAvailable === false
                    ? 'N/A (no dataset skill list)'
                    : `${whatIfResult.beforeSkillCoverage}% → ${whatIfResult.afterSkillCoverage}%`}
                </div>
              </div>
              <div>
                <div className="text-[#B99D89]">Newly Matched</div>
                <div className="text-[#FFF0E5] font-medium mt-1">
                  {whatIfResult.newlyMatchedSkills.length > 0
                    ? whatIfResult.newlyMatchedSkills.join(', ')
                    : 'Indirect / no exact overlap'}
                </div>
              </div>
              <div>
                <div className="text-[#B99D89]">Still Missing</div>
                <div className="text-[#D8C2B2] mt-1">
                  {whatIfResult.skillDataAvailable === false
                    ? 'Skill list unavailable in local ESCO dataset'
                    : whatIfResult.remainingMissingSkills.slice(0, 4).join(', ') || 'Zero skill gap'}
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {comparedRoles.length >= 2 && (
        <section className="bg-[#432A20] border border-[#F47732]/65 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#FFF0E5] flex items-center gap-2">
              <Columns3 className="w-4 h-4 text-[#F47732]" />
              Compare Selected Careers ({comparedRoles.length})
            </h3>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#684632] text-[#B99D89]">
                  <th className="py-2.5 pr-4 font-semibold">Dimension</th>
                  {comparedRoles.map((role) => (
                    <th key={role.occupationCode} className="py-2.5 px-3 font-semibold text-[#FFF0E5]">
                      {role.title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#684632]">
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#FFF0E5]">Overall Fit</td>
                  {comparedRoles.map((role) => (
                    <td
                      key={role.occupationCode}
                      className="py-2.5 px-3 font-mono ciq-tabular font-bold text-[#F47732]"
                    >
                      {role.matchScore}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#FFF0E5]">Skill Coverage</td>
                  {comparedRoles.map((role) => (
                    <td
                      key={role.occupationCode}
                      className="py-2.5 px-3 font-mono ciq-tabular text-[#FFAB70]"
                    >
                      {role.scoreBreakdown.skillCoverage}%
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#FFF0E5]">Skills You Have</td>
                  {comparedRoles.map((role) => (
                    <td key={role.occupationCode} className="py-2.5 px-3 text-[#D8C2B2]">
                      {role.matchedSkills.slice(0, 5).join(', ') || 'Keyword match'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-2.5 pr-4 font-semibold text-[#FFF0E5]">Skills to Learn</td>
                  {comparedRoles.map((role) => (
                    <td key={role.occupationCode} className="py-2.5 px-3 text-[#D8C2B2]">
                      {formatMissingSkillsSummary(role, 5)}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {isLoading ? (
        <LoadingPanel message="Matching your profile against career standards..." />
      ) : errorMsg ? (
        <InlineNotice tone="error">{errorMsg}</InlineNotice>
      ) : filtered.length === 0 ? (
        <div className="bg-[#432A20] border border-[#684632] rounded-xl p-8 text-center text-sm text-[#D8C2B2]">
          No matching careers found yet. Add skills or a target career in My Profile, or upload your resume.
        </div>
      ) : (
        <>
          <section className="space-y-4">
            <h3 className="text-lg font-semibold text-[#FFF0E5]">Top 3 Recommended Roles</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {topThree.map((career, idx) => {
                const isComparing = compareCodes.includes(career.occupationCode);
                const skillDataOk = hasOccupationSkillData(career);
                return (
                  <div
                    key={career.id}
                    className={`rounded-xl p-5 flex flex-col justify-between space-y-4 border transition-colors ${
                      idx === 0
                        ? 'bg-[#593522] border-[#F47732]/75'
                        : 'bg-[#432A20] border-[#684632] hover:border-[#875C42]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono text-[#FFAB70]">
                            {career.datasetSource} · {career.occupationCode}
                          </div>
                          <h4 className="text-base font-semibold text-[#FFF0E5] mt-0.5 leading-snug">
                            {career.title}
                          </h4>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-xl font-semibold text-[#F47732] font-mono ciq-tabular">
                            {career.matchScore}%
                          </div>
                          <div className="text-[11px] text-[#B99D89]">Match</div>
                        </div>
                      </div>

                      <div className="w-full h-1.5 bg-[#261912] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-[#E65D25] to-[#FFAB70]"
                          style={{ width: `${Math.min(100, career.matchScore)}%` }}
                        />
                      </div>

                      <p className="text-xs text-[#D8C2B2] leading-relaxed">{career.whyRecommended}</p>

                      <div className="space-y-2.5 text-xs pt-2.5 border-t border-[#684632]">
                        <div>
                          <div className="font-semibold text-[#4FD19B] flex items-center gap-1 mb-0.5">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Skills you have ({career.matchedSkills.length})
                            {career.verifiedMatchedSkills && career.verifiedMatchedSkills.length > 0 && (
                              <span className="text-[11px] font-normal text-[#B99D89] ml-1">
                                · {career.verifiedMatchedSkills.length} evidenced
                              </span>
                            )}
                          </div>
                          <div className="text-[#FFF0E5]">
                            {career.matchedSkills.slice(0, 5).join(', ') || 'Matches role background'}
                          </div>
                        </div>

                        <div>
                          <div
                            className={`font-semibold flex items-center gap-1 mb-0.5 ${
                              skillDataOk ? 'text-[#FFAB70]' : 'text-[#B99D89]'
                            }`}
                          >
                            {skillDataOk ? (
                              <AlertCircle className="w-3.5 h-3.5" />
                            ) : (
                              <Info className="w-3.5 h-3.5 text-[#B99D89]" />
                            )}
                            {skillDataOk
                              ? `Skills to learn (${career.missingSkills.length})`
                              : 'Skill list unavailable in local ESCO dataset'}
                          </div>
                          <div className="text-[#D8C2B2]">
                            {formatMissingSkillsSummary(career, 4)}
                          </div>
                          {!skillDataOk && career.onetAlternative && (
                            <button
                              type="button"
                              onClick={() => onSelectRoleForGap(career.onetAlternative!.occupationCode)}
                              className="mt-1.5 text-[11px] font-semibold text-[#F47732] hover:text-[#FFAB70] hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              O*NET Alternative: {career.onetAlternative.title} ({career.onetAlternative.occupationCode})
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#684632] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleCompare(career.occupationCode)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                          isComparing
                            ? 'bg-[#754126] border-[#F47732] text-[#FFF0E5]'
                            : 'bg-[#261912] border-[#684632] text-[#D8C2B2] hover:text-[#FFF0E5] hover:border-[#875C42]'
                        }`}
                      >
                        {isComparing ? 'Selected' : 'Compare'}
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectRoleForGap(career.occupationCode)}
                        className="ciq-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        Skill Gaps <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {moreRoles.length > 0 && (
            <section className="space-y-3 pt-2">
              <h3 className="text-base font-semibold text-[#FFF0E5]">More Matching Careers</h3>
              <div className="bg-[#432A20] border border-[#684632] rounded-xl divide-y divide-[#684632]">
                {moreRoles.map((career) => {
                  const isComparing = compareCodes.includes(career.occupationCode);
                  const skillDataOk = hasOccupationSkillData(career);
                  return (
                    <div
                      key={career.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#593522]/60 transition-colors"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="text-xs font-mono text-[#FFAB70]">
                          {career.datasetSource} · {career.occupationCode}
                        </div>
                        <h4 className="text-base font-semibold text-[#FFF0E5]">{career.title}</h4>
                        <p className="text-xs text-[#D8C2B2] leading-relaxed">{career.whyRecommended}</p>
                        {!skillDataOk && (
                          <div className="text-[11px] text-[#B99D89] pt-1 flex flex-wrap items-center gap-2">
                            <span>Skill requirements unavailable in local ESCO dataset</span>
                            {career.onetAlternative && (
                              <button
                                type="button"
                                onClick={() => onSelectRoleForGap(career.onetAlternative!.occupationCode)}
                                className="font-semibold text-[#F47732] hover:text-[#FFAB70] hover:underline cursor-pointer"
                              >
                                · O*NET Alternative: {career.onetAlternative.title}
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-4 shrink-0">
                        <div className="text-right">
                          <div className="text-lg font-semibold text-[#F47732] font-mono ciq-tabular">
                            {career.matchScore}%
                          </div>
                          <div className="text-[11px] text-[#B99D89]">Match</div>
                        </div>

                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => toggleCompare(career.occupationCode)}
                            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer whitespace-nowrap ${
                              isComparing
                                ? 'bg-[#754126] border-[#F47732] text-[#FFF0E5]'
                                : 'bg-[#261912] border-[#684632] text-[#D8C2B2] hover:text-[#FFF0E5]'
                            }`}
                          >
                            {isComparing ? 'Selected' : 'Compare'}
                          </button>

                          <button
                            type="button"
                            onClick={() => onSelectRoleForGap(career.occupationCode)}
                            className="text-xs font-semibold text-[#FFAB70] hover:text-[#F47732] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            See Skill Gaps <ArrowRight className="w-3.5 h-3.5" />
                          </button>

                          <a
                            href={
                              career.datasetSource === 'O*NET 29.1'
                                ? `https://www.onetonline.org/link/summary/${career.occupationCode}`
                                : 'https://esco.ec.europa.eu/en/classification/occupation'
                            }
                            target="_blank"
                            rel="noreferrer"
                            aria-label={`Reference for ${career.title}`}
                            className="text-xs text-[#B99D89] hover:text-[#FFF0E5]"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
