import { useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

const TRACK = `${process.env.PUBLIC_URL || ""}/assets/sitar-music.mp3`;

export default function MusicPlayer() {
  const audioRef = useRef(null);
  const loadedRef = useRef(false);
  const [playing, setPlaying] = useState(false);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;

    if (!loadedRef.current) {
      audio.src = TRACK;
      audio.volume = 0.35;
      loadedRef.current = true;
    }

    if (audio.paused) {
      audio.muted = false;
      audio.play().catch(() => {
        setPlaying(false);
      });
    } else {
      audio.pause();
    }
  };

  return (
    <>
      <audio
        ref={audioRef}
        loop
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <button
        type="button"
        onClick={toggle}
        data-testid="music-toggle-btn"
        aria-label={playing ? "Mute ambient sitar music" : "Play ambient sitar music"}
        aria-pressed={playing}
        className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] left-5 sm:left-6 z-[var(--z-floating)] w-12 h-12 rounded-full flex items-center justify-center border border-[var(--vibs-gold)] bg-black/75 backdrop-blur-md text-[var(--vibs-gold)] hover:bg-[var(--vibs-gold)]/10 transition-colors duration-300"
      >
        {playing ? (
          <Volume2 size={16} strokeWidth={1.4} aria-hidden="true" />
        ) : (
          <VolumeX size={16} strokeWidth={1.4} aria-hidden="true" />
        )}
      </button>
    </>
  );
}
