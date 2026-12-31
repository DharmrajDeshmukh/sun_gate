import React, { useEffect, useState } from 'react';
import { UserCheck, X } from 'lucide-react';
import type { UserProfile } from '../types';
import { normalizeRegNo } from '../lib/studentStorage';

interface StudentIdentityModalProps {
  open: boolean;
  initialStudent?: UserProfile | null;
  title?: string;
  onClose: () => void;
  onSubmit: (displayName: string, regNo: string) => Promise<void>;
}

export const StudentIdentityModal: React.FC<StudentIdentityModalProps> = ({
  open,
  initialStudent = null,
  title = 'Enter Your Student Details',
  onClose,
  onSubmit,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [regNo, setRegNo] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDisplayName(initialStudent?.displayName || '');
      setRegNo(initialStudent?.regNo || '');
      setError(null);
    }
  }, [open, initialStudent]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    const cleanReg = normalizeRegNo(regNo);
    if (!cleanName) {
      setError('Please enter your name.');
      return;
    }
    if (!cleanReg) {
      setError('Please enter your registration number.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSubmit(cleanName, cleanReg);
    } catch (err: any) {
      setError(err.message || 'Could not save student details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/60 backdrop-blur-[1px] flex items-center justify-center p-2 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-[94vw] max-h-[90dvh] overflow-y-auto">
        <div className="bg-[#1e3a5f] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-sm">
            <UserCheck className="w-4 h-4 text-amber-300" />
            <span>{title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/15"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <p className="text-xs text-slate-600">
            No password needed — your Name and Registration No keep your personal analytics private and track your rank on leaderboards.
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Your Name <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g., Dharmraj Deshmukh"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2a6bb5]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Registration No <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              required
              value={regNo}
              onChange={(e) => setRegNo(e.target.value.toUpperCase())}
              placeholder="e.g., 2024BIT001"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#2a6bb5]"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              Automatically normalized to uppercase so <code className="font-mono">2024bit001</code> matches <code className="font-mono">2024BIT001</code>.
            </p>
          </div>

          {error && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-bold disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Continue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
