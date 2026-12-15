export type TokenType = 'access' | 'refresh';

export interface JwtPayload {
  user_id: number;
  userName: string;
  email: string | null;
  tv: number;
  typ: TokenType;
  iat?: number;
  exp?: number;
}

export interface AuthUser {
  id: number;
  email: string | null;
  full_name: string;
  role_id: number | null;
  role_code: string | null;
  permissions: string[];
  clearance: number;
}
