import React, { useState } from 'react';
import { Download, Monitor, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { PUBLIC_SHARED_APP_URL } from '../game/multiplayerTypes';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, isElectron, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || isElectron) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        data-testid="install-app-btn"
        onClick={handleClick}
        title="Install Desktop / Windows App"
        className="min-h-[44px] flex items-center space-x-1.5 px-2.5 sm:px-3 py-1.5 bg-sky-950/70 hover:bg-sky-900/80 border border-sky-500/50 rounded text-sky-300 text-xs font-mono transition-colors cursor-pointer whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5 shrink-0 text-sky-400" />
        <span className="hidden sm:inline">{isInstallable ? 'INSTALL APP' : 'DESKTOP APP'}</span>
        <span className="sm:hidden">APP</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Desktop & Mobile App Installation"
        >
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl p-5 shadow-2xl space-y-4 text-left">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-sky-400 font-mono text-sm font-bold uppercase tracking-wider">
                <Monitor className="w-4 h-4" />
                <span>{isIOS ? 'Install on iPhone / iPad' : 'Windows Desktop App'}</span>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close installation guide"
                className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2 text-xs text-slate-300 leading-relaxed">
                <li>
                  <strong className="text-white">1.</strong> Tap the <strong className="text-sky-300">Share</strong> button in Safari&apos;s toolbar.
                </li>
                <li>
                  <strong className="text-white">2.</strong> Scroll down and tap <strong className="text-sky-300">Add to Home Screen</strong>.
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
                <div>
                  <div className="font-mono font-bold text-emerald-400 uppercase mb-1">
                    Option 1 · Instant Windows App (No Extra Downloads)
                  </div>
                  <ol className="space-y-1 text-slate-300">
                    <li>
                      <strong className="text-white">1.</strong> Open{' '}
                      <span className="font-mono text-sky-300 break-all">{PUBLIC_SHARED_APP_URL}</span>{' '}
                      in <strong className="text-white">Microsoft Edge</strong> or{' '}
                      <strong className="text-white">Google Chrome</strong>.
                    </li>
                    <li>
                      <strong className="text-white">2.</strong> Click the <strong className="text-white">Install app</strong> icon in the right side of the address bar (or menu → <strong className="text-white">Apps → Install NavalOps.io</strong>).
                    </li>
                    <li>
                      <strong className="text-white">3.</strong> Launches as a standalone Windows Desktop app with its own taskbar/desktop icon and live multiplayer.
                    </li>
                  </ol>
                </div>

                <div className="border-t border-slate-800 pt-3">
                  <div className="font-mono font-bold text-sky-400 uppercase mb-1">
                    Option 2 · Standalone Windows .exe Builder
                  </div>
                  <p className="text-slate-300">
                    Download this project ZIP, install <strong className="text-white">Node.js LTS</strong> (exact installer URL in <span className="font-mono text-amber-300">WINDOWS_DOWNLOAD_REQUIREMENTS.txt</span>), and double-click <span className="font-mono text-sky-300">build_windows_exe.bat</span> to output <span className="font-mono text-white">Setup\NavalOps.io-Setup-1.1.0.exe</span> and <span className="font-mono text-white">App\NavalOps.io.exe</span>.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-mono font-bold text-xs uppercase tracking-wider rounded cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};
