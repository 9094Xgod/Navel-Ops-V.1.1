import React from 'react';
import { Pause, Play, RotateCcw, Home } from 'lucide-react';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  onResume,
  onRestart,
  onReturnTitle,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 select-none font-mono">
      <div className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-lg shadow-2xl p-6 text-center">
        <div className="inline-flex p-3 bg-slate-800 border border-slate-700 rounded-full text-sky-400 mb-3">
          <Pause className="w-6 h-6" />
        </div>

        <div className="text-xs text-sky-400 font-bold uppercase tracking-widest mb-1">
          OPERATIONS SUSPENDED
        </div>
        <h2 className="text-2xl font-black text-white tracking-tight uppercase mb-6">
          TACTICAL PAUSE
        </h2>

        <div className="flex flex-col space-y-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 bg-sky-500 hover:bg-sky-400 active:scale-95 text-slate-950 font-bold text-xs uppercase tracking-wider rounded transition-all flex items-center justify-center space-x-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>RESUME MISSION [P / ESC]</span>
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs uppercase tracking-wider rounded transition-colors flex items-center justify-center space-x-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>RESTART SORTIE</span>
          </button>

          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full py-2.5 bg-slate-950 hover:bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 font-bold text-xs uppercase tracking-wider rounded transition-colors flex items-center justify-center space-x-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>RETURN TO MENU</span>
          </button>
        </div>
      </div>
    </div>
  );
};
