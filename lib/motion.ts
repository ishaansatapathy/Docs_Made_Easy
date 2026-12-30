import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import { useEffect, useLayoutEffect, type RefObject } from 'react';

if (typeof window !== 'undefined') gsap.registerPlugin(ScrollTrigger, SplitText);
export { gsap, ScrollTrigger };

export const calm = (): boolean => typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** How fast the page is scrolled right now, in pixels a second, smoothed. Figures hurry when it is high. */
export const scroll = {
  speed: 0,
  /** Scrolls the page to y. SmoothScroll puts its own way here while it runs, so the two never pull in different directions. */
  to: (y: number, now = false): void => window.scrollTo({ top: y, behavior: now || calm() ? 'instant' : 'smooth' }),
};

const useIso = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** Runs a GSAP setup for one section and cleans up after it. */
export function useMotion(root: RefObject<HTMLElement | null>, setup: (root: HTMLElement) => void | (() => void)): void {
  useIso(() => {
    const el = root.current;
    if (!el) return;
    let undo: void | (() => void);
    const ctx = gsap.context(() => {
      undo = setup(el);
    }, el);
    return () => {
      undo?.();
      ctx.revert();
    };
    // The setup of a section never changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

/** Calls tick(seconds since last time) on every frame, but only while the element is on screen. turn tells when it comes and goes. */
export function whileSeen(el: Element, tick: (dt: number) => void, turn?: (seen: boolean) => void): () => void {
  let seen = false;
  const io = new IntersectionObserver((all) => {
    const now = all.at(-1)!.isIntersecting;
    if (now === seen) return;
    seen = now;
    turn?.(seen);
  }, { rootMargin: '80px' });
  io.observe(el);
  const run = (_t: number, ms: number): void => {
    if (seen) tick(Math.min(ms, 100) / 1000);
  };
  gsap.ticker.add(run);
  return () => {
    io.disconnect();
    gsap.ticker.remove(run);
  };
}
