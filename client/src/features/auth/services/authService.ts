import type { AuthResponse, UserProfile } from '../../../types';
import { apiRequest } from '../../../services/api';

export const authService = {
  login(email: string, password: string) {
    return apiRequest<AuthResponse>('/api/v2/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
  },

  getMe() {
    return apiRequest<{ user: UserProfile }>('/api/v2/auth/me', {
      method: 'GET',
      timeoutMs: 8000,
    });
  },

  logout() {
    return apiRequest<{ message: string }>('/api/v2/auth/logout', {
      method: 'POST',
    });
  },

  changePassword(currentPassword: string, newPassword: string) {
    return apiRequest<{ message: string; reauthenticationRequired?: boolean }>(
      '/api/v2/auth/password',
      {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword }),
      }
    );
  },
};
