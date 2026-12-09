import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import firebaseSdk, { auth, db } from '../firebase';
import type { User, AuthContextType } from '../types';
import { UserRole, VerificationStatus } from '../types';

// Admin email - only this email can access admin features
const ADMIN_EMAIL = 'nabstertsr@gmail.com';

const AuthContext = createContext<AuthContextType | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged(async (authUser: any) => {
      if (authUser) {
        const idToken = await authUser.getIdToken();
        setToken(idToken);
        const userDoc = await db.collection('users').doc(authUser.uid).get();
        if (userDoc.exists) {
          const userData = { id: authUser.uid, ...userDoc.data() } as User;

          // Auto-identify admin flag for the designated admin email in state
          if (authUser.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
            userData.isAdmin = true;
          }

          setUser(userData);
        } else {
          auth.signOut();
          setUser(null);
          setToken(null);
        }
      } else {
        setUser(null);
        setToken(null);
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const login = useCallback(async (email: string, password: string, role: UserRole): Promise<void> => {
    try {
      const { user: authUser } = await auth.signInWithEmailAndPassword(email, password);
      const userDoc = await db.collection('users').doc(authUser.uid).get();
      if (userDoc.exists) {
        const userData = userDoc.data() as User;

        // Admin role: only allowed for the designated admin email
        if (role === UserRole.ADMIN) {
          if (email.toLowerCase() !== ADMIN_EMAIL) {
            await auth.signOut();
            throw new Error('Admin access is restricted.');
          }
          // Locally mark as admin for the designated admin email
          if (email.toLowerCase() === ADMIN_EMAIL.toLowerCase()) {
            userData.isAdmin = true;
          }
          return; // onAuthStateChanged will set the user
        }

        // The account's stored role is authoritative. The picker on the login
        // screen is only a convenience, so a mismatch simply signs the user in
        // with the role they registered with (e.g. a requester account choosing
        // the marshal tab). Admin access stays restricted to the admin email.
        // (userData is read by onAuthStateChanged, which sets the real user.)

        // onAuthStateChanged listener handles setting user state
        return;
      } else {
        await auth.signOut();
        throw new Error('User data not found. Please register first.');
      }
    } catch (error: any) {
      const raw = String(error?.message || '');
      let message = 'Failed to log in. Please check your credentials.';

      if (
        error.code === 'auth/user-not-found' ||
        error.code === 'auth/wrong-password' ||
        error.code === 'auth/invalid-credential' ||
        error.code === 'auth/invalid-login-credentials' ||
        /INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND/i.test(raw)
      ) {
        message = 'Invalid email or password.';
      } else if (/INVALID_EMAIL/i.test(raw)) {
        message = 'That email address does not look right.';
      } else if (error.code === 'auth/too-many-requests' || /TOO_MANY_ATTEMPTS/i.test(raw)) {
        message = 'Too many failed attempts. Please try again later.';
      } else if (/auth\/network-request-failed|Failed to fetch|NetworkError/i.test(raw)) {
        message = 'No internet connection. Please check your network.';
      } else if (raw && !raw.trim().startsWith('{')) {
        message = raw;
      }
      throw new Error(message);
    }
  }, []);

  const register = useCallback(async (userData: Omit<User, 'id' | 'balance'> & { password?: string }): Promise<void> => {
    if (!userData.password) {
      throw new Error("Password is required for registration.");
    }
    try {
      const { user: authUser } = await auth.createUserWithEmailAndPassword(userData.email, userData.password);

      const isAdminEmail = userData.email.toLowerCase() === ADMIN_EMAIL;

      const userToStore: any = {
        id: authUser.uid,
        name: userData.name,
        surname: userData.surname,
        cellphone: userData.cellphone,
        email: userData.email,
        idNumber: userData.idNumber,
        role: userData.role,
        balance: 0,
        verificationStatus: userData.role === UserRole.MARSHAL ? VerificationStatus.PENDING : VerificationStatus.VERIFIED,
        isAdmin: isAdminEmail,
      };

      if (userData.location) {
        userToStore.location = userData.location;
      }

      await db.collection('users').doc(authUser.uid).set(userToStore);

      // Send email verification
      await authUser.sendEmailVerification();

      await auth.signOut();
    } catch (error: any) {
      let message = 'Failed to register.';
      if (error.code === 'auth/email-already-in-use') {
        message = 'An account with this email already exists.';
      } else if (error.code === 'auth/weak-password') {
        message = 'Password is too weak. Use at least 6 characters.';
      } else if (error.message) {
        message = error.message;
      }
      throw new Error(message);
    }
  }, []);

  const logout = useCallback(async () => {
    await auth.signOut();
    setUser(null);
  }, []);

  const signInWithGoogle = useCallback(async (role: UserRole = UserRole.REQUESTER): Promise<void> => {
    try {
      const provider = new firebaseSdk.auth.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      const { user: authUser } = await auth.signInWithPopup(provider);
      const email = String(authUser.email || '').toLowerCase();
      const isAdminEmail = email === ADMIN_EMAIL.toLowerCase();

      const userRef = db.collection('users').doc(authUser.uid);
      const userDoc = await userRef.get();

      if (!userDoc.exists) {
        const displayName = String(authUser.displayName || '').trim();
        const [firstName, ...rest] = displayName.split(' ').filter(Boolean);

        await userRef.set({
          name: firstName || 'User',
          surname: rest.join(' ') || '',
          email: authUser.email || '',
          phone: authUser.phoneNumber || '',
          role: isAdminEmail ? UserRole.ADMIN : role,
          idNumber: '',
          rating: 0,
          balance: 0,
          verified: false,
          tasks: 0,
          favorites: [],
          isAdmin: isAdminEmail,
          photoURL: authUser.photoURL || null,
          createdAt: new Date().toISOString(),
        });
      }

      // onAuthStateChanged picks up the session and loads the profile.
    } catch (error: any) {
      const code = String(error?.code || '');
      let message = 'Google sign-in failed. Please try again.';

      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        message = 'Google sign-in was cancelled.';
      } else if (code === 'auth/popup-blocked') {
        message = 'Your browser blocked the Google popup. Allow popups for this site and try again.';
      } else if (code === 'auth/unauthorized-domain') {
        message = 'This domain is not authorised for Google sign-in yet.';
      } else if (code === 'auth/account-exists-with-different-credential') {
        message = 'That email already has an account. Sign in with your password instead.';
      } else if (code === 'auth/operation-not-allowed') {
        message = 'Google sign-in is not enabled for this project.';
      } else if (error?.message && !String(error.message).trim().startsWith('{')) {
        message = String(error.message);
      }

      throw new Error(message);
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {    try {
      await auth.sendPasswordResetEmail(email);
    } catch (error: any) {
      let message = 'Failed to send password reset email.';
      if (error.code === 'auth/user-not-found') {
        message = 'No account found with this email.';
      } else if (error.message) {
        message = error.message;
      }
      throw new Error(message);
    }
  }, []);

  const updateUser = useCallback(async (updatedUser: User) => {
    if (!user) return;
    try {
      const { id, ...dataToUpdate } = updatedUser;
      const userRef = db.collection('users').doc(id);
      await userRef.update(dataToUpdate);
      setUser(updatedUser);
    } catch (error) {
      console.error("Error updating user: ", error);
      throw new Error("Could not update profile.");
    }
  }, [user]);

  const updateUserLocation = useCallback(async (location: { lat: number; lng: number }) => {
    if (!user) return;
    try {
      const userRef = db.collection('users').doc(user.id);
      await userRef.update({ location });
    } catch (error) {
      console.error("Error updating user location: ", error);
    }
  }, [user]);

  const value = {
    isAuthenticated: !!user,
    user,
    token,
    loading,
    login,
    signInWithGoogle,
    register,
    resetPassword,
    logout,
    updateUser,
    updateUserLocation,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
