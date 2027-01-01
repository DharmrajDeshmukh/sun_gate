import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { isSharedMode } from './supabaseClient';
import { clearStoredStudent, getStoredStudent, saveStoredStudent } from './studentStorage';
import { supabaseService } from './supabaseService';
import { offlineDb } from './offlineDb';
import { StudentIdentityModal } from '../components/StudentIdentityModal';
import type { UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  isSharedMode: boolean;
  setStudent: (displayName: string, regNo: string) => Promise<UserProfile>;
  clearStudent: () => void;
  openIdentityModal: () => void;
  requireStudent: (action: (student: UserProfile) => void) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(() => getStoredStudent());
  const [modalOpen, setModalOpen] = useState(false);
  const pendingActionRef = useRef<((student: UserProfile) => void) | null>(null);

  const setStudent = useCallback(async (displayName: string, regNo: string): Promise<UserProfile> => {
    const saved = saveStoredStudent(displayName, regNo);
    await offlineDb.putCachedStudent(saved);
    if (isSharedMode) {
      try {
        await supabaseService.upsertStudent(saved);
      } catch {
        // Offline-first: student already cached & queued in sync_queue
      }
    }
    setUser(saved);
    return saved;
  }, []);

  const clearStudent = useCallback(() => {
    clearStoredStudent();
    setUser(null);
  }, []);

  const openIdentityModal = useCallback(() => {
    pendingActionRef.current = null;
    setModalOpen(true);
  }, []);

  const requireStudent = useCallback(
    (action: (student: UserProfile) => void) => {
      const current = getStoredStudent() || user;
      if (current) {
        if (!user) setUser(current);
        action(current);
        return;
      }
      pendingActionRef.current = action;
      setModalOpen(true);
    },
    [user],
  );

  const handleModalSubmit = async (displayName: string, regNo: string) => {
    const saved = await setStudent(displayName, regNo);
    setModalOpen(false);
    const cb = pendingActionRef.current;
    pendingActionRef.current = null;
    if (cb) cb(saved);
  };

  const handleModalClose = () => {
    pendingActionRef.current = null;
    setModalOpen(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isSharedMode,
        setStudent,
        clearStudent,
        openIdentityModal,
        requireStudent,
      }}
    >
      {children}
      <StudentIdentityModal
        open={modalOpen}
        initialStudent={user}
        title={user ? 'Switch Student' : 'Enter Your Student Details'}
        onClose={handleModalClose}
        onSubmit={handleModalSubmit}
      />
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
