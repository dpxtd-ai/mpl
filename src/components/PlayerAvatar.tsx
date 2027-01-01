import { useEffect, useState } from 'react';
import { User } from 'lucide-react';
import { normalizePhotoUrl } from '../lib/cricketService';

interface PlayerAvatarProps {
  name: string;
  photoUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  dark?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-16 h-16',
};

const ICON_CLASSES: Record<NonNullable<PlayerAvatarProps['size']>, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-4 h-4',
  lg: 'w-7 h-7',
};

export function PlayerAvatar({
  name,
  photoUrl = '',
  size = 'sm',
  className = '',
  dark = false,
}: PlayerAvatarProps) {
  const normalized = normalizePhotoUrl(photoUrl);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [normalized]);

  if (!normalized || failed) {
    return (
      <span
        aria-label={name}
        className={`${SIZE_CLASSES[size]} rounded-sm inline-flex items-center justify-center shrink-0 border ${
          dark
            ? 'bg-white/10 border-white/15 text-[#B8CEC1]'
            : 'bg-[#EEF2EF] border-[#DCE3DE] text-[#4B5B54]'
        } ${className}`}
      >
        <User className={ICON_CLASSES[size]} aria-hidden="true" />
      </span>
    );
  }

  return (
    <img
      src={normalized}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} rounded-sm object-cover shrink-0 border ${
        dark ? 'border-white/20 bg-white/10' : 'border-[#DCE3DE] bg-[#E9EEEA]'
      } ${className}`}
    />
  );
}
