import React from 'react';

interface StatusBadgeProps {
  type: 'mismatch' | 'aiCategory' | 'confidence' | 'auditStatus';
  value: string | number;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({ type, value }) => {
  if (type === 'mismatch') {
    const isMatch = value === 'Match';
    return (
      <span
        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border ${
          isMatch
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-rose-50 text-rose-700 border-rose-200'
        }`}
      >
        <span className={`w-1.5 h-1.5 rounded-full ${isMatch ? 'bg-emerald-500' : 'bg-rose-500'}`} />
        {value}
      </span>
    );
  }

  if (type === 'confidence') {
    const num = Number(value);
    let classes = 'bg-rose-50 text-rose-700 border-rose-200';
    let dotClass = 'bg-rose-500';
    if (num >= 80) {
      classes = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      dotClass = 'bg-emerald-500';
    } else if (num >= 50) {
      classes = 'bg-amber-50 text-amber-700 border-amber-200';
      dotClass = 'bg-amber-500';
    }

    return (
      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-bold border ${classes}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
        {num}%
      </span>
    );
  }

  if (type === 'auditStatus') {
    const status = String(value);
    let classes = 'bg-slate-100 text-slate-700 border-slate-300';
    let dotClass = 'bg-slate-500';

    if (status === 'Approved') {
      classes = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      dotClass = 'bg-emerald-500';
    } else if (status === 'Pending') {
      classes = 'bg-amber-50 text-amber-700 border-amber-200';
      dotClass = 'bg-amber-500';
    } else if (status === 'Reviewed') {
      classes = 'bg-blue-50 text-blue-700 border-blue-200';
      dotClass = 'bg-blue-500';
    } else if (status === 'Flagged') {
      classes = 'bg-rose-50 text-rose-700 border-rose-200';
      dotClass = 'bg-rose-500';
    }

    return (
      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold border uppercase tracking-wider ${classes}`}>
        <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
        {status}
      </span>
    );
  }

  // aiCategory or general
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200">
      {value}
    </span>
  );
};
