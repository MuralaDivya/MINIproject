import React from 'react';
import {
  UserProfile,
  EmployabilityBreakdown,
  CareerRecommendation,
  LearningRoadmapItem
} from '../types/index.js';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  UserPlus,
  Compass,
  Sparkles,
  Target
} from 'lucide-react';
import { NavItemKey } from './Sidebar.js';
import { EmptyState, InlineNotice, SectionHeader } from './ui/Primitives.js';

interface DashboardViewProps {
  profile: UserProfile;
  employability: EmployabilityBreakdown;
  completionPercentage: number;
  careerMatches: CareerRecommendation[];
  missingSkillsPreview: LearningRoadmapItem[];
  learningPlanPreview: LearningRoadmapItem[];
  recentAssessments: {
    aptitude: { taken: boolean; lastTakenDate: string; overallAccuracy: number; attemptedCount: number } | null;
    communication: {
      taken: boolean;
      lastTakenDate: string;
      overallScore: number;
      inputMode?: 'voice' | 'typed';
      wordsPerMinute: number | null;
    } | null;
    technical: { taken: boolean; lastTakenDate: string; score: number } | null;
  };
  recommendedActions: Array<{
    id: string;
    title: string;
    description: string;
    targetTab: string;
    actionLabel: string;
  }>;
  onNavigate: (tab: NavItemKey) => void;
  onSelectCareerForGap: (roleCode: string) => void;
  onStartFreshProfile: () => Promise<void>;
}

const READINESS_COLORS = ['#F47732', '#FFAB70', '#E65D25', '#D97706', '#F59E0B'];

export const DashboardView: React.FC<DashboardViewProps> = ({
  profile,
  employability,
  completionPercentage,
  careerMatches,
  missingSkillsPreview,
  learningPlanPreview,
  recentAssessments,
  recommendedActions,
  onNavigate,
  onSelectCareerForGap,
  onStartFreshProfile
}) => {
  const isProfileEmpty =
    !profile.name.trim() &&
    profile.technicalSkills.length === 0 &&
    profile.education.length === 0 &&
    profile.experience.length === 0;

  const latestEducation = profile.education[0];
  const educationSummary = latestEducation
    ? `${latestEducation.degree}${latestEducation.field ? ` in ${latestEducation.field}` : ''}`
    : null;

  const primaryRole = careerMatches[0] || null;
  const secondaryRoles = careerMatches.slice(1, 3);

  const totalSkillCount = profile.technicalSkills.length;
  const skillReadinessPct = Math.min(
    100,
    Math.max(0, Math.round(employability.components.technicalSkillReadiness.score || 0))
  );
  const roadmapPct = Math.min(
    100,
    Math.max(0, Math.round(employability.components.roadmapProgress.score || 0))
  );
  const assessmentsCompletedCount = [
    recentAssessments.aptitude?.taken,
    recentAssessments.technical?.taken,
    recentAssessments.communication?.taken
  ].filter(Boolean).length;

  const readinessChartData = [
    {
      label: 'Role Fit',
      score: Math.round(employability.components.careerFit.score || 0)
    },
    {
      label: 'Skills',
      score: skillReadinessPct
    },
    {
      label: 'Projects',
      score: Math.round(employability.components.projectReadiness.score || 0)
    },
    {
      label: 'Aptitude',
      score: Math.round(employability.components.aptitude.score || 0)
    },
    {
      label: 'Roadmap',
      score: roadmapPct
    }
  ];

  const greetingName = profile.name?.trim();
  const hasSkills = totalSkillCount > 0;

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-8 max-w-6xl mx-auto space-y-8">
      {/* 1. Executive Hero & Profile Telemetry Strip */}
      <section className="rounded-xl border border-[#875C42]/70 bg-gradient-to-br from-[#432A20] via-[#593522] to-[#754126] p-6 sm:p-7 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.09em] uppercase text-[#FFAB70]">
              <Sparkles className="w-3.5 h-3.5 text-[#F47732]" />
              <span>Career Intelligence Overview</span>
            </div>
            <h2 className="text-2xl sm:text-[28px] font-semibold text-[#FFF0E5] tracking-tight leading-snug">
              {greetingName ? `Welcome back, ${greetingName}` : 'Welcome to CareerIQ AI'}
            </h2>
            <p className="text-sm text-[#D8C2B2] leading-relaxed">
              {isProfileEmpty
                ? 'Start by uploading your resume or entering your academic background and skills to receive tailored career direction.'
                : [
                    profile.currentCareer ? profile.currentCareer : null,
                    educationSummary,
                    profile.targetCareer ? `Target: ${profile.targetCareer}` : null
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Your career profile is active and ready for review.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {!hasSkills ? (
              <button
                type="button"
                onClick={() => onNavigate('resume')}
                className="ciq-btn-primary px-4 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                Upload Resume
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('careers')}
                className="ciq-btn-primary px-4 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Compass className="w-4 h-4" />
                Explore Career Matches
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="ciq-btn-ink px-4 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap cursor-pointer"
            >
              Edit Profile
            </button>
          </div>
        </div>

        {!isProfileEmpty && (
          <div className="grid grid-cols-2 lg:grid-cols-4 rounded-lg bg-[#261912]/80 border border-[#684632] divide-y lg:divide-y-0 lg:divide-x divide-[#684632]">
            <div className="p-4 sm:p-5">
              <div className="text-[11px] uppercase tracking-[0.06em] text-[#B99D89]">
                Top Role Alignment
              </div>
              <div className="text-2xl font-semibold text-[#F47732] font-mono ciq-tabular mt-1">
                {primaryRole ? `${primaryRole.matchScore}%` : '—'}
              </div>
              <div className="text-[11px] text-[#D8C2B2] mt-0.5 truncate">
                {primaryRole ? 'Skill match (not hiring odds)' : 'Add skills to match'}
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[11px] uppercase tracking-[0.06em] text-[#B99D89]">
                Overall Readiness
              </div>
              <div className="text-2xl font-semibold text-[#FFAB70] font-mono ciq-tabular mt-1">
                {employability.overallScore}%
              </div>
              <div className="text-[11px] text-[#D8C2B2] mt-0.5 ciq-tabular">
                Profile {completionPercentage}% complete
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[11px] uppercase tracking-[0.06em] text-[#B99D89]">
                Skill Inventory
              </div>
              <div className="text-2xl font-semibold text-[#FFF0E5] font-mono ciq-tabular mt-1">
                {totalSkillCount} skills
              </div>
              <div className="text-[11px] text-[#FFAB70] font-medium mt-0.5 ciq-tabular">
                {skillReadinessPct}% verified readiness
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="text-[11px] uppercase tracking-[0.06em] text-[#B99D89]">
                Learning & Checks
              </div>
              <div className="text-2xl font-semibold text-[#FFF0E5] font-mono ciq-tabular mt-1">
                {roadmapPct}%
              </div>
              <div className="text-[11px] text-[#D8C2B2] mt-0.5 ciq-tabular">
                {assessmentsCompletedCount} / 3 assessments completed
              </div>
            </div>
          </div>
        )}
      </section>

      {profile.isDemoProfile && (
        <InlineNotice
          tone="info"
          action={
            <button
              type="button"
              onClick={onStartFreshProfile}
              className="ciq-btn-ink px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#F47732]" />
              Start My Own Profile
            </button>
          }
        >
          <span className="font-semibold text-[#FFF0E5]">Sample profile active ({profile.name})</span>
          <span className="text-[#D8C2B2]">
            {' — '}explore the platform freely, or clear it to begin with your own background.
          </span>
        </InlineNotice>
      )}

      {isProfileEmpty ? (
        <EmptyState
          icon={<UserPlus className="w-5 h-5" />}
          title="Set up your profile to begin"
          description="Upload a resume to extract your skills automatically, or fill in your education and interests directly."
          actions={
            <>
              <button
                type="button"
                onClick={() => onNavigate('resume')}
                className="ciq-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <FileText className="w-4 h-4" />
                Upload My Resume
              </button>
              <button
                type="button"
                onClick={() => onNavigate('profile')}
                className="ciq-btn-secondary px-5 py-2.5 rounded-lg text-sm font-medium cursor-pointer"
              >
                Fill In Profile Manually
              </button>
            </>
          }
        />
      ) : (
        <>
          {/* 2. Top Career Direction + Readiness Profile */}
          <section className="space-y-4">
            <SectionHeader
              title="Career Direction"
              subtitle="Strongest occupational alignment computed from your verified skills and background."
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('careers')}
                  className="text-xs font-semibold text-[#F47732] hover:text-[#FFAB70] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  All recommendations <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            />

            {primaryRole ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
                {/* Featured Primary Match Card */}
                <div className="lg:col-span-7 bg-[#432A20] border border-[#684632] border-l-4 border-l-[#F47732] rounded-xl p-6 flex flex-col justify-between space-y-5">
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="text-[11px] font-mono text-[#FFAB70]">
                          Top Recommended Role · {primaryRole.datasetSource} ({primaryRole.occupationCode})
                        </div>
                        <h4 className="text-xl font-semibold text-[#FFF0E5] leading-snug">
                          {primaryRole.title}
                        </h4>
                      </div>
                      <div className="text-right shrink-0 px-3 py-1.5 rounded-lg bg-[#261912] border border-[#684632]">
                        <div className="text-2xl font-semibold text-[#F47732] font-mono ciq-tabular leading-none">
                          {primaryRole.matchScore}%
                        </div>
                        <div className="text-[10px] uppercase tracking-wider text-[#B99D89] mt-1">
                          Alignment
                        </div>
                      </div>
                    </div>

                    <div className="w-full h-2 bg-[#261912] rounded-full overflow-hidden border border-[#684632]/70">
                      <div
                        className="h-full bg-gradient-to-r from-[#E65D25] to-[#FFAB70] rounded-full transition-all"
                        style={{ width: `${Math.min(100, primaryRole.matchScore)}%` }}
                      />
                    </div>

                    <p className="text-sm text-[#D8C2B2] leading-relaxed">
                      {primaryRole.matchedSkills.length > 0
                        ? `Aligns directly with your strengths in ${primaryRole.matchedSkills.slice(0, 4).join(', ')}.`
                        : 'Matches your overall academic and experience profile.'}
                      {primaryRole.missingSkills.length > 0
                        ? ` Key areas to develop next include ${primaryRole.missingSkills.slice(0, 3).join(', ')}.`
                        : ''}
                    </p>

                    {/* Readiness Profile Breakdown powered by real employability components */}
                    <div className="rounded-lg bg-[#261912]/70 border border-[#684632] p-4 space-y-3">
                      <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.06em] text-[#B99D89]">
                        <span className="inline-flex items-center gap-1.5">
                          <Target className="w-3.5 h-3.5 text-[#F47732]" />
                          Readiness Profile Breakdown
                        </span>
                        <span className="font-mono ciq-tabular text-[#FFAB70]">
                          Overall {employability.overallScore}%
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        {readinessChartData.map((row, idx) => (
                          <div key={row.label} className="grid grid-cols-[68px_1fr_36px] items-center gap-3">
                            <span className="text-[11px] text-[#D8C2B2] truncate">{row.label}</span>
                            <div className="h-2.5 w-full rounded-full bg-[#3B241B] overflow-hidden border border-[#684632]/60">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${Math.min(100, Math.max(0, row.score))}%`,
                                  backgroundColor: READINESS_COLORS[idx % READINESS_COLORS.length]
                                }}
                              />
                            </div>
                            <span className="text-[11px] font-mono ciq-tabular text-[#FFF0E5] text-right">
                              {row.score}%
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#684632] flex items-center justify-between gap-4">
                    <span className="text-xs text-[#D8C2B2]">
                      Profile Readiness:{' '}
                      <span className="font-semibold text-[#FFF0E5] font-mono ciq-tabular">
                        {employability.overallScore}%
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectCareerForGap(primaryRole.occupationCode)}
                      className="text-xs font-semibold text-[#F47732] hover:text-[#FFAB70] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      Inspect Skill Gaps <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Secondary Alternative Directions Panel */}
                <div className="lg:col-span-5 bg-[#593522] border border-[#684632] rounded-xl p-6 flex flex-col justify-between space-y-4">
                  <div className="space-y-3">
                    <div className="text-xs font-semibold tracking-[0.06em] uppercase text-[#FFAB70]">
                      Alternative Directions
                    </div>
                    {secondaryRoles.length === 0 ? (
                      <p className="text-xs text-[#D8C2B2]">
                        Explore Career Recommendations to compare additional roles.
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {secondaryRoles.map((role) => (
                          <div
                            key={role.id}
                            className="p-3.5 rounded-lg bg-[#432A20] border border-[#684632] flex items-center justify-between gap-3 hover:border-[#F47732]/60 transition-colors"
                          >
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-[#FFF0E5] truncate">
                                {role.title}
                              </div>
                              <div className="text-xs text-[#B99D89] truncate mt-0.5">
                                {role.matchedSkills.length > 0
                                  ? `Shared: ${role.matchedSkills.slice(0, 2).join(', ')}`
                                  : `${role.datasetSource} · ${role.occupationCode}`}
                              </div>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                              <span className="text-sm font-semibold text-[#FFAB70] font-mono ciq-tabular">
                                {role.matchScore}%
                              </span>
                              <button
                                type="button"
                                onClick={() => onSelectCareerForGap(role.occupationCode)}
                                className="px-2.5 py-1 rounded bg-[#754126] hover:bg-[#F47732] text-[#FFF0E5] hover:text-[#20120B] text-xs font-semibold transition-colors cursor-pointer"
                              >
                                Gaps
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-[#684632] flex items-center justify-between text-xs text-[#D8C2B2]">
                    <span>Need a stepping-stone plan?</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('transition')}
                      className="font-semibold text-[#FFAB70] hover:text-[#F47732] inline-flex items-center gap-1 cursor-pointer"
                    >
                      Plan Transition <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-[#432A20] border border-[#684632] rounded-xl p-6 text-sm text-[#D8C2B2]">
                Add skills or set a target role in your profile to surface tailored career directions.
              </div>
            )}
          </section>

          {/* 3. Skill Strengths & Key Gaps */}
          <section className="space-y-4">
            <SectionHeader
              title="Skill Strengths & Priority Gaps"
              subtitle="Verified capabilities from your profile alongside the most impactful missing competencies."
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('skill-gap')}
                  className="text-xs font-semibold text-[#F47732] hover:text-[#FFAB70] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Full Skill Gap Analysis <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            />

            <div className="border border-[#684632] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[#684632]">
              <div className="bg-[#432A20] p-6 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-[#FFF0E5]">Demonstrated Skills</span>
                  <span className="text-xs text-[#FFAB70] font-mono ciq-tabular">
                    {totalSkillCount} listed · {skillReadinessPct}% readiness
                  </span>
                </div>

                <div className="w-full h-2 bg-[#261912] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#F47732] transition-all rounded-full"
                    style={{ width: `${totalSkillCount > 0 ? Math.max(8, skillReadinessPct) : 0}%` }}
                  />
                </div>

                {totalSkillCount === 0 ? (
                  <p className="text-xs text-[#B99D89]">No technical skills added yet.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {profile.technicalSkills.slice(0, 12).map((skill) => (
                      <span
                        key={skill}
                        className="px-2.5 py-1 rounded-md bg-[#261912] border border-[#684632] text-xs text-[#FFF0E5]"
                      >
                        {skill}
                      </span>
                    ))}
                    {profile.technicalSkills.length > 12 && (
                      <span className="px-2.5 py-1 rounded-md bg-[#593522] border border-[#684632] text-xs text-[#FFAB70] font-mono">
                        +{profile.technicalSkills.length - 12} more
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="bg-[#593522]/75 p-6 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-[#FFF0E5]">Key Skill Gaps</span>
                  <span className="text-xs font-semibold text-[#FFAB70]">Priority Focus</span>
                </div>

                {missingSkillsPreview.length === 0 ? (
                  <p className="text-xs text-[#D8C2B2]">
                    No critical gaps identified yet. Select a target career to benchmark requirements.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#684632]">
                    {missingSkillsPreview.slice(0, 4).map((item) => (
                      <li
                        key={item.id}
                        className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-sm"
                      >
                        <span className="text-[#FFF0E5] font-medium truncate">{item.skillName}</span>
                        <span
                          className={`text-xs shrink-0 px-2 py-0.5 rounded border ${
                            item.importance === 'critical'
                              ? 'bg-[#754126] border-[#F47732]/60 text-[#FFAB70] font-semibold'
                              : 'bg-[#261912] border-[#684632] text-[#D8C2B2]'
                          }`}
                        >
                          {item.importance === 'critical' ? 'High priority' : 'Recommended'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>

          {/* 4. Learning Progress & Assessment Benchmarks */}
          <section className="space-y-4">
            <SectionHeader
              title="Learning Progress & Assessments"
              subtitle="Current roadmap milestones alongside completed skill benchmarks."
              action={
                <button
                  type="button"
                  onClick={() => onNavigate('roadmap')}
                  className="text-xs font-semibold text-[#F47732] hover:text-[#FFAB70] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  Open Learning Roadmap <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            />

            <div className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-5">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#FFF0E5]">Roadmap Completion</span>
                  <span className="font-semibold text-[#F47732] font-mono ciq-tabular">
                    {roadmapPct}%
                  </span>
                </div>
                <div className="w-full h-2 bg-[#261912] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#E65D25] to-[#F47732] transition-all rounded-full"
                    style={{ width: `${roadmapPct}%` }}
                  />
                </div>
              </div>

              {learningPlanPreview.length > 0 ? (
                <div className="space-y-2 pt-1">
                  {learningPlanPreview.slice(0, 3).map((step) => (
                    <div
                      key={step.id}
                      className="px-4 py-3 rounded-lg bg-[#261912]/70 border border-[#684632] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <BookOpen className="w-4 h-4 text-[#F47732] shrink-0" />
                        <span className="font-medium text-[#FFF0E5] truncate">{step.skillName}</span>
                      </div>
                      <span className="text-xs text-[#FFAB70] font-mono ciq-tabular shrink-0">
                        {step.difficulty} · ~{step.estimatedHours}h
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#D8C2B2] pt-2 border-t border-[#684632]">
                  Open your Learning Roadmap to generate sequenced study topics for your target role.
                </p>
              )}

              <div className="pt-4 border-t border-[#684632] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="rounded-lg bg-[#593522] border border-[#684632] p-3.5 flex items-center justify-between sm:block space-y-1">
                  <div className="text-[#D8C2B2]">Aptitude</div>
                  {recentAssessments.aptitude ? (
                    <div className="font-semibold text-[#FFF0E5] font-mono ciq-tabular">
                      {recentAssessments.aptitude.overallAccuracy}% ·{' '}
                      <span className="text-[#FFAB70]">{recentAssessments.aptitude.lastTakenDate}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('assessments')}
                      className="font-semibold text-[#F47732] hover:text-[#FFAB70] hover:underline cursor-pointer"
                    >
                      Take test →
                    </button>
                  )}
                </div>

                <div className="rounded-lg bg-[#593522] border border-[#684632] p-3.5 flex items-center justify-between sm:block space-y-1">
                  <div className="text-[#D8C2B2]">Technical</div>
                  {recentAssessments.technical ? (
                    <div className="font-semibold text-[#FFF0E5] font-mono ciq-tabular">
                      {recentAssessments.technical.score}% ·{' '}
                      <span className="text-[#FFAB70]">{recentAssessments.technical.lastTakenDate}</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('assessments')}
                      className="font-semibold text-[#F47732] hover:text-[#FFAB70] hover:underline cursor-pointer"
                    >
                      Take test →
                    </button>
                  )}
                </div>

                <div className="rounded-lg bg-[#593522] border border-[#684632] p-3.5 flex items-center justify-between sm:block space-y-1">
                  <div className="text-[#D8C2B2]">Communication</div>
                  {recentAssessments.communication ? (
                    <div className="font-semibold text-[#FFF0E5] font-mono ciq-tabular">
                      {recentAssessments.communication.overallScore}% ·{' '}
                      <span className="text-[#FFAB70]">
                        {recentAssessments.communication.lastTakenDate}
                      </span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('assessments')}
                      className="font-semibold text-[#F47732] hover:text-[#FFAB70] hover:underline cursor-pointer"
                    >
                      Take test →
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* 5. Recommended Next Actions */}
          <section className="space-y-4">
            <SectionHeader
              title="Recommended Next Actions"
              subtitle="Practical steps prioritized from your current profile and assessment activity."
            />

            {recommendedActions.length === 0 ? (
              <div className="bg-[#283B2E] border border-[#4FD19B]/35 rounded-xl px-5 py-4 flex items-center gap-2.5 text-sm text-[#E8FFF5]">
                <CheckCircle2 className="w-4 h-4 text-[#4FD19B] shrink-0" />
                <span>
                  Your profile and assessments are up to date. Continue through your Learning Roadmap or consult the AI Career Assistant.
                </span>
              </div>
            ) : (
              <div className="space-y-2.5">
                {recommendedActions.slice(0, 4).map((act, idx) => (
                  <div
                    key={act.id}
                    className="bg-[#432A20] hover:bg-[#593522] border border-[#684632] hover:border-[#F47732]/60 rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors"
                  >
                    <div className="flex items-start gap-4 min-w-0">
                      <span className="w-7 h-7 rounded-md bg-[#754126] border border-[#F47732]/50 text-xs font-mono ciq-tabular text-[#FFAB70] font-semibold flex items-center justify-center shrink-0">
                        0{idx + 1}
                      </span>
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-sm font-semibold text-[#FFF0E5]">{act.title}</div>
                        <p className="text-xs text-[#D8C2B2] leading-relaxed">{act.description}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate(act.targetTab as NavItemKey)}
                      className="ciq-btn-primary px-3.5 py-2 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap self-start sm:self-center cursor-pointer"
                    >
                      {act.actionLabel}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
};
