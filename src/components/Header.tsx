import React from 'react';
import { AuthUser, UserProfile } from '../types/index.js';
import { Menu, User, LogIn, LogOut, ShieldCheck } from 'lucide-react';

interface HeaderProps {
  section?: string;
  title: string;
  profile: UserProfile | null;
  authUser: AuthUser | null;
  onOpenProfile: () => void;
  onOpenAuth: () => void;
  onLogout: () => void;
  onOpenMobileNav: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  section,
  title,
  profile,
  authUser,
  onOpenProfile,
  onOpenAuth,
  onLogout,
  onOpenMobileNav
}) => {
  const displayName = authUser?.name || profile?.name?.trim() || 'Guest Workspace';

  return (
    <header className="h-16 px-4 sm:px-8 border-b border-[#684632] bg-[#432A20] flex items-center justify-between gap-4 sticky top-0 lg:static z-30 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-1 rounded-md text-[#D8C2B2] hover:text-[#FFF0E5] hover:bg-[#593522] shrink-0 cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0">
          {section && (
            <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#B99D89] leading-none mb-1 whitespace-nowrap">
              <span>CareerIQ AI</span>
              <span aria-hidden="true">/</span>
              <span className="text-[#FFAB70] font-medium">{section}</span>
            </div>
          )}
          <h1 className="text-base sm:text-[17px] font-semibold text-[#FFF0E5] tracking-tight truncate leading-tight">
            {title}
          </h1>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {authUser ? (
          <>
            <span
              className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold tracking-wide whitespace-nowrap shrink-0 border ${
                authUser.role === 'ADMIN'
                  ? 'bg-[#F47732] border-[#F47732] text-[#20120B]'
                  : 'bg-[#754126] border-[#F47732]/40 text-[#FFAB70]'
              }`}
            >
              {authUser.role === 'ADMIN' && <ShieldCheck className="w-3 h-3" />}
              {authUser.role}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="ciq-btn-secondary px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-[#FFAB70]" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onOpenAuth}
            className="ciq-btn-primary px-3.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign In</span>
          </button>
        )}

        {profile && (
          <button
            type="button"
            onClick={onOpenProfile}
            className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg border border-[#684632] bg-[#593522] hover:bg-[#65402B] hover:border-[#F47732]/60 transition-colors text-left cursor-pointer shrink-0"
          >
            <div className="w-7 h-7 rounded-md bg-[#F47732] text-[#20120B] flex items-center justify-center text-xs font-bold shrink-0">
              {displayName ? displayName.charAt(0).toUpperCase() : <User className="w-3.5 h-3.5" />}
            </div>
            <div className="hidden sm:block max-w-[160px]">
              <div className="text-xs font-semibold text-[#FFF0E5] truncate">
                {displayName}
                {profile.isDemoProfile && !authUser ? ' · Sample' : ''}
              </div>
              <div className="text-[11px] text-[#D8C2B2] truncate">
                {profile.targetCareer?.trim() || 'Set target career'}
              </div>
            </div>
          </button>
        )}
      </div>
    </header>
  );
};
