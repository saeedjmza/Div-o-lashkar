export interface ProfileAvatar {
  id: string;
  label: string;
  src: string;
  bgHex: string;
}

export const PROFILE_AVATARS: ProfileAvatar[] = [
  { id: 'avatar-01', label: 'سرباز لشکر', src: '/avatars/avatar-01.svg', bgHex: '#24160e' },
  { id: 'avatar-02', label: 'فرمانده زواره', src: '/avatars/avatar-02.svg', bgHex: '#153237' },
  { id: 'avatar-03', label: 'دیوِ آتشین', src: '/avatars/avatar-03.svg', bgHex: '#3f1116' },
  { id: 'avatar-04', label: 'چهارایوان', src: '/avatars/avatar-04.svg', bgHex: '#14383b' },
  { id: 'avatar-05', label: 'مناره کهن', src: '/avatars/avatar-05.svg', bgHex: '#2a1c12' },
  { id: 'avatar-06', label: 'بادگیر کویر', src: '/avatars/avatar-06.svg', bgHex: '#362111' },
  { id: 'avatar-07', label: 'تیرانداز دشت', src: '/avatars/avatar-07.svg', bgHex: '#1c2d1e' },
  { id: 'avatar-08', label: 'نگین خورشید', src: '/avatars/avatar-08.svg', bgHex: '#1b2647' },
  { id: 'avatar-09', label: 'دیده‌بان قوچ', src: '/avatars/avatar-09.svg', bgHex: '#3a1d14' },
  { id: 'avatar-10', label: 'شطرنج‌باز کوشک', src: '/avatars/avatar-10.svg', bgHex: '#24160e' },
  { id: 'avatar-11', label: 'فانوس پامنار', src: '/avatars/avatar-11.svg', bgHex: '#1d162b' },
  { id: 'avatar-12', label: 'درفش سامع‌الدین', src: '/avatars/avatar-12.svg', bgHex: '#431419' },
  { id: 'avatar-13', label: 'تاج میران', src: '/avatars/avatar-13.svg', bgHex: '#17284a' },
  { id: 'avatar-14', label: 'حکیم پاستون', src: '/avatars/avatar-14.svg', bgHex: '#163329' },
  { id: 'avatar-15', label: 'حوض فیروزه', src: '/avatars/avatar-15.svg', bgHex: '#133a42' },
];

export const DEFAULT_AVATAR_ID = PROFILE_AVATARS[0].id;

export function getAvatarById(avatarId?: string | null): ProfileAvatar {
  if (!avatarId) return PROFILE_AVATARS[0];
  return PROFILE_AVATARS.find((item) => item.id === avatarId) ?? PROFILE_AVATARS[0];
}
