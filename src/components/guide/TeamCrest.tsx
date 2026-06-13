import React, { useState } from 'react';
import Image from 'next/image';
import { getTeamLogo, getTeamInitials } from '../../services/teamLogos';

interface TeamCrestProps {
  teamName: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_CLASSES = {
  sm: 'w-7 h-7',
  md: 'w-11 h-11',
  lg: 'w-14 h-14',
  xl: 'w-20 h-20',
};

const TEXT_SIZES = {
  sm: 'text-[8px]',
  md: 'text-xs',
  lg: 'text-sm',
  xl: 'text-lg',
};

/**
 * Team crest with graceful initials fallback. Shared across the guide,
 * hero and player header so badges look identical everywhere.
 */
const TeamCrest: React.FC<TeamCrestProps> = ({ teamName, size = 'md' }) => {
  const [imgError, setImgError] = useState(false);
  const logoUrl = getTeamLogo(teamName);

  if (logoUrl && !imgError) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} relative rounded-full overflow-hidden bg-white/5 flex-shrink-0 ring-1 ring-white/10`}
      >
        <Image
          src={logoUrl}
          alt={teamName}
          fill
          className="object-contain p-1"
          onError={() => setImgError(true)}
          unoptimized
        />
      </div>
    );
  }

  return (
    <div
      className={`${SIZE_CLASSES[size]} rounded-full bg-gradient-to-br from-white/10 to-white/5 flex items-center justify-center flex-shrink-0 ring-1 ring-white/10`}
    >
      <span className={`${TEXT_SIZES[size]} font-semibold text-white/60`}>
        {getTeamInitials(teamName)}
      </span>
    </div>
  );
};

export default TeamCrest;
