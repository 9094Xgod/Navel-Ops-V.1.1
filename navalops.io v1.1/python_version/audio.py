"""
Procedural Naval Audio Synthesizer (Python Edition)
Generates crisp, zero-asset WAV sound effects in memory using standard library wave/struct/math
and plays them via pygame.mixer when running interactively with audio hardware.
"""

import io
import math
import random
import struct
import wave
from typing import Any, Dict, Optional


class NavalSoundManager:
    def __init__(self) -> None:
        self.enabled: bool = True
        self.music_enabled: bool = True
        self.mixer_ready: bool = False
        self._pygame: Any = None
        self._sounds: Dict[str, Any] = {}
        self._bgm_channel: Any = None
        self._bgm_sound: Any = None

    def init_audio(self) -> bool:
        if self.mixer_ready:
            return True
        try:
            import pygame

            if not pygame.mixer.get_init():
                pygame.mixer.init(frequency=22050, size=-16, channels=1, buffer=512)
            self._pygame = pygame
            self.mixer_ready = True
            self._build_sounds()
            return True
        except Exception:
            self.mixer_ready = False
            return False

    def _make_wav_bytes(self, samples: list[float], sample_rate: int = 22050) -> bytes:
        buf = io.BytesIO()
        with wave.open(buf, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            packed = bytearray()
            for s in samples:
                val = max(-1.0, min(1.0, s))
                packed += struct.pack("<h", int(val * 32767))
            wf.writeframes(bytes(packed))
        return buf.getvalue()

    def _build_sounds(self) -> None:
        if not self.mixer_ready or self._pygame is None:
            return
        sr = 22050

        # Cannon shot (low punch + noise)
        cannon_samples = []
        for i in range(int(sr * 0.25)):
            t = i / sr
            env = math.exp(-t * 14)
            freq = 160 * math.exp(-t * 8) + 45
            tone = math.sin(2 * math.pi * freq * t) * 0.6
            noise = (random.random() * 2 - 1) * 0.4 * math.exp(-t * 20)
            cannon_samples.append((tone + noise) * env * 0.7)
        self._sounds["cannon"] = self._pygame.mixer.Sound(
            io.BytesIO(self._make_wav_bytes(cannon_samples, sr))
        )

        # CIWS rapid tick
        ciws_samples = []
        for i in range(int(sr * 0.06)):
            t = i / sr
            env = math.exp(-t * 45)
            tone = math.sin(2 * math.pi * 620 * t) * 0.4 + (random.random() * 2 - 1) * 0.3
            ciws_samples.append(tone * env * 0.4)
        self._sounds["ciws"] = self._pygame.mixer.Sound(
            io.BytesIO(self._make_wav_bytes(ciws_samples, sr))
        )

        # Torpedo launch pneumatic whoosh
        torp_samples = []
        for i in range(int(sr * 0.35)):
            t = i / sr
            env = math.exp(-t * 6)
            tone = math.sin(2 * math.pi * (280 - t * 220) * t) * 0.4 + (random.random() * 2 - 1) * 0.35
            torp_samples.append(tone * env * 0.55)
        self._sounds["torpedo"] = self._pygame.mixer.Sound(
            io.BytesIO(self._make_wav_bytes(torp_samples, sr))
        )

        # Missile rocket whoosh
        missile_samples = []
        for i in range(int(sr * 0.45)):
            t = i / sr
            env = math.sin(min(1.0, t / 0.08) * math.pi / 2) * math.exp(-max(0.0, t - 0.08) * 5)
            roar = (random.random() * 2 - 1) * 0.65 + math.sin(2 * math.pi * 110 * t) * 0.3
            missile_samples.append(roar * env * 0.65)
        self._sounds["missile"] = self._pygame.mixer.Sound(
            io.BytesIO(self._make_wav_bytes(missile_samples, sr))
        )

        # Explosion
        exp_samples = []
        for i in range(int(sr * 0.55)):
            t = i / sr
            env = math.exp(-t * 5.5)
            rumble = math.sin(2 * math.pi * (80 - t * 40) * t) * 0.5 + (random.random() * 2 - 1) * 0.55
            exp_samples.append(rumble * env * 0.75)
        self._sounds["explosion"] = self._pygame.mixer.Sound(
            io.BytesIO(self._make_wav_bytes(exp_samples, sr))
        )

        # Pickup / Level up chime
        lvl_samples = []
        notes = [440.0, 554.37, 659.25, 880.0]
        for idx, freq in enumerate(notes):
            for i in range(int(sr * 0.09)):
                t = i / sr
                env = math.exp(-t * 10)
                lvl_samples.append(math.sin(2 * math.pi * freq * t) * env * 0.45)
        self._sounds["levelup"] = self._pygame.mixer.Sound(
            io.BytesIO(self._make_wav_bytes(lvl_samples, sr))
        )

        # Looping atmospheric naval bass pulse theme
        bgm_samples = []
        bar_len = 2.0
        chord_freqs = [65.41, 73.42, 55.0, 61.74]  # C2, D2, A1, B1
        for f in chord_freqs:
            for i in range(int(sr * bar_len)):
                t = i / sr
                pulse = 0.6 + 0.4 * math.sin(2 * math.pi * 2.0 * t)
                wave_val = (
                    math.sin(2 * math.pi * f * t) * 0.55
                    + math.sin(2 * math.pi * (f * 1.5) * t) * 0.25
                    + math.sin(2 * math.pi * (f * 2.0) * t) * 0.15
                )
                bgm_samples.append(wave_val * pulse * 0.28)
        self._bgm_sound = self._pygame.mixer.Sound(
            io.BytesIO(self._make_wav_bytes(bgm_samples, sr))
        )

    def _play(self, key: str) -> None:
        if not self.enabled or not self.mixer_ready:
            return
        snd = self._sounds.get(key)
        if snd is not None:
            try:
                snd.play()
            except Exception:
                pass

    def play_cannon_shot(self, caliber_mm: int = 127) -> None:
        self._play("ciws" if caliber_mm <= 30 else "cannon")

    def play_torpedo_launch(self) -> None:
        self._play("torpedo")

    def play_missile_launch(self) -> None:
        self._play("missile")

    def play_explosion(self, heavy: bool = False) -> None:
        self._play("explosion")

    def play_level_up(self) -> None:
        self._play("levelup")

    def play_pickup(self) -> None:
        self._play("levelup")

    def start_theme_song(self) -> None:
        if not self.music_enabled or not self.mixer_ready or self._bgm_sound is None:
            return
        try:
            if self._bgm_channel is None or not self._bgm_channel.get_busy():
                self._bgm_channel = self._bgm_sound.play(loops=-1)
        except Exception:
            pass

    def stop_theme_song(self) -> None:
        if self._bgm_channel is not None:
            try:
                self._bgm_channel.stop()
            except Exception:
                pass

    def set_enabled(self, val: bool) -> None:
        self.enabled = val

    def set_music_enabled(self, val: bool) -> None:
        self.music_enabled = val
        if val:
            self.start_theme_song()
        else:
            self.stop_theme_song()


sound_manager = NavalSoundManager()
