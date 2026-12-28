import { useEffect, useRef, useState } from "react";

const shouldRevealImmediately = () => {
  if (typeof window === "undefined") return true;
  if (typeof IntersectionObserver === "undefined") return true;
  return Boolean(
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
};

export default function FadeIn({ children, delay = 0, className = "", as: As = "div" }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(shouldRevealImmediately);

  useEffect(() => {
    if (shown) return;

    const el = ref.current;
    if (!el || shouldRevealImmediately()) {
      setShown(true);
      return;
    }

    let timerId = null;
    let obs = null;

    const reveal = () => {
      if (delay > 0) {
        timerId = window.setTimeout(() => setShown(true), delay);
      } else {
        setShown(true);
      }
    };

    try {
      obs = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              reveal();
              if (obs) obs.disconnect();
              break;
            }
          }
        },
        { threshold: 0.05 }
      );
      obs.observe(el);
    } catch {
      setShown(true);
      return;
    }

    const mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const onMotionChange = (e) => {
      if (e.matches) {
        if (timerId !== null) window.clearTimeout(timerId);
        if (obs) obs.disconnect();
        setShown(true);
      }
    };

    if (mq) {
      if (mq.addEventListener) {
        mq.addEventListener("change", onMotionChange);
      } else if (mq.addListener) {
        mq.addListener(onMotionChange);
      }
    }

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      if (obs) obs.disconnect();
      if (mq) {
        if (mq.removeEventListener) {
          mq.removeEventListener("change", onMotionChange);
        } else if (mq.removeListener) {
          mq.removeListener(onMotionChange);
        }
      }
    };
  }, [delay, shown]);

  return (
    <As ref={ref} className={`fade-up ${shown ? "in-view" : ""} ${className}`}>
      {children}
    </As>
  );
}
