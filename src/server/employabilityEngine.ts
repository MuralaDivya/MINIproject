import { UserProfile, EmployabilityBreakdown } from '../types/index.js';
import { areSkillsEquivalent, tokenizeText } from './skillNormalizer.js';

export function calculateExplainableEmployability(
  profile: UserProfile,
  aptitudeScore?: number,
  communicationScore?: number,
  technicalAssessmentScore?: number,
  roadmapCompletionRatio?: number
): EmployabilityBreakdown {
  const techCount = (profile.technicalSkills || []).length;
  const rawTechScore =
    techCount === 0
      ? 0
      : Math.min(100, Math.round((techCount / 10) * 85 + ((profile.certifications || []).length > 0 ? 10 : 0)));

  const technicalSkillReadiness =
    technicalAssessmentScore !== undefined
      ? Math.round(rawTechScore * 0.5 + technicalAssessmentScore * 0.5)
      : rawTechScore;

  const targetCombined = `${profile.targetCareer || ''} ${(profile.domains || []).join(' ')}`.trim();
  const targetTokens = new Set(tokenizeText(targetCombined));
  const matchedTokens =
    targetCombined.length === 0
      ? []
      : (profile.technicalSkills || []).filter(
          (skill) =>
            areSkillsEquivalent(skill, profile.targetCareer || '') ||
            tokenizeText(skill).some((t) => targetTokens.has(t))
        );

  const careerFit =
    techCount === 0 || !(profile.targetCareer || '').trim()
      ? 0
      : Math.min(96, Math.max(30, Math.round(45 + matchedTokens.length * 10)));

  const aptitude = aptitudeScore !== undefined ? Math.max(0, Math.min(100, Math.round(aptitudeScore))) : 0;
  const communication =
    communicationScore !== undefined ? Math.max(0, Math.min(100, Math.round(communicationScore))) : 0;

  const projectCount = (profile.projects || []).length;
  const projectsWithTech = (profile.projects || []).filter((p) => p.technologies && p.technologies.length >= 2).length;
  const projectReadiness =
    projectCount === 0 ? 0 : Math.min(95, Math.round(projectCount * 30 + projectsWithTech * 10));

  const certCount = (profile.certifications || []).length;
  const interestsCount = (profile.interests || []).length;
  const learningReadiness =
    certCount === 0 && interestsCount === 0
      ? 0
      : Math.min(95, Math.round(25 + certCount * 25 + interestsCount * 8));

  const roadmapProgress =
    roadmapCompletionRatio !== undefined
      ? Math.max(0, Math.min(100, Math.round(roadmapCompletionRatio * 100)))
      : 0;

  const overallScore = Math.round(
    technicalSkillReadiness * 0.25 +
      careerFit * 0.18 +
      aptitude * 0.14 +
      communication * 0.14 +
      projectReadiness * 0.10 +
      learningReadiness * 0.09 +
      roadmapProgress * 0.10
  );

  const evidenceFactors: string[] = [];
  const improvementPriorities: string[] = [];

  if (techCount > 0) {
    evidenceFactors.push(`${techCount} technical skills listed on your profile.`);
  } else {
    improvementPriorities.push('Add your technical skills or upload your resume.');
  }

  if (projectCount > 0) {
    evidenceFactors.push(`${projectCount} project(s) documented in your profile.`);
  } else {
    improvementPriorities.push('Add at least one project to demonstrate hands-on skills.');
  }

  if (roadmapProgress > 0) {
    evidenceFactors.push(`Completed ${roadmapProgress}% of your personalized learning roadmap items.`);
  }

  if (aptitudeScore === undefined) {
    improvementPriorities.push('Take the Aptitude Test in Assessments.');
  }
  if (communicationScore === undefined) {
    improvementPriorities.push('Take the Communication Test in Assessments.');
  }
  if (technicalAssessmentScore === undefined) {
    improvementPriorities.push('Take the Technical Test in Assessments.');
  }

  const explanation =
    overallScore === 0
      ? 'Add your skills, education, or take an assessment to see your career readiness overview.'
      : `Career readiness is ${overallScore}/100 combining skills, target alignment, assessments, projects, and roadmap progress.`;

  return {
    overallScore,
    disclaimer:
      'Career Readiness summarizes your profile evidence, skill overlap, assessments, and roadmap completion. It is an educational metric, not a prediction of hiring outcomes.',
    components: {
      technicalSkillReadiness: { score: technicalSkillReadiness, weight: 0.25 },
      careerFit: { score: careerFit, weight: 0.18 },
      aptitude: { score: aptitude, weight: 0.14 },
      communication: { score: communication, weight: 0.14 },
      projectReadiness: { score: projectReadiness, weight: 0.10 },
      learningReadiness: { score: learningReadiness, weight: 0.09 },
      roadmapProgress: { score: roadmapProgress, weight: 0.10 }
    },
    explanation,
    evidenceFactors,
    improvementPriorities
  };
}
