export interface AuthTokens {
  accessToken: string;
  refreshToken: string | null;
  idToken: string | null;
  accessTokenExpiresAt: string;
}

export type SocialProvider = 'google' | 'facebook' | 'apple';
