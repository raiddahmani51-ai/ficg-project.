import {
  BadgeCheck,
  Building2,
  Crown,
  Gamepad2,
  Monitor,
  Shield,
  Smartphone,
  Star,
  Tv,
} from 'lucide-react';
import {AccountType, PlatformName} from '../types/ficg';

interface UserBadgesProps {
  isVip?: boolean;
  isSpecialFollower?: boolean;
  isCelebrityVerified?: boolean;
  isCreator?: boolean;
  accountType?: AccountType | string;
  level?: number;
  platforms?: PlatformName[];
  compact?: boolean;
}

function getPlatformStyle(platform: PlatformName): {
  icon: typeof Monitor;
  classes: string;
} {
  switch (platform) {
    case 'PC':
      return {
        icon: Monitor,
        classes:
          'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300',
      };
    case 'Mobile':
      return {
        icon: Smartphone,
        classes:
          'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
      };
    case 'PlayStation':
      return {
        icon: Gamepad2,
        classes:
          'border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300',
      };
    case 'Xbox':
      return {
        icon: Tv,
        classes:
          'border-lime-500/35 bg-lime-500/10 text-lime-700 dark:text-lime-300',
      };
    default:
      return {
        icon: Gamepad2,
        classes:
          'border-purple-500/35 bg-purple-500/10 text-purple-700 dark:text-purple-300',
      };
  }
}

export function VipBadge({compact = false}: {compact?: boolean}) {
  return (
    <span
      title="اشتراك VIP مدفوع مُتحقق منه عبر الخادم (لا يعني توثيق هوية)"
      className={`inline-flex items-center gap-1 rounded-md border border-[#38BDF8]/50 bg-gradient-to-r from-[#38BDF8]/20 via-[#7C3AED]/15 to-[#F59E0B]/20 font-bold text-[#0284C7] dark:text-[#38BDF8] whitespace-nowrap shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'
      }`}
    >
      <BadgeCheck className={`${compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} text-[#38BDF8] fill-[#38BDF8]/20`} />
      <Crown className={`${compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} text-[#F59E0B]`} />
      <span>VIP</span>
    </span>
  );
}

export function CelebrityVerifiedBadge({compact = false}: {compact?: boolean}) {
  return (
    <span title="توثيق رسمي لشخصية عامة أو صانع محتوى معروف" className={`inline-flex items-center gap-1 rounded-md border border-sky-500/45 bg-sky-500/10 font-bold text-sky-700 dark:text-sky-300 whitespace-nowrap shrink-0 ${compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'}`}>
      <BadgeCheck className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      <span>{compact ? 'Verified' : 'Celebrity'}</span>
    </span>
  );
}

export function SpecialFollowerBadge({compact = false}: {compact?: boolean}) {
  return (
    <span
      title="متابع مميز لهذا الحساب بناءً على التفاعل والدعم الحقيقي"
      className={`inline-flex items-center gap-1 rounded-md border border-[#F59E0B]/50 bg-[#F59E0B]/15 font-bold text-[#D97706] dark:text-[#FBBF24] whitespace-nowrap shrink-0 ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'
      }`}
    >
      <Star className={`${compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} fill-current`} />
      <span>متابع مميز</span>
    </span>
  );
}

export function AccountTypeBadge({
  accountType,
  compact = false,
}: {
  accountType?: AccountType | string;
  compact?: boolean;
}) {
  if (accountType === 'business') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/12 font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0 ${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'
        }`}
      >
        <Building2 className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
        <span>Store</span>
      </span>
    );
  }
  if (accountType === 'child') {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/12 font-semibold text-cyan-700 dark:text-cyan-300 whitespace-nowrap shrink-0 ${
          compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'
        }`}
      >
        <Shield className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
        <span>Protected</span>
      </span>
    );
  }
  return null;
}

export function PlatformBadges({
  platforms = [],
  compact = false,
}: {
  platforms?: PlatformName[];
  compact?: boolean;
}) {
  if (!platforms || platforms.length === 0) return null;
  const shown = compact ? platforms.slice(0, 3) : platforms;

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {shown.map((p) => {
        const {icon: Icon, classes} = getPlatformStyle(p);
        return (
          <span
            key={p}
            className={`inline-flex items-center gap-1 rounded-md border font-semibold whitespace-nowrap shrink-0 ${classes} ${
              compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'
            }`}
          >
            <Icon className={compact ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'} />
            <span>{p}</span>
          </span>
        );
      })}
    </span>
  );
}

export function UserBadges({
  isVip = false,
  isSpecialFollower = false,
  isCelebrityVerified = false,
  isCreator = false,
  accountType,
  level,
  platforms = [],
  compact = false,
}: UserBadgesProps) {
  if (!isVip && !isSpecialFollower && !isCelebrityVerified && !isCreator && !accountType && !level && platforms.length === 0) {
    return null;
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {isVip && <VipBadge compact={compact} />}
      {isCreator && <span title="صانع محتوى نشط في FICG" className={`inline-flex items-center gap-1 rounded-md border border-fuchsia-500/40 bg-fuchsia-500/10 font-bold text-fuchsia-700 dark:text-fuchsia-300 whitespace-nowrap shrink-0 ${compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'}`}><Star className={compact ? 'h-2.5 w-2.5 fill-current' : 'h-3.5 w-3.5 fill-current'} /><span>Creator</span></span>}
      {isSpecialFollower && <SpecialFollowerBadge compact={compact} />}
      {isCelebrityVerified && <CelebrityVerifiedBadge compact={compact} />}
      {accountType && accountType !== 'personal' && (
        <AccountTypeBadge accountType={accountType} compact={compact} />
      )}
      {level && level > 1 ? (
        <span className="inline-flex items-center rounded-md border border-[#9333EA]/35 bg-[#7C3AED]/12 px-1.5 py-0.5 text-[10px] font-bold text-[#7C3AED] dark:text-[#C4B5FD]">
          Lv.{level}
        </span>
      ) : null}
      <PlatformBadges platforms={platforms} compact={compact} />
    </span>
  );
}
