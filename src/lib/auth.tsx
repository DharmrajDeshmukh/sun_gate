import React, { createContext, useContext, useEffect, useState } from 'react';
import { isSharedMode, supabase } from './supabaseClient';
import type { UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  isSharedMode: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const LOCAL_USER: UserProfile = {
  id: 'local',
  email: 'local@sun_gate',
  displayName: localStorage.getItem('sun_gate_candidate_name') || 'Candidate',
  avatarColor: '#2a6bb5',
  isLocal: true,
};

const AVATAR_COLORS = ['#2a6bb5', '#0f766e', '#7c3aed', '#b45309', '#be123c', '#1d4ed8', '#15803d', '#9333ea'];

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(isSharedMode ? null : LOCAL_USER);
  const [loading, setLoading] = useState(isSharedMode);

  useEffect(() => {
    if (!isSharedMode || !supabase) {
      setUser({
        ...LOCAL_USER,
        displayName: localStorage.getItem('sun_gate_candidate_name') || 'Candidate',
      });
      setLoading(false);
      return;
    }

    let mounted = true;
    const loadProfile = async (authUser: any) => {
      if (!authUser) {
        if (mounted) setUser(null);
        return;
      }
      const { data: prof } = await supabase
        .from('profiles')
        .select('display_name, avatar_color')
        .eq('id', authUser.id)
        .maybeSingle();

      const displayName =
        prof?.display_name ||
        authUser.user_metadata?.display_name ||
        String(authUser.email || 'Member').split('@')[0];
      localStorage.setItem('sun_gate_candidate_name', displayName);

      if (mounted) {
        setUser({
          id: authUser.id,
          email: authUser.email || '',
          displayName,
          avatarColor: prof?.avatar_color || authUser.user_metadata?.avatar_color || '#2a6bb5',
          isLocal: false,
        });
      }
    };

    supabase.auth.getSession().then(async ({ data }) => {
      await loadProfile(data.session?.user ?? null);
      if (mounted) setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      loadProfile(session?.user ?? null);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    if (!supabase) throw new Error('Shared mode not enabled.');
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) throw new Error(error.message);
  };

  const signUp = async (email: string, password: string, displayName: string): Promise<string | null> => {
    if (!supabase) throw new Error('Shared mode not enabled.');
    const color = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: { display_name: displayName.trim(), avatar_color: color },
      },
    });
    if (error) throw new Error(error.message);
    if (!data.session) {
      return 'Account created! Please check your email to confirm your signup, then sign in.';
    }
    return null;
  };

  const signOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, isSharedMode, signIn, signUp, signOut }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
