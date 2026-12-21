import React from 'react';
import {
  LayoutDashboard,
  User,
  FileText,
  Briefcase,
  GitCompare,
  ArrowRightLeft,
  ClipboardCheck,
  Map,
  MessageSquare,
  Compass,
  Activity,
  ShieldCheck,
  ScrollText,
  X
} from 'lucide-react';
import { UserRole } from '../types/index.js';

export type NavItemKey =
  | 'dashboard'
  | 'profile'
  | 'resume'
  | 'careers'
  | 'skill-gap'
  | 'transition'
  | 'knowledge'
  | 'assessments'
  | 'roadmap'
  | 'coach'
  | 'admin'
  | 'system'
  | 'logs';

interface SidebarProps {
  currentTab: NavItemKey;
  onSelectTab: (tab: NavItemKey) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  userRole?: UserRole | null;
}

interface NavGroup {
  heading: string;
  items: Array<{
    key: NavItemKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const USER_NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Overview',
    items: [
      { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { key: 'profile', label: 'My Profile', icon: User },
      { key: 'resume', label: 'Resume Analysis', icon: FileText }
    ]
  },
  {
    heading: 'Career Intelligence',
    items: [
      { key: 'careers', label: 'Career Recommendations', icon: Briefcase },
      { key: 'skill-gap', label: 'Skill Gap Analysis', icon: GitCompare },
      { key: 'transition', label: 'Career Transition', icon: ArrowRightLeft },
      { key: 'knowledge', label: 'Occupational Knowledge Base', icon: Compass }
    ]
  },
  {
    heading: 'Development',
    items: [
      { key: 'assessments', label: 'Assessments', icon: ClipboardCheck },
      { key: 'roadmap', label: 'Learning Roadmap', icon: Map },
      { key: 'coach', label: 'AI Career Assistant', icon: MessageSquare }
    ]
  }
];

const ADMIN_NAV_GROUP: NavGroup = {
  heading: 'Administration',
  items: [
    { key: 'admin', label: 'Admin Governance', icon: ShieldCheck },
    { key: 'system', label: 'System Evaluation', icon: Activity },
    { key: 'logs', label: 'Agent Logs', icon: ScrollText }
  ]
};

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  mobileOpen,
  onCloseMobile,
  userRole
}) => {
  const handleSelect = (key: NavItemKey) => {
    onSelectTab(key);
    onCloseMobile();
  };

  const groups: NavGroup[] =
    userRole === 'ADMIN' ? [...USER_NAV_GROUPS, ADMIN_NAV_GROUP] : USER_NAV_GROUPS;

  const navContent = (
    <div className="flex flex-col h-full bg-[#261912] text-[#FFF0E5] w-64 border-r border-[#684632]">
      <div className="h-16 px-5 border-b border-[#684632] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('dashboard')}
          className="flex items-center gap-2.5 text-left rounded cursor-pointer group"
        >
          <div className="w-8 h-8 rounded-lg bg-[#F47732] group-hover:bg-[#E65D25] transition-colors flex items-center justify-center text-[#20120B] text-xs font-bold tracking-tight shrink-0">
            CQ
          </div>
          <div className="min-w-0">
            <span className="block text-sm font-semibold text-[#FFF0E5] tracking-tight whitespace-nowrap">
              CareerIQ AI
            </span>
            <span className="block text-[11px] text-[#FFAB70] whitespace-nowrap">
              Career Intelligence
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded text-[#B99D89] hover:text-[#FFF0E5] hover:bg-[#593522] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6" aria-label="Primary navigation">
        {groups.map((group) => (
          <div key={group.heading} className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-semibold tracking-[0.07em] uppercase text-[#B99D89]">
              {group.heading}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => handleSelect(item.key)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors text-left cursor-pointer border ${
                    isActive
                      ? 'bg-[#754126] text-[#FFF0E5] font-semibold border-[#F47732]/65'
                      : 'text-[#D8C2B2] hover:text-[#FFF0E5] hover:bg-[#593522] font-medium border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-colors ${
                      isActive
                        ? 'text-[#F47732]'
                        : 'text-[#B99D89] group-hover:text-[#FFAB70]'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="px-5 py-3.5 border-t border-[#684632] text-[11px] text-[#B99D89] shrink-0 flex items-center justify-between">
        <span>{userRole === 'ADMIN' ? 'Governance & Evaluation' : 'Personal Workspace'}</span>
        <span className="w-2 h-2 rounded-full bg-[#F47732]" aria-hidden="true" />
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 sticky top-0 h-screen">
        {navContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#140B07]/75 backdrop-blur-[2px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
};
