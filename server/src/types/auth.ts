export type UserRole = 'super_admin' | 'business_owner';
export type UserStatus = 'active' | 'suspended';

export interface ActorContext {
  userId: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
  businessId?: string;
}

export interface SafeUserResponse {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  mustChangePassword: boolean;
  businessId?: string;
}
