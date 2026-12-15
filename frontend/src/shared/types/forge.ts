export interface ForgeUser {
  _id: string;
  name: string;
  email: string;
  role: 'student' | 'admin';
  college?: string;
  skills: string[];
  bio?: string;
  ledProjectsCount: number;
  teamProjectsCount: number;
  isLeadOrAdmin: boolean;
  reputation?: number;
}
