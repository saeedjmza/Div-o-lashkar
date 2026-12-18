import React, { useState } from 'react';
import { Shield } from 'lucide-react';
import { getAvatarById } from '../game/avatars';

interface AvatarBadgeProps {
  avatarId?: string | null;
  sizeClass?: string;
  alt?: string;
  className?: string;
}

export const AvatarBadge: React.FC<AvatarBadgeProps> = ({
  avatarId,
  sizeClass = 'w-10 h-10',
  alt,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);
  const avatar = getAvatarById(avatarId);

  return (
    <div
      className={`${sizeClass} rounded-2xl overflow-hidden shrink-0 border border-amber-400/50 shadow-sm flex items-center justify-center ${className}`}
      style={{ backgroundColor: avatar.bgHex }}
    >
      {!failed ? (
        <img
          src={avatar.src}
          alt={alt ?? avatar.label}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover block"
        />
      ) : (
        <Shield className="w-1/2 h-1/2 text-amber-300" aria-hidden="true" />
      )}
    </div>
  );
};
