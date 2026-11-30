import React, { useCallback, useEffect, useRef, useState } from 'react';

interface StudioIntroOverlayProps {
  onComplete: () => void;
}

declare global {
  interface Window {
    __studioBootFinished?: boolean;
  }
}

const STUDIO_INTRO_SRC = '/assets/aistudio/metrix_studio_intro__4__fee5fa3a.mp4';
const FADE_OUT_MS = 480;
const MAX_PLAYBACK_TIMEOUT_MS = 9500;
const MAX_BUFFER_WAIT_MS = 4500;

export const StudioIntroOverlay: React.FC<StudioIntroOverlayProps> = ({ onComplete }) => {
  const fallbackVideoRef = useRef<HTMLVideoElement | null>(null);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const [usingBootOverlay] = useState<boolean>(() => {
    if (typeof document === 'undefined') return false;
    return Boolean(
      document.getElementById('studio-boot-overlay') &&
        document.getElementById('studio-boot-video')
    );
  });

  const [phase, setPhase] = useState<'loading' | 'playing' | 'fading'>(() => {
    if (typeof document === 'undefined') return 'loading';
    const bootVideo = document.getElementById('studio-boot-video') as HTMLVideoElement | null;
    if (bootVideo && (!bootVideo.paused || bootVideo.readyState >= 2)) {
      return 'playing';
    }
    return 'loading';
  });
  const [showSkipHint, setShowSkipHint] = useState(false);

  const triggerExit = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    setPhase('fading');

    const bootOverlay = document.getElementById('studio-boot-overlay');
    const bootVideo = document.getElementById('studio-boot-video') as HTMLVideoElement | null;
    if (bootVideo && !bootVideo.paused) {
      bootVideo.pause();
    }
    if (bootOverlay) {
      bootOverlay.style.opacity = '0';
      bootOverlay.style.pointerEvents = 'none';
    }

    const fallbackVideo = fallbackVideoRef.current;
    if (fallbackVideo && !fallbackVideo.paused) {
      fallbackVideo.pause();
    }

    window.setTimeout(() => {
      if (bootOverlay && bootOverlay.parentNode) {
        bootOverlay.parentNode.removeChild(bootOverlay);
      }
      onCompleteRef.current();
    }, FADE_OUT_MS);
  }, []);

  // Hand off seamlessly from the HTML boot studio video without restarting playback
  useEffect(() => {
    if (!usingBootOverlay) return;

    if (window.__studioBootFinished) {
      triggerExit();
      return;
    }

    const bootVideo = document.getElementById('studio-boot-video') as HTMLVideoElement | null;
    if (!bootVideo) {
      triggerExit();
      return;
    }

    const markPlaying = () => {
      if (!completedRef.current) {
        setPhase(prev => (prev === 'loading' ? 'playing' : prev));
      }
    };

    const handleEnded = () => triggerExit();
    const handleError = () => triggerExit();

    bootVideo.addEventListener('playing', markPlaying);
    bootVideo.addEventListener('canplay', markPlaying);
    bootVideo.addEventListener('loadeddata', markPlaying);
    bootVideo.addEventListener('ended', handleEnded);
    bootVideo.addEventListener('error', handleError);

    if (bootVideo.ended) {
      triggerExit();
    } else if (!bootVideo.paused || bootVideo.readyState >= 2) {
      markPlaying();
      if (bootVideo.paused) {
        const playPromise = bootVideo.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => triggerExit());
        }
      }
    } else {
      const playPromise = bootVideo.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {});
      }
    }

    return () => {
      bootVideo.removeEventListener('playing', markPlaying);
      bootVideo.removeEventListener('canplay', markPlaying);
      bootVideo.removeEventListener('loadeddata', markPlaying);
      bootVideo.removeEventListener('ended', handleEnded);
      bootVideo.removeEventListener('error', handleError);
    };
  }, [usingBootOverlay, triggerExit]);

  // Fallback self-contained playback if mounted without the HTML boot overlay
  useEffect(() => {
    if (usingBootOverlay) return;
    const video = fallbackVideoRef.current;
    if (!video) return;

    const playNow = () => {
      if (completedRef.current) return;
      setPhase('playing');
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => triggerExit());
      }
    };

    if (video.readyState >= 2) {
      playNow();
    } else {
      video.addEventListener('canplay', playNow, { once: true });
      return () => video.removeEventListener('canplay', playNow);
    }
  }, [usingBootOverlay, triggerExit]);

  // Subtle Skip hint appears shortly after playback begins
  useEffect(() => {
    if (phase !== 'playing') return;
    const hintTimer = window.setTimeout(() => setShowSkipHint(true), 750);
    const hardTimeout = window.setTimeout(() => triggerExit(), MAX_PLAYBACK_TIMEOUT_MS);
    return () => {
      window.clearTimeout(hintTimer);
      window.clearTimeout(hardTimeout);
    };
  }, [phase, triggerExit]);

  // Safety timeout if video fails to buffer on constrained environments
  useEffect(() => {
    if (phase !== 'loading') return;
    const bufferFailsafe = window.setTimeout(() => {
      triggerExit();
    }, MAX_BUFFER_WAIT_MS);
    return () => window.clearTimeout(bufferFailsafe);
  }, [phase, triggerExit]);

  // Allow Escape / Space / Enter to skip intro
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [triggerExit]);

  return (
    <div
      data-testid="studio-intro-overlay"
      data-intro-phase={phase}
      className={`fixed inset-0 z-[101] flex items-center justify-center overflow-hidden select-none transition-opacity duration-500 ease-out ${
        usingBootOverlay ? 'bg-transparent' : 'bg-[#030207]'
      } ${phase === 'fading' ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
    >
      {!usingBootOverlay && (
        <video
          ref={fallbackVideoRef}
          data-testid="studio-intro-video"
          src={STUDIO_INTRO_SRC}
          autoPlay
          muted
          playsInline
          preload="auto"
          onPlaying={() => setPhase('playing')}
          onEnded={triggerExit}
          onError={triggerExit}
          className="w-full h-full object-contain pointer-events-none"
        />
      )}

      <button
        type="button"
        data-testid="skip-intro-btn"
        onClick={triggerExit}
        className={`absolute bottom-5 right-6 z-10 px-3.5 py-1.5 rounded border border-slate-700/60 bg-slate-950/60 hover:bg-slate-900/90 hover:border-sky-400/60 text-[11px] font-mono font-bold tracking-widest text-slate-300 hover:text-white transition-all duration-300 cursor-pointer ${
          showSkipHint && phase === 'playing'
            ? 'opacity-70 hover:opacity-100 translate-y-0'
            : 'opacity-0 translate-y-1 pointer-events-none'
        }`}
      >
        SKIP INTRO · ESC
      </button>
    </div>
  );
};
