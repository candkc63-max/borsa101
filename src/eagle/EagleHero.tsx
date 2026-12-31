import { useEffect, useRef, useState } from "react";
import { createEagle, EagleLoadError, type EagleHandle } from "./createEagle";

export function EagleHero({ scroll }: { scroll: number }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<EagleHandle | null>(null);
  const pausedRef = useRef(false);
  const scrollRef = useRef(scroll);
  const [paused, setPaused] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const canvas = document.createElement("canvas");
    canvas.className = "hero-canvas";
    canvas.setAttribute("aria-hidden", "true");
    host.appendChild(canvas);
    const quality = window.innerWidth < 800 || (navigator.hardwareConcurrency ?? 8) <= 4 ? "low" : "high";
    let cancelled = false;
    let handle: EagleHandle | null = null;

    createEagle(canvas, quality)
      .then((created) => {
        if (cancelled) {
          created.dispose();
          return;
        }
        handle = created;
        handleRef.current = created;
        created.setPaused(pausedRef.current);
        created.setScroll(scrollRef.current);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const webgl = error instanceof EagleLoadError && error.reason === "webgl";
        queueMicrotask(() =>
          setFallback(
            webgl
              ? "Bu cihazda WebGL yok. Kartal animasyonu kapalı; tarama araçları çalışmaya devam eder."
              : "Kartal modeli yüklenemedi. Tarama araçları çalışmaya devam eder.",
          ),
        );
        canvas.remove();
      });

    return () => {
      cancelled = true;
      handle?.dispose();
      handleRef.current = null;
      canvas.remove();
    };
  }, []);

  useEffect(() => {
    scrollRef.current = scroll;
    handleRef.current?.setScroll(scroll);
  }, [scroll]);

  useEffect(() => {
    pausedRef.current = paused;
    handleRef.current?.setPaused(paused);
  }, [paused]);

  return (
    <>
      <div ref={hostRef} className="hero-canvas-host" />
      {fallback ? <p className="fallback-note">{fallback}</p> : null}
      <div className="hero-tools">
        <button type="button" onClick={() => setPaused((value) => !value)} aria-pressed={paused}>
          {paused ? "Animasyonu sürdür" : "Animasyonu duraklat"}
        </button>
      </div>
    </>
  );
}
