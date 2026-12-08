export enum UserRole {
  REQUESTER = 'requester',
  MARSHAL = 'marshal',
  ADMIN = 'admin',
}

export enum TaskStatus {
  OPEN = 'Open',
  IN_PROGRESS = 'In Progress',
  COMPLETED = 'Completed',
}

export enum PaymentMethod {
  PREPAID = 'Pre-Paid',
  ON_THE_SPOT = 'On the Spot',
}

export enum VerificationStatus {
  PENDING = 'pending',
  VERIFIED = 'verified',
  REJECTED = 'rejected',
}

export interface User {
  id: string;
  name: string;
  surname: string;
  cellphone: string;
  email: string;
  idNumber: string;
  role: UserRole;
  location?: { lat: number; lng: number };
  idDocumentUrl?: string;
  bankDetailsUrl?: string;
  bankName?: string;
  accountNumber?: string;
  balance: number;
  averageRating?: number;
  ratingCount?: number;
  verificationStatus?: VerificationStatus;
  verifiedAt?: number;
  isAdmin?: boolean;
}

export interface Task {
  id: string;
  requesterId: string;
  marshalId?: string;
  title: string;
  description: string;
  location: {
    address: string;
    lat: number;
    lng: number;
  };
  fee: number;
  appCommission?: number;
  totalFee?: number;
  vatRate?: number;
  duration: number; // in hours
  createdAt: number; // timestamp
  status: TaskStatus;
  paymentMethod: PaymentMethod;
  isPaid?: boolean;
  requesterRated?: boolean;
  marshalRated?: boolean;
  handoverVerified?: boolean;
  handoverAt?: number;
}

export interface ChatMessage {
  id: string;
  taskId: string;
  senderId: string;
  text: string;
  timestamp: number;
}

export interface Rating {
  id: string;
  taskId: string;
  ratedUserId: string;
  ratedByUserId: string;
  rating: number; // 1-5
  comment?: string;
  createdAt: number;
}

export interface AuthContextType {
  isAuthenticated: boolean;
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string, role: UserRole) => Promise<void>;
  signInWithGoogle: (role?: UserRole) => Promise<void>;
  register: (userData: Omit<User, 'id' | 'balance'> & { password?: string }) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  logout: () => void;
  updateUser: (updatedUser: User) => void;
  updateUserLocation: (location: { lat: number; lng: number }) => Promise<void>;
}

export interface TaskContextType {
  tasks: Task[];
  openTasks: Task[];
  addTask: (task: Omit<Task, 'id' | 'createdAt' | 'status' | 'requesterId' | 'paymentMethod' | 'isPaid'>, paymentMethod: PaymentMethod, isPaid?: boolean) => Promise<Task>;
  acceptTask: (taskId: string) => Promise<void>;
  completeTask: (taskId: string) => Promise<void>;
  deleteTask: (taskId: string) => Promise<void>;
  addRating: (taskId: string, ratedUserId: string, rating: number, comment?: string) => Promise<void>;
  getTasksByRequester: (requesterId: string) => Task[];
  getTasksByMarshal: (marshalId: string) => Task[];
}

export interface LocationTrackingContextType {
  isTracking: boolean;
}
