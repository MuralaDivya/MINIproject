import { z } from 'zod';

const educationSchema = z.object({
  id: z.string().max(80),
  degree: z.string().max(150),
  field: z.string().max(150),
  institution: z.string().max(200),
  graduationYear: z.string().max(30),
  gpa: z.string().max(40).optional().default('')
});

const experienceSchema = z.object({
  id: z.string().max(80),
  role: z.string().max(150),
  company: z.string().max(150),
  duration: z.string().max(100),
  description: z.string().max(2000)
});

const projectSchema = z.object({
  id: z.string().max(80),
  title: z.string().max(180),
  description: z.string().max(2000),
  technologies: z.array(z.string().max(80)).max(30),
  url: z.string().max(300).optional().default('')
});

const certificationSchema = z.object({
  id: z.string().max(80),
  name: z.string().max(200),
  issuer: z.string().max(150),
  year: z.string().max(30)
});

export const profileUpdateSchema = z.object({
  id: z.string().max(80).optional(),
  name: z.string().max(120).optional(),
  email: z.string().max(160).optional(),
  headline: z.string().max(250).optional(),
  persona: z.enum(['fresh_graduate', 'mid_career_professional', 'career_switcher']).optional(),
  currentCareer: z.string().max(160).optional(),
  targetCareer: z.string().max(160).optional(),
  technicalSkills: z.array(z.string().max(100)).max(120).optional(),
  softSkills: z.array(z.string().max(100)).max(60).optional(),
  education: z.array(educationSchema).max(20).optional(),
  experience: z.array(experienceSchema).max(30).optional(),
  projects: z.array(projectSchema).max(30).optional(),
  certifications: z.array(certificationSchema).max(30).optional(),
  domains: z.array(z.string().max(100)).max(40).optional(),
  interests: z.array(z.string().max(100)).max(40).optional(),
  isDemoProfile: z.boolean().optional(),
  piiConsentAi: z.boolean().optional()
});

export const resumePasteSchema = z.object({
  resumeText: z.string().min(50, 'Please provide at least 50 characters of resume text.').max(100000),
  preview: z.boolean().optional().default(true)
});

export const roadmapProgressSchema = z.object({
  skillName: z.string().min(1).max(150),
  completed: z.boolean()
});

export const mcqSubmissionSchema = z.object({
  answers: z.record(z.string().max(60), z.number().int().min(0).max(10)).default({}),
  timeSpentSeconds: z.number().min(0).max(14400).default(0),
  domain: z.string().max(80).optional(),
  questionIds: z.array(z.string().max(60)).max(50).optional()
});

export const communicationAnalyzeSchema = z.object({
  transcript: z.string().min(20, 'Please provide at least 20 characters so we can evaluate your response.').max(15000),
  durationSeconds: z.number().min(1).max(3600).optional(),
  promptId: z.string().min(1).max(80).default('comm_star_01'),
  inputMode: z.enum(['voice', 'typed']).default('typed')
});

export const advisorPromptSchema = z.object({
  prompt: z.string().min(1, 'Please enter a question for the Career Assistant.').max(2000),
  topic: z.string().max(80).optional(),
  history: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string().max(4000)
  })).max(20).optional()
});

export const whatIfSchema = z.object({
  targetOccupationCode: z.string().min(1).max(80),
  addedSkills: z.array(z.string().min(1).max(100)).min(1).max(15)
});

export const authRegisterSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(120),
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  piiConsentAi: z.boolean().optional().default(false)
});

export const authLoginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(160),
  password: z.string().min(1, 'Password is required.').max(128)
});

export const adminBootstrapSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
  passcode: z.string().max(128).optional()
});

export const consentSchema = z.object({
  piiConsentAi: z.boolean()
});
