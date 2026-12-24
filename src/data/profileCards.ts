import type { ProfileCardKind } from '../core/types/profile';

/** What each kind of card on the profile page is called. */
export const CARD_TITLES: Record<ProfileCardKind, string> = {
  stats: 'Stats',
  showcase: 'Splash gallery',
  bio: 'About me',
  bonds: 'Closest companions',
  activity: 'Activity',
};
