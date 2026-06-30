import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";

const TRACK = "https://customer-assets.emergentagent.com/job_kashi-edit/artifacts/t1y4q3yh_Sitar_Music.mp3";

export default function MusicPlayer() {
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = 0.35;

    // Try to autoplay (most browsers allow muted autoplay)
    audio.muted = true;
    audio.play().then(() => {
      // Once first user gesture happens, unmute
      const unmute = () => {
        audio.muted = false;
        setPlaying(true);
        window.removeEventListener("click", unmute);
        window.removeEventListener("scroll", unmute);
        window.removeEventListener("keydown", unmute);
      };
      window.addEventListener("click", unmute, { once: true });
      window.addEventListener("scroll", unmute, { once: true });
      window.addEventListener("keydown", unmute, { once: true });
    }).catch(() => {
      // Autoplay blocked — wait for gesture
      const onGesture = () => {
        audio.muted = false;
        audio.play().then(() => setPlaying(true)).catch(() => {});
        window.removeEventListener("click", onGesture);
      };
      window.addEventListener("click", onGesture, { once: true });
    });
  }, []);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused || audio.muted) {
      audio.muted = false;
      audio.play().then(() => setPlaying(true)).catch(() => {});
    } else {
      audio.pause();
      setPlaying(false);
    }
  };

  return (
    <>
      <audio ref={audioRef} src={TRACK} loop preload="auto" />
      <button
        onClick={toggle}
        data-testid="music-toggle-btn"
        aria-label={playing ? "Mute music" : "Play music"}
        className="fixed bottom-6 right-6 z-[60] w-12 h-12 rounded-full flex items-center justify-center border border-[var(--vibs-gold)] bg-black/70 backdrop-blur-md text-[var(--vibs-gold)] hover:bg-[var(--vibs-gold)]/10 transition-colors duration-500"
      >
        {playing ? <Volume2 size={16} strokeWidth={1.4} /> : <VolumeX size={16} strokeWidth={1.4} />}
      </button>
    </>
  );
}
