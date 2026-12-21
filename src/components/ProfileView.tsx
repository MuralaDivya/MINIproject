import React, { useState, useEffect } from 'react';
import {
  AuthUser,
  UserProfile,
  EducationEntry,
  ExperienceEntry,
  ProjectEntry,
  CertificationEntry
} from '../types/index.js';
import {
  Save,
  Plus,
  Trash2,
  RotateCcw,
  UserPlus,
  ShieldCheck,
  AlertTriangle
} from 'lucide-react';
import { InlineNotice, PageMasthead } from './ui/Primitives.js';

interface ProfileViewProps {
  initialProfile: UserProfile;
  authUser?: AuthUser | null;
  onSaveProfile: (updated: UserProfile) => Promise<boolean>;
  onResetProfile: () => Promise<void>;
  onStartFreshProfile: () => Promise<void>;
  onToggleAiConsent?: (consent: boolean) => Promise<boolean>;
  onDeleteAccount?: () => Promise<boolean>;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  initialProfile,
  authUser,
  onSaveProfile,
  onResetProfile,
  onStartFreshProfile,
  onToggleAiConsent,
  onDeleteAccount
}) => {
  const [formData, setFormData] = useState<UserProfile>(initialProfile);
  const [newTechSkill, setNewTechSkill] = useState('');
  const [newSoftSkill, setNewSoftSkill] = useState('');
  const [newCert, setNewCert] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [consentSaving, setConsentSaving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    setFormData(initialProfile);
  }, [initialProfile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setSaveMessage(null);
    const ok = await onSaveProfile({ ...formData, isDemoProfile: false });
    setIsSaving(false);
    if (ok) {
      setSaveMessage('Your profile changes have been saved.');
      setTimeout(() => setSaveMessage(null), 4000);
    }
  };

  const addTechSkill = () => {
    const val = newTechSkill.trim();
    if (val && !formData.technicalSkills.includes(val)) {
      setFormData((prev) => ({ ...prev, technicalSkills: [...prev.technicalSkills, val] }));
      setNewTechSkill('');
    }
  };

  const removeTechSkill = (skill: string) => {
    setFormData((prev) => ({
      ...prev,
      technicalSkills: prev.technicalSkills.filter((s) => s !== skill)
    }));
  };

  const addSoftSkill = () => {
    const val = newSoftSkill.trim();
    if (val && !formData.softSkills.includes(val)) {
      setFormData((prev) => ({ ...prev, softSkills: [...prev.softSkills, val] }));
      setNewSoftSkill('');
    }
  };

  const removeSoftSkill = (skill: string) => {
    setFormData((prev) => ({
      ...prev,
      softSkills: prev.softSkills.filter((s) => s !== skill)
    }));
  };

  const addCertification = () => {
    const val = newCert.trim();
    if (val && !formData.certifications.some((c) => c.name.toLowerCase() === val.toLowerCase())) {
      const entry: CertificationEntry = {
        id: `cert_${Date.now()}`,
        name: val,
        issuer: '',
        year: new Date().getFullYear().toString()
      };
      setFormData((prev) => ({ ...prev, certifications: [...prev.certifications, entry] }));
      setNewCert('');
    }
  };

  const addEducation = () => {
    const entry: EducationEntry = {
      id: `edu_${Date.now()}`,
      degree: '',
      field: '',
      institution: '',
      graduationYear: new Date().getFullYear().toString()
    };
    setFormData((prev) => ({ ...prev, education: [...prev.education, entry] }));
  };

  const updateEducation = (idx: number, field: keyof EducationEntry, value: string) => {
    setFormData((prev) => {
      const next = [...prev.education];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, education: next };
    });
  };

  const removeEducation = (idx: number) => {
    setFormData((prev) => ({
      ...prev,
      education: prev.education.filter((_, i) => i !== idx)
    }));
  };

  const addExperience = () => {
    const entry: ExperienceEntry = {
      id: `exp_${Date.now()}`,
      role: '',
      company: '',
      duration: '',
      description: ''
    };
    setFormData((prev) => ({ ...prev, experience: [...prev.experience, entry] }));
  };

  const updateExperience = (idx: number, field: keyof ExperienceEntry, value: string) => {
    setFormData((prev) => {
      const next = [...prev.experience];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, experience: next };
    });
  };

  const removeExperience = (idx: number) => {
    setFormData((prev) => ({
      ...prev,
      experience: prev.experience.filter((_, i) => i !== idx)
    }));
  };

  const addProject = () => {
    const entry: ProjectEntry = {
      id: `proj_${Date.now()}`,
      title: '',
      description: '',
      technologies: []
    };
    setFormData((prev) => ({ ...prev, projects: [...prev.projects, entry] }));
  };

  const updateProject = (idx: number, field: keyof ProjectEntry, value: any) => {
    setFormData((prev) => {
      const next = [...prev.projects];
      next[idx] = { ...next[idx], [field]: value };
      return { ...prev, projects: next };
    });
  };

  const removeProject = (idx: number) => {
    setFormData((prev) => ({
      ...prev,
      projects: prev.projects.filter((_, i) => i !== idx)
    }));
  };

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-8 max-w-5xl mx-auto space-y-6">
      <PageMasthead
        eyebrow="Candidate Record"
        title="My Career Profile"
        description="Keep your qualifications, experience, and skills current for accurate career matching and skill-gap tracking."
        actions={
          <>
            <button
              type="button"
              onClick={onStartFreshProfile}
              className="ciq-btn-ink px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#F47732]" />
              Clear Profile
            </button>
            <button
              type="button"
              onClick={onResetProfile}
              className="ciq-btn-ink px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#FFAB70]" />
              Load Sample Profile
            </button>
          </>
        }
      />

      {saveMessage && <InlineNotice tone="success">{saveMessage}</InlineNotice>}

      {authUser && (
        <section className="bg-[#593522] border border-[#684632] rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#FFF0E5]">
                <ShieldCheck className="w-4 h-4 text-[#F47732]" />
                <span>Account & Privacy Preferences ({authUser.email})</span>
              </div>
              <p className="text-xs text-[#D8C2B2] leading-relaxed">
                Control whether AI-assisted resume reading and coaching are active. Contact identifiers (email, phone) are removed automatically before AI requests.
              </p>
            </div>
            {onToggleAiConsent && (
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#FFF0E5] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={authUser.piiConsentAi}
                  disabled={consentSaving}
                  onChange={async (e) => {
                    setConsentSaving(true);
                    await onToggleAiConsent(e.target.checked);
                    setConsentSaving(false);
                  }}
                  className="rounded border-[#684632] accent-[#F47732] w-4 h-4"
                />
                AI Assistance Enabled
              </label>
            )}
          </div>

          {onDeleteAccount && (
            <div className="pt-4 border-t border-[#684632] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-[#D8C2B2]">
                Permanently delete your account, saved profile, assessments, and conversation history.
              </div>
              {!confirmDeleteOpen ? (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="px-3 py-1.5 rounded-lg border border-[#FF847C]/45 bg-[#522521] text-[#FF847C] hover:bg-[#6E302B] text-xs font-semibold shrink-0 transition-colors cursor-pointer whitespace-nowrap"
                >
                  Delete Account
                </button>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={async () => {
                      setIsDeleting(true);
                      await onDeleteAccount();
                      setIsDeleting(false);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#D94A4A] hover:bg-[#B83838] text-[#FFF0E5] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    {isDeleting ? 'Deleting...' : 'Confirm Permanent Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(false)}
                    className="ciq-btn-ink px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      <form onSubmit={handleSave} className="space-y-6">
        <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-5">
          <h3 className="text-base font-semibold text-[#FFF0E5] pb-3 border-b border-[#684632]">
            Basic Details
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">Full Name</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Priya Nair"
                className="ciq-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">Email</label>
              <input
                type="email"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                placeholder="you@example.com"
                className="ciq-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">Current Role or Status</label>
              <input
                type="text"
                value={formData.currentCareer}
                onChange={(e) => setFormData({ ...formData, currentCareer: e.target.value })}
                placeholder="e.g. Final Year Student, Retail Associate"
                className="ciq-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">Target Career</label>
              <input
                type="text"
                value={formData.targetCareer}
                onChange={(e) => setFormData({ ...formData, targetCareer: e.target.value })}
                placeholder="e.g. Data Analyst, Software Developer"
                className="ciq-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">Professional Headline</label>
            <input
              type="text"
              value={formData.headline}
              onChange={(e) => setFormData({ ...formData, headline: e.target.value })}
              placeholder="e.g. Computer Science Graduate focusing on Data & Analytics"
              className="ciq-input w-full px-3 py-2 text-sm"
            />
          </div>
        </section>

        <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-6">
          <h3 className="text-base font-semibold text-[#FFF0E5] pb-3 border-b border-[#684632]">
            Skills & Certifications
          </h3>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-[#FFF0E5]">Technical Skills</label>
              <span className="text-xs font-mono ciq-tabular text-[#FFAB70]">
                {formData.technicalSkills.length} listed
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newTechSkill}
                onChange={(e) => setNewTechSkill(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addTechSkill())}
                placeholder="Add a technical skill (e.g. Python, Excel, Accounting)"
                className="ciq-input flex-1 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={addTechSkill}
                className="ciq-btn-secondary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {formData.technicalSkills.map((sk) => (
                <div
                  key={sk}
                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#261912] border border-[#684632] text-xs font-medium text-[#FFF0E5]"
                >
                  <span>{sk}</span>
                  <button
                    type="button"
                    onClick={() => removeTechSkill(sk)}
                    className="text-[#B99D89] hover:text-[#FF847C] cursor-pointer leading-none"
                    aria-label={`Remove ${sk}`}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 pt-4 border-t border-[#684632]">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-[#FFF0E5]">Soft & Workplace Skills</label>
              <span className="text-xs font-mono ciq-tabular text-[#FFAB70]">
                {formData.softSkills.length} listed
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newSoftSkill}
                onChange={(e) => setNewSoftSkill(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addSoftSkill())}
                placeholder="Add a soft skill (e.g. Communication, Team Leadership)"
                className="ciq-input flex-1 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={addSoftSkill}
                className="ciq-btn-secondary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {formData.softSkills.map((sk) => (
                <div
                  key={sk}
                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#261912] border border-[#684632] text-xs font-medium text-[#D8C2B2]"
                >
                  <span>{sk}</span>
                  <button
                    type="button"
                    onClick={() => removeSoftSkill(sk)}
                    className="text-[#B99D89] hover:text-[#FF847C] cursor-pointer leading-none"
                    aria-label={`Remove ${sk}`}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 pt-4 border-t border-[#684632]">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-[#FFF0E5]">Certifications</label>
              <span className="text-xs font-mono ciq-tabular text-[#FFAB70]">
                {formData.certifications.length} listed
              </span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newCert}
                onChange={(e) => setNewCert(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addCertification())}
                placeholder="Add a certification (e.g. Google Data Analytics)"
                className="ciq-input flex-1 px-3 py-2 text-sm"
              />
              <button
                type="button"
                onClick={addCertification}
                className="ciq-btn-secondary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Add
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {formData.certifications.map((cert) => (
                <div
                  key={cert.id}
                  className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#754126] border border-[#F47732]/50 text-xs font-medium text-[#FFF0E5]"
                >
                  <span>{cert.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((p) => ({
                        ...p,
                        certifications: p.certifications.filter((c) => c.id !== cert.id)
                      }))
                    }
                    className="text-[#D8C2B2] hover:text-[#FF847C] cursor-pointer leading-none"
                    aria-label={`Remove ${cert.name}`}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#684632]">
            <h3 className="text-base font-semibold text-[#FFF0E5]">Education</h3>
            <button
              type="button"
              onClick={addEducation}
              className="text-xs font-semibold text-[#F47732] hover:text-[#FFAB70] inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Education
            </button>
          </div>

          {formData.education.length === 0 ? (
            <p className="text-xs text-[#B99D89]">No education entries added yet.</p>
          ) : (
            <div className="divide-y divide-[#684632]">
              {formData.education.map((edu, idx) => (
                <div key={edu.id || idx} className="py-4 first:pt-1 last:pb-1 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-semibold text-[#FFAB70]">Education #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => removeEducation(idx)}
                      className="text-xs text-[#FF847C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="Degree (e.g. Bachelor of Science)"
                      value={edu.degree}
                      onChange={(e) => updateEducation(idx, 'degree', e.target.value)}
                      className="ciq-input px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Field of Study (e.g. Computer Science)"
                      value={edu.field}
                      onChange={(e) => updateEducation(idx, 'field', e.target.value)}
                      className="ciq-input px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Institution"
                      value={edu.institution}
                      onChange={(e) => updateEducation(idx, 'institution', e.target.value)}
                      className="ciq-input px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Graduation Year (e.g. 2025)"
                      value={edu.graduationYear}
                      onChange={(e) => updateEducation(idx, 'graduationYear', e.target.value)}
                      className="ciq-input px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#684632]">
            <h3 className="text-base font-semibold text-[#FFF0E5]">Experience & Internships</h3>
            <button
              type="button"
              onClick={addExperience}
              className="text-xs font-semibold text-[#F47732] hover:text-[#FFAB70] inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Experience
            </button>
          </div>

          {formData.experience.length === 0 ? (
            <p className="text-xs text-[#B99D89]">No experience entries added yet.</p>
          ) : (
            <div className="divide-y divide-[#684632]">
              {formData.experience.map((exp, idx) => (
                <div key={exp.id || idx} className="py-4 first:pt-1 last:pb-1 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-semibold text-[#FFAB70]">Experience #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => removeExperience(idx)}
                      className="text-xs text-[#FF847C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <input
                      type="text"
                      placeholder="Role / Title"
                      value={exp.role}
                      onChange={(e) => updateExperience(idx, 'role', e.target.value)}
                      className="ciq-input px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Organization"
                      value={exp.company}
                      onChange={(e) => updateExperience(idx, 'company', e.target.value)}
                      className="ciq-input px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Duration (e.g. Jun 2024 – Dec 2024)"
                      value={exp.duration}
                      onChange={(e) => updateExperience(idx, 'duration', e.target.value)}
                      className="ciq-input px-3 py-2 text-sm"
                    />
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Key responsibilities and outcomes..."
                    value={exp.description}
                    onChange={(e) => updateExperience(idx, 'description', e.target.value)}
                    className="ciq-input w-full px-3 py-2 text-sm"
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#684632]">
            <h3 className="text-base font-semibold text-[#FFF0E5]">Projects</h3>
            <button
              type="button"
              onClick={addProject}
              className="text-xs font-semibold text-[#F47732] hover:text-[#FFAB70] inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Project
            </button>
          </div>

          {formData.projects.length === 0 ? (
            <p className="text-xs text-[#B99D89]">No projects added yet.</p>
          ) : (
            <div className="divide-y divide-[#684632]">
              {formData.projects.map((proj, idx) => (
                <div key={proj.id || idx} className="py-4 first:pt-1 last:pb-1 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-semibold text-[#FFAB70]">Project #{idx + 1}</span>
                    <button
                      type="button"
                      onClick={() => removeProject(idx)}
                      className="text-xs text-[#FF847C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Remove
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <input
                      type="text"
                      placeholder="Project Title"
                      value={proj.title}
                      onChange={(e) => updateProject(idx, 'title', e.target.value)}
                      className="ciq-input px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Tools used (comma separated)"
                      value={proj.technologies.join(', ')}
                      onChange={(e) =>
                        updateProject(
                          idx,
                          'technologies',
                          e.target.value
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean)
                        )
                      }
                      className="ciq-input px-3 py-2 text-sm"
                    />
                  </div>
                  <textarea
                    rows={2}
                    placeholder="What you built and achieved..."
                    value={proj.description}
                    onChange={(e) => updateProject(idx, 'description', e.target.value)}
                    className="ciq-input w-full px-3 py-2 text-sm"
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isSaving}
            className="ciq-btn-primary px-6 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            {isSaving ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>
    </div>
  );
};
