export type Role = 'editor' | 'viewer';

export interface Session {
  username: string;
  role: Role;
  /** Token para el Admin API. Se mantiene solo en memoria (nunca en localStorage). */
  accessToken: string | null;
  expiresAt: number;
}

export const canEdit = (session: Session | null): boolean => session?.role === 'editor';
