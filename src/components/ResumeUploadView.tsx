import React, { useState, useRef } from 'react';
import {
  UploadCloud,
  FileText,
  CheckCircle2,
  Loader2,
  ArrowRight,
  Trash2,
  Plus,
  ShieldCheck
} from 'lucide-react';
import { UserProfile } from '../types/index.js';
import { apiFetch } from '../lib/api.js';
import { InlineNotice, PageMasthead } from './ui/Primitives.js';

interface ResumeUploadViewProps {
  currentProfile: UserProfile | null;
  onProfileUpdated: (updated: UserProfile) => void;
  onNavigateToCareers: () => void;
}

export const ResumeUploadView: React.FC<ResumeUploadViewProps> = ({
  currentProfile,
  onProfileUpdated,
  onNavigateToCareers
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [rawText, setRawText] = useState('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [draft, setDraft] = useState<UserProfile | null>(null);
  const [extractionMethod, setExtractionMethod] = useState<string | null>(null);
  const [piiRedactedBeforeAi, setPiiRedactedBeforeAi] = useState(false);
  const [newSkillInput, setNewSkillInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setErrorMsg(null);
    }
  };

  const handleExtract = async () => {
    if (!selectedFile && rawText.trim().length < 50) {
      setErrorMsg('Please choose a PDF/DOCX/TXT resume or paste your resume text (at least 50 characters).');
      return;
    }

    setIsExtracting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      let res: Response;
      if (selectedFile) {
        const formData = new FormData();
        formData.append('resume', selectedFile);
        formData.append('preview', 'true');
        res = await apiFetch('/api/resume/upload?preview=true', {
          method: 'POST',
          body: formData
        });
      } else {
        res = await apiFetch('/api/resume/paste', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ resumeText: rawText.trim(), preview: true })
        });
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || data.details || 'Extraction failed');
      }

      const ext = data.extracted || {};
      setExtractionMethod(ext.extractionMethod || null);
      setPiiRedactedBeforeAi(Boolean(ext.piiRedactedBeforeAi));
      setDraft({
        id: currentProfile?.id || 'default_user',
        name: ext.name || currentProfile?.name || '',
        email: ext.email || currentProfile?.email || '',
        headline: ext.headline || currentProfile?.headline || '',
        persona: currentProfile?.persona || 'fresh_graduate',
        currentCareer: currentProfile?.currentCareer || '',
        targetCareer: currentProfile?.targetCareer || '',
        technicalSkills: ext.technicalSkills || [],
        softSkills: ext.softSkills || [],
        certifications: ext.certifications || [],
        education: ext.education || [],
        experience: ext.experience || [],
        projects: ext.projects || [],
        domains: ext.domains || currentProfile?.domains || [],
        interests: ext.interests || currentProfile?.interests || [],
        isDemoProfile: false,
        updatedAt: new Date().toISOString()
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not extract information from this resume.');
    } finally {
      setIsExtracting(false);
    }
  };

  const handleSaveToProfile = async () => {
    if (!draft) return;
    setIsSaving(true);
    setErrorMsg(null);

    try {
      const res = await apiFetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft)
      });
      if (!res.ok) throw new Error('Failed to save profile.');
      const data = await res.json();
      onProfileUpdated(data.profile);
      setSuccessMsg('Saved to your profile. Your career matches and skill gaps are now updated.');
    } catch (err: any) {
      setErrorMsg(err.message || 'Error saving extracted profile.');
    } finally {
      setIsSaving(false);
    }
  };

  const addSkill = () => {
    const val = newSkillInput.trim();
    if (!val || !draft) return;
    if (!draft.technicalSkills.includes(val)) {
      setDraft({ ...draft, technicalSkills: [...draft.technicalSkills, val] });
    }
    setNewSkillInput('');
  };

  const removeSkill = (sk: string) => {
    if (!draft) return;
    setDraft({ ...draft, technicalSkills: draft.technicalSkills.filter((s) => s !== sk) });
  };

  return (
    <div className="px-4 sm:px-8 lg:px-10 py-8 max-w-5xl mx-auto space-y-6">
      <PageMasthead
        eyebrow="Step 1 · Document Extraction"
        title="Upload Your Resume"
        description="Upload a PDF, DOCX, or TXT resume—or paste the text below—to organize your skills, education, and experience for review before saving."
      />

      <section className="bg-[#432A20] border border-[#684632] rounded-xl p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div
            onClick={() => fileInputRef.current?.click()}
            className="border border-dashed border-[#875C42] hover:border-[#F47732] rounded-xl p-6 text-center cursor-pointer transition-colors flex flex-col items-center justify-center gap-2.5 bg-[#261912]/80 hover:bg-[#593522]/40"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.docx,.txt"
              onChange={handleFileChange}
              className="hidden"
            />
            <div className="w-11 h-11 rounded-lg bg-[#754126] border border-[#F47732]/50 text-[#FFAB70] flex items-center justify-center">
              <UploadCloud className="w-5 h-5" />
            </div>
            {selectedFile ? (
              <div>
                <div className="text-sm font-semibold text-[#FFF0E5]">{selectedFile.name}</div>
                <div className="text-xs text-[#F47732] font-mono ciq-tabular mt-0.5">
                  {(selectedFile.size / 1024).toFixed(1)} KB · Ready to extract
                </div>
              </div>
            ) : (
              <div>
                <div className="text-sm font-semibold text-[#FFF0E5]">Choose a file</div>
                <div className="text-xs text-[#B99D89] mt-0.5">PDF, DOCX, or TXT (up to 5 MB)</div>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#FFF0E5]">Or paste resume text</label>
            <textarea
              rows={5}
              placeholder="Paste your skills, experience, education, or projects here..."
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              className="ciq-input w-full p-3 text-xs leading-relaxed"
            />
          </div>
        </div>

        {errorMsg && <InlineNotice tone="error">{errorMsg}</InlineNotice>}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-4 border-t border-[#684632]">
          <div className="flex items-center gap-2 text-xs text-[#D8C2B2]">
            <ShieldCheck className="w-4 h-4 text-[#F47732] shrink-0" />
            <span>Personal contact details are stripped automatically during processing.</span>
          </div>
          <button
            type="button"
            onClick={handleExtract}
            disabled={isExtracting}
            className="ciq-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shrink-0 whitespace-nowrap"
          >
            {isExtracting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Reading Resume...
              </>
            ) : (
              <>
                <FileText className="w-4 h-4" />
                Extract Information
              </>
            )}
          </button>
        </div>
      </section>

      {draft && (
        <section className="bg-[#593522] border border-[#684632] rounded-xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#684632]">
            <div>
              <div className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#FFAB70]">
                Step 2 · Verification Draft
              </div>
              <h3 className="text-lg font-semibold text-[#FFF0E5] mt-0.5">
                Review & Edit Extracted Draft
              </h3>
              <p className="text-xs text-[#D8C2B2] mt-0.5">
                Confirm your details before saving to your profile.
                {extractionMethod
                  ? ` (${extractionMethod === 'gemini' ? 'AI-assisted extraction' : 'Standard text extraction'})`
                  : ''}
              </p>
            </div>
            {piiRedactedBeforeAi && (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4FD19B] shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Private details stripped before processing</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">Full Name</label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="ciq-input w-full px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">Target Role</label>
              <input
                type="text"
                value={draft.targetCareer}
                onChange={(e) => setDraft({ ...draft, targetCareer: e.target.value })}
                placeholder="e.g. Data Analyst"
                className="ciq-input w-full px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-3 border-t border-[#684632]">
            <label className="block text-xs font-semibold text-[#FFF0E5]">
              Extracted Technical Skills ({draft.technicalSkills.length})
            </label>
            <div className="flex flex-wrap gap-2">
              {draft.technicalSkills.map((skill) => (
                <div
                  key={skill}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#261912] border border-[#684632] text-xs font-medium text-[#FFF0E5]"
                >
                  <span>{skill}</span>
                  <button
                    type="button"
                    onClick={() => removeSkill(skill)}
                    className="text-[#B99D89] hover:text-[#FF847C] cursor-pointer"
                    aria-label={`Remove ${skill}`}
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-1 max-w-md">
              <input
                type="text"
                placeholder="Add another skill..."
                value={newSkillInput}
                onChange={(e) => setNewSkillInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill();
                  }
                }}
                className="ciq-input flex-1 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={addSkill}
                className="ciq-btn-ink px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#F47732]" /> Add
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-[#684632] text-xs">
            <div className="space-y-2">
              <div className="font-semibold text-[#FFAB70]">Education ({draft.education.length})</div>
              {draft.education.length === 0 ? (
                <p className="text-[#B99D89]">No education entries detected.</p>
              ) : (
                <ul className="divide-y divide-[#684632]">
                  {draft.education.map((e, i) => (
                    <li key={i} className="py-2 first:pt-0">
                      <div className="font-semibold text-[#FFF0E5]">
                        {e.degree} {e.field ? `in ${e.field}` : ''}
                      </div>
                      <div className="text-[#D8C2B2]">
                        {e.institution} {e.graduationYear ? `· ${e.graduationYear}` : ''}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="space-y-2">
              <div className="font-semibold text-[#FFAB70]">Experience ({draft.experience.length})</div>
              {draft.experience.length === 0 ? (
                <p className="text-[#B99D89]">No work experience detected.</p>
              ) : (
                <ul className="divide-y divide-[#684632]">
                  {draft.experience.map((e, i) => (
                    <li key={i} className="py-2 first:pt-0">
                      <div className="font-semibold text-[#FFF0E5]">{e.role}</div>
                      <div className="text-[#D8C2B2]">
                        {e.company} {e.duration ? `· ${e.duration}` : ''}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {successMsg && (
            <InlineNotice
              tone="success"
              action={
                <button
                  type="button"
                  onClick={onNavigateToCareers}
                  className="text-xs font-semibold text-[#E8FFF5] hover:text-[#FFAB70] hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  View Career Matches <ArrowRight className="w-3.5 h-3.5" />
                </button>
              }
            >
              {successMsg}
            </InlineNotice>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t border-[#684632]">
            <button
              type="button"
              onClick={handleSaveToProfile}
              disabled={isSaving}
              className="ciq-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
              Save to My Profile
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
