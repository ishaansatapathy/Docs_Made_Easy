'use client';
import Lenis from 'lenis';
import { useEffect } from 'react';
import { ScrollTrigger, calm, gsap, scroll } from '@/lib/motion';

export function SmoothScroll() {
  useEffect(() => {
    void document.fonts.ready.then(() => ScrollTrigger.refresh());
    if (calm()) return;
    const lenis = new Lenis({ lerp: 0.11, anchors: { duration: 1.3 } });
    lenis.on('scroll', ScrollTrigger.update);
    const plain = scroll.to;
    scroll.to = (y, now = false) => lenis.scrollTo(y, now ? { immediate: true } : { duration: 0.9 });
    let last = scrollY;
    const tick = (t: number, ms: number): void => {
      lenis.raf(t * 1000);
      const now = scrollY;
      scroll.speed += ((now - last) / Math.max(ms / 1000, 0.008) - scroll.speed) * 0.15;
      last = now;
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      scroll.to = plain;
      lenis.destroy();
    };
  }, []);
  return null;
}
