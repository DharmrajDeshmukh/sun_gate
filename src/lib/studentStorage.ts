import type { UserProfile } from '../types';
import { isSharedMode } from './supabaseClient';

export const STUDENT_STORAGE_KEY = 'sun_gate_student';
const AVATAR_COLORS = ['#2a6bb5', '#0f766e', '#7c3aed', '#b45309', '#be123c', '#1d4ed8', '#15803d', '#9333ea'];

export function normalizeRegNo(raw: string): string {
  return String(raw || '').trim().toUpperCase();
}

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function getStoredStudent(): UserProfile | null {
  try {
    const raw = localStorage.getItem(STUDENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const displayName = String(parsed.display_name || parsed.displayName || '').trim();
    const regNo = normalizeRegNo(parsed.reg_no || parsed.regNo || '');
    if (!displayName || !regNo) return null;
    return {
      displayName,
      regNo,
      avatarColor: String(parsed.avatar_color || parsed.avatarColor || pickAvatarColor(regNo)),
      isLocal: !isSharedMode,
    };
  } catch {
    return null;
  }
}

export function saveStoredStudent(displayName: string, regNo: string, avatarColor?: string): UserProfile {
  const cleanName = displayName.trim();
  const cleanReg = normalizeRegNo(regNo);
  const color = avatarColor || pickAvatarColor(cleanReg);
  const payload = {
    display_name: cleanName,
    reg_no: cleanReg,
    avatar_color: color,
  };
  try {
    localStorage.setItem(STUDENT_STORAGE_KEY, JSON.stringify(payload));
    localStorage.setItem('sun_gate_candidate_name', cleanName);
  } catch {
    // ignore storage quota errors
  }
  return {
    displayName: cleanName,
    regNo: cleanReg,
    avatarColor: color,
    isLocal: !isSharedMode,
  };
}

export function clearStoredStudent(): void {
  try {
    localStorage.removeItem(STUDENT_STORAGE_KEY);
  } catch {
    // ignore
  }
}
