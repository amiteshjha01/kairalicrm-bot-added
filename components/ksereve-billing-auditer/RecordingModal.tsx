import React, { useEffect } from 'react';
import { X, Play, Music } from 'lucide-react';

interface RecordingModalProps {
  isOpen: boolean;
  onClose: () => void;
  taskId: string;
  callStartTime: string;
  recordingUrl: string;
}

export const RecordingModal: React.FC<RecordingModalProps> = ({
  isOpen,
  onClose,
  taskId,
  callStartTime,
  recordingUrl,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm transition-opacity"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden transform scale-100 transition-transform duration-200">
        {/* Top Gradient Header Bar */}
        <div className="bg-gradient-to-r from-teal-600 to-indigo-700 p-4 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Music className="w-5 h-5" />
            <div>
              <h3 className="font-bold text-sm">Call Recording</h3>
              <p className="text-[10px] text-white/80">{taskId}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 hover:bg-white/20 rounded-lg text-white/90 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body content */}
        <div className="p-6">
          <div className="mb-4 text-center">
            <span className="inline-block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
              Call Start Time
            </span>
            <p className="text-sm font-semibold text-slate-800">{callStartTime}</p>
          </div>

          <div className="bg-slate-50 border border-slate-100 rounded-xl p-4 flex flex-col items-center justify-center shadow-inner">
            {/* Visualizer Mock or Audio Player */}
            <div className="w-12 h-12 rounded-full bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600 mb-4 animate-pulse">
              <Play className="w-6 h-6 fill-current" />
            </div>

            <audio
              src={recordingUrl}
              controls
              autoPlay
              className="w-full focus:outline-none"
            >
              Your browser does not support the audio element.
            </audio>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
          >
            Close Player
          </button>
        </div>
      </div>
    </div>
  );
};
