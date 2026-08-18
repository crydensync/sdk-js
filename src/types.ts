export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

export interface SignUpResult {
  user_id: string;
  email: string;
}

export interface Session {
  id: string;
  ip: string;
  user_agent: string;
  created_at: string;
}
