export type Role = "USER" | "ADMIN";

export interface School { id: string; name: string; }
export interface User {
  id: string;
  email: string;
  name?: string;
  role: Role;
  schoolId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Promotion {
  id: string;
  title: string;
  description?: string;
  points: number;
  schoolId?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  perUserCap?: number | null;
  createdAt: string;
  updatedAt: string;
}