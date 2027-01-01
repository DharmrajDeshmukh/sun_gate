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
    <div className="fixed inset-0 z-[80] bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-xl shadow-xl border border-slate-200 max-w-sm w-[94vw] max-h-[85dvh] flex flex-col overflow-hidden">
        <div className="bg-white px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-slate-100 text-[#1e3a5f] flex items-center justify-center shrink-0">
              <UserCheck className="w-4 h-4" />
            </span>
            <h2 className="font-semibold text-base text-slate-900 truncate">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="p-5 overflow-y-auto space-y-4">
            <p className="text-xs leading-relaxed text-slate-500">
              No password needed — your Name and Registration No keep your personal analytics private and track your rank on leaderboards.
            </p>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Your Name <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                autoFocus
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="e.g., Dharmraj Deshmukh"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 transition"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Registration No <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={regNo}
                onChange={(e) => setRegNo(e.target.value.toUpperCase())}
                placeholder="e.g., 2024BIT001"
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-sm font-mono uppercase text-slate-900 placeholder:text-slate-400 transition"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                Automatically normalized to uppercase so <code className="font-mono text-slate-700">2024bit001</code> matches <code className="font-mono text-slate-700">2024BIT001</code>.
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs">
                {error}
              </div>
            )}
          </div>

          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-[#1e3a5f] hover:bg-[#162d4b] text-white text-sm font-medium transition disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Continue'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
