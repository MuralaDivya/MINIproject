import React, { useState, useEffect, useCallback } from 'react';
import { Sidebar, NavItemKey } from './components/Sidebar.js';
import { Header } from './components/Header.js';
import { DashboardView } from './components/DashboardView.js';
import { ProfileView } from './components/ProfileView.js';
import { CoachView } from './components/CoachView.js';
import { AgentPreviewView } from './components/AgentPreviewView.js';
import { ResumeUploadView } from './components/ResumeUploadView.js';
import { CareerRecommendationsView } from './components/CareerRecommendationsView.js';
import { SkillGapView } from './components/SkillGapView.js';
import { CareerTransitionView } from './components/CareerTransitionView.js';
import { LearningRoadmapView } from './components/LearningRoadmapView.js';
import { AssessmentsHubView } from './components/AssessmentsHubView.js';
import { KnowledgeBaseSearchView } from './components/KnowledgeBaseSearchView.js';
import { AuthView } from './components/AuthView.js';
import { AdminView } from './components/AdminView.js';
import { apiFetch, setAuthToken, setUnauthorizedListener } from './lib/api.js';
import {
  AuthUser,
  UserProfile,
  EmployabilityBreakdown,
  CareerRecommendation,
  LearningRoadmapItem
} from './types/index.js';
import { Loader2, AlertTriangle, RefreshCw } from 'lucide-react';

export default function App() {
  const [currentTab, setCurrentTab] = useState<NavItemKey>('dashboard');
  const [showAuth, setShowAuth] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [hasAdmin, setHasAdmin] = useState(true);
  const [adminPasscodeRequired, setAdminPasscodeRequired] = useState(false);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [selectedGapRole, setSelectedGapRole] = useState<string>('15-2051.01');
  const [selectedRoadmapRole, setSelectedRoadmapRole] = useState<string>('');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [dashboardData, setDashboardData] = useState<{
    profile: UserProfile;
    employability: EmployabilityBreakdown;
    profileCompletionPercentage: number;
    topCareerMatches: CareerRecommendation[];
    missingSkillsPreview: LearningRoadmapItem[];
    learningPlanPreview: LearningRoadmapItem[];
    recentAssessments: any;
    recommendedNextActions: any[];
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const refreshAuthStatus = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/status');
      if (res.ok) {
        const data = await res.json();
        setHasAdmin(Boolean(data.hasAdmin));
        setAdminPasscodeRequired(Boolean(data.adminPasscodeRequired));
        if (data.authenticated && data.user) {
          setAuthUser(data.user);
        } else {
          setAuthUser(null);
        }
      }
    } catch {
      // ignore transient network check errors
    }
  }, []);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const dashRes = await apiFetch('/api/dashboard');
      if (!dashRes.ok) throw new Error(`Unable to load dashboard (status ${dashRes.status})`);
      const data = await dashRes.json();
      setDashboardData(data);
      setProfile(data.profile);
    } catch (err: any) {
      console.error('Failed to load initial data:', err);
      setErrorMsg(err.message || 'Could not connect to the CareerIQ server.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedListener(() => {
      setAuthToken(null);
      setAuthUser(null);
    });
    refreshAuthStatus();
    loadData();
    return () => setUnauthorizedListener(null);
  }, [loadData, refreshAuthStatus]);

  const refreshDashboardSilently = useCallback(async () => {
    try {
      const dashRes = await apiFetch('/api/dashboard');
      if (dashRes.ok) {
        const data = await dashRes.json();
        setDashboardData(data);
        setProfile(data.profile);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const handleSaveProfile = async (updatedProfile: UserProfile): Promise<boolean> => {
    try {
      const res = await apiFetch('/api/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedProfile)
      });
      if (!res.ok) throw new Error('Failed to update profile');
      const json = await res.json();
      setProfile(json.profile);
      await refreshDashboardSilently();
      return true;
    } catch (e) {
      console.error('Error saving profile:', e);
      return false;
    }
  };

  const handleResetProfile = async () => {
    try {
      const res = await apiFetch('/api/profile/reset', { method: 'POST' });
      if (res.ok) {
        await refreshDashboardSilently();
      }
    } catch (e) {
      console.error('Error loading sample profile:', e);
    }
  };

  const handleStartFreshProfile = async () => {
    try {
      const res = await apiFetch('/api/profile/start-fresh', { method: 'POST' });
      if (res.ok) {
        await refreshDashboardSilently();
      }
    } catch (e) {
      console.error('Error clearing profile:', e);
    }
  };

  const handleAuthenticated = async (user: AuthUser) => {
    setAuthUser(user);
    setShowAuth(false);
    setHasAdmin(true);
    await loadData();
  };

  const handleLogout = async () => {
    setAuthToken(null);
    setAuthUser(null);
    if (currentTab === 'admin' || currentTab === 'system' || currentTab === 'logs') {
      setCurrentTab('dashboard');
    }
    await loadData();
  };

  const handleToggleAiConsent = async (consent: boolean): Promise<boolean> => {
    try {
      const res = await apiFetch('/api/privacy/consent', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ piiConsentAi: consent })
      });
      if (!res.ok) return false;
      setAuthUser((prev) => (prev ? { ...prev, piiConsentAi: consent } : null));
      await refreshDashboardSilently();
      return true;
    } catch {
      return false;
    }
  };

  const handleDeleteAccount = async (): Promise<boolean> => {
    try {
      const res = await apiFetch('/api/auth/account', { method: 'DELETE' });
      if (!res.ok) return false;
      setAuthToken(null);
      setAuthUser(null);
      setCurrentTab('dashboard');
      await refreshAuthStatus();
      await loadData();
      return true;
    } catch {
      return false;
    }
  };

  const headerMeta: Record<NavItemKey, { section: string; title: string }> = {
    dashboard: { section: 'Overview', title: 'Dashboard' },
    profile: { section: 'Overview', title: 'My Profile' },
    resume: { section: 'Overview', title: 'Resume Analysis' },
    careers: { section: 'Career Intelligence', title: 'Career Recommendations' },
    'skill-gap': { section: 'Career Intelligence', title: 'Skill Gap Analysis' },
    transition: { section: 'Career Intelligence', title: 'Career Transition' },
    knowledge: { section: 'Career Intelligence', title: 'Occupational Knowledge Base' },
    assessments: { section: 'Development', title: 'Assessments' },
    roadmap: { section: 'Development', title: 'Learning Roadmap' },
    coach: { section: 'Development', title: 'AI Career Assistant' },
    admin: { section: 'Administration', title: 'Admin Governance' },
    system: { section: 'Administration', title: 'System Evaluation' },
    logs: { section: 'Administration', title: 'Agent Logs' }
  };

  const isAdmin = authUser?.role === 'ADMIN';

  return (
    <div className="flex min-h-screen bg-[#302019] text-[#FFF0E5]">
      <Sidebar
        currentTab={currentTab}
        onSelectTab={(tab) => {
          setShowAuth(false);
          setCurrentTab(tab);
        }}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        userRole={authUser?.role || null}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          section={showAuth ? 'Account' : headerMeta[currentTab]?.section || 'Workspace'}
          title={showAuth ? 'Account Authentication' : headerMeta[currentTab]?.title || 'CareerIQ AI'}
          profile={profile}
          authUser={authUser}
          onOpenProfile={() => {
            setShowAuth(false);
            setCurrentTab('profile');
          }}
          onOpenAuth={() => {
            refreshAuthStatus();
            setShowAuth(true);
          }}
          onLogout={handleLogout}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />

        <main className="flex-1 overflow-y-auto">
          {showAuth ? (
            <AuthView
              hasAdmin={hasAdmin}
              adminPasscodeRequired={adminPasscodeRequired}
              onAuthenticated={handleAuthenticated}
              onCancelToGuest={() => setShowAuth(false)}
            />
          ) : isLoading ? (
            <div className="h-96 flex flex-col items-center justify-center gap-3 text-[#D8C2B2]">
              <Loader2 className="w-6 h-6 animate-spin text-[#F47732]" />
              <p className="text-sm font-medium">Loading career workspace...</p>
            </div>
          ) : errorMsg ? (
            <div className="p-8 max-w-md mx-auto text-center space-y-4 mt-12 bg-[#432A20] border border-[#684632] rounded-xl">
              <div className="w-10 h-10 rounded-lg bg-[#522521] border border-[#FF847C]/40 text-[#FF847C] flex items-center justify-center mx-auto">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h2 className="text-base font-semibold text-[#FFF0E5]">Unable to Load Data</h2>
              <p className="text-sm text-[#D8C2B2]">{errorMsg}</p>
              <button
                type="button"
                onClick={loadData}
                className="ciq-btn-primary px-4 py-2 text-sm font-medium rounded-md inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" /> Try Again
              </button>
            </div>
          ) : currentTab === 'admin' && isAdmin ? (
            <AdminView onOpenSystemEvaluation={() => setCurrentTab('system')} />
          ) : (currentTab === 'system' || currentTab === 'logs') && isAdmin ? (
            <AgentPreviewView moduleKey={currentTab} onNavigate={(tab) => setCurrentTab(tab)} />
          ) : currentTab === 'dashboard' && dashboardData ? (
            <DashboardView
              profile={dashboardData.profile}
              employability={dashboardData.employability}
              completionPercentage={dashboardData.profileCompletionPercentage}
              careerMatches={dashboardData.topCareerMatches}
              missingSkillsPreview={dashboardData.missingSkillsPreview}
              learningPlanPreview={dashboardData.learningPlanPreview}
              recentAssessments={dashboardData.recentAssessments}
              recommendedActions={dashboardData.recommendedNextActions}
              onNavigate={(tab) => setCurrentTab(tab)}
              onSelectCareerForGap={(roleCode) => {
                setSelectedGapRole(roleCode);
                setCurrentTab('skill-gap');
              }}
              onStartFreshProfile={handleStartFreshProfile}
            />
          ) : currentTab === 'profile' && profile ? (
            <ProfileView
              initialProfile={profile}
              authUser={authUser}
              onSaveProfile={handleSaveProfile}
              onResetProfile={handleResetProfile}
              onStartFreshProfile={handleStartFreshProfile}
              onToggleAiConsent={authUser ? handleToggleAiConsent : undefined}
              onDeleteAccount={authUser ? handleDeleteAccount : undefined}
            />
          ) : currentTab === 'resume' ? (
            <ResumeUploadView
              currentProfile={profile}
              onProfileUpdated={(updated) => {
                setProfile(updated);
                refreshDashboardSilently();
              }}
              onNavigateToCareers={() => setCurrentTab('careers')}
            />
          ) : currentTab === 'careers' ? (
            <CareerRecommendationsView
              onSelectRoleForGap={(roleCode) => {
                setSelectedGapRole(roleCode);
                setCurrentTab('skill-gap');
              }}
            />
          ) : currentTab === 'skill-gap' ? (
            <SkillGapView
              initialTarget={selectedGapRole || profile?.targetCareer || '15-2051.01'}
              onNavigateToRoadmap={(roleCode) => {
                setSelectedRoadmapRole(roleCode);
                setCurrentTab('roadmap');
              }}
            />
          ) : currentTab === 'transition' ? (
            <CareerTransitionView
              defaultCurrent={profile?.currentCareer || ''}
              defaultTarget={profile?.targetCareer || ''}
              onGoToRoadmap={(roleCode) => {
                setSelectedRoadmapRole(roleCode);
                setCurrentTab('roadmap');
              }}
            />
          ) : currentTab === 'assessments' ? (
            <AssessmentsHubView
              targetCareer={profile?.targetCareer}
              onComplete={refreshDashboardSilently}
            />
          ) : currentTab === 'roadmap' ? (
            <LearningRoadmapView
              targetCareer={selectedRoadmapRole || profile?.targetCareer || ''}
              onProgressUpdated={refreshDashboardSilently}
            />
          ) : currentTab === 'coach' && profile ? (
            <CoachView profile={profile} />
          ) : currentTab === 'knowledge' ? (
            <KnowledgeBaseSearchView />
          ) : (
            <DashboardView
              profile={dashboardData!.profile}
              employability={dashboardData!.employability}
              completionPercentage={dashboardData!.profileCompletionPercentage}
              careerMatches={dashboardData!.topCareerMatches}
              missingSkillsPreview={dashboardData!.missingSkillsPreview}
              learningPlanPreview={dashboardData!.learningPlanPreview}
              recentAssessments={dashboardData!.recentAssessments}
              recommendedActions={dashboardData!.recommendedNextActions}
              onNavigate={(tab) => setCurrentTab(tab)}
              onSelectCareerForGap={(roleCode) => {
                setSelectedGapRole(roleCode);
                setCurrentTab('skill-gap');
              }}
              onStartFreshProfile={handleStartFreshProfile}
            />
          )}
        </main>
      </div>
    </div>
  );
}
