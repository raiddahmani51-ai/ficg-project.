import {useEffect, useState} from 'react';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
export type AvatarRingState = 'none' | 'unseen' | 'seen' | 'vip' | 'neon';

interface AvatarBadgeProps {
  displayName: string;
  avatarUrl?: string | null;
  avatarColor?: string;
  size?: AvatarSize;
  ringState?: AvatarRingState;
  isOnline?: boolean;
  onClick?: () => void;
  className?: string;
  alt?: string;
}

const SIZE_MAP: Record<AvatarSize, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-[11px]',
  md: 'h-10 w-10 text-xs',
  lg: 'h-14 w-14 text-sm',
  xl: 'h-16 w-16 text-lg',
  '2xl': 'h-24 w-24 text-2xl',
};

const DOT_SIZE_MAP: Record<AvatarSize, string> = {
  xs: 'h-2 w-2 border',
  sm: 'h-2.5 w-2.5 border-2',
  md: 'h-3 w-3 border-2',
  lg: 'h-3.5 w-3.5 border-2',
  xl: 'h-4 w-4 border-2',
  '2xl': 'h-5 w-5 border-2',
};

const RING_CLASS_MAP: Record<AvatarRingState, string> = {
  none: '',
  unseen:
    'p-[2.5px] bg-gradient-to-tr from-[#9333EA] via-[#EC4899] to-[#F59E0B] shadow-[0_0_16px_rgba(236,72,153,0.65)]',
  seen: 'p-[2px] bg-slate-300 dark:bg-white/20',
  vip: 'p-[2.5px] bg-gradient-to-tr from-[#F59E0B] via-[#EC4899] to-[#9333EA] shadow-[0_0_22px_rgba(245,158,11,0.55)]',
  neon: 'p-[3px] bg-gradient-to-tr from-[#7C3AED] via-[#A855F7] to-[#EC4899] shadow-[0_0_26px_rgba(236,72,153,0.7)]',
};

export function AvatarBadge({
  displayName,
  avatarUrl,
  avatarColor = '#7C3AED',
  size = 'md',
  ringState = 'none',
  isOnline,
  onClick,
  className = '',
  alt,
}: AvatarBadgeProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const cleanUrl = (avatarUrl || '').trim();
  const showImage = Boolean(cleanUrl) && !imgError;
  const initials = (displayName || 'FG').trim().slice(0, 2).toUpperCase();

  const innerContent = (
    <div
      className={`relative flex h-full w-full items-center justify-center overflow-hidden rounded-full font-bold text-white select-none ${
        ringState !== 'none' ? 'border-2 border-white dark:border-black' : ''
      }`}
      style={{backgroundColor: avatarColor || '#7C3AED'}}
    >
      {showImage ? (
        <img
          src={cleanUrl}
          alt={alt || displayName}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );

  const wrapperClasses = `relative inline-flex shrink-0 items-center justify-center rounded-full ${
    SIZE_MAP[size]
  } ${RING_CLASS_MAP[ringState]} ${onClick ? 'cursor-pointer' : ''} ${className}`;

  const body = (
    <>
      {innerContent}
      {typeof isOnline === 'boolean' && (
        <span
          aria-hidden="true"
          className={`absolute bottom-0 end-0 rounded-full border-white dark:border-black ${
            DOT_SIZE_MAP[size]
          } ${isOnline ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.8)]' : 'bg-slate-400 dark:bg-zinc-600'}`}
        />
      )}
    </>
  );

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={wrapperClasses}>
        {body}
      </button>
    );
  }

  return <div className={wrapperClasses}>{body}</div>;
}
