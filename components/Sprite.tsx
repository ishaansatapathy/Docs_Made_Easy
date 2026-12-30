'use client';
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import frames from '@/lib/frames.json';
import { calm, scroll, whileSeen } from '@/lib/motion';

export type SpriteName = keyof typeof frames;
export const sheet = (name: SpriteName) => frames[name];

/** Shows one frame of a strip. */
export function show(el: HTMLElement, name: SpriteName, frame: number): void {
  const { n } = frames[name];
  const i = ((Math.floor(frame) % n) + n) % n;
  el.style.backgroundPositionX = `${(i / (n - 1)) * 100}%`;
}

interface Props {
  name: SpriteName;
  /** What a screen reader says. Left out: decoration. */
  label?: string;
  /** Frames in the order they are played. The same number again holds a pose. Left out: somebody else sets the frames. */
  play?: number[];
  fps?: number;
  onFrame?: (frame: number) => void;
  className?: string;
  still?: number;
  /** Loads the picture at once. Else it waits until the figure is nearly on screen. */
  eager?: boolean;
  ref?: RefObject<HTMLDivElement | null>;
}

/** A drawn figure that really moves: its drawings, one after the other. Scrolling makes it hurry. */
export function Sprite({ name, label, play, fps = 8, onFrame, className = '', still = 0, eager = false, ref }: Props) {
  const own = useRef<HTMLDivElement>(null);
  const box = ref ?? own;
  const [near, setNear] = useState(eager);
  const { src, w, h, n } = frames[name];

  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setNear(true), { rootMargin: '900px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [box, near]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    show(el, name, still);
    onFrame?.(still);
    if (!play || calm()) return;
    let at = 0;
    let shown = -1;
    return whileSeen(el, (dt) => {
      at = (at + dt * fps * (1 + Math.min(1.2, Math.abs(scroll.speed) / 1800))) % play.length;
      const frame = play[Math.floor(at)]!;
      if (frame === shown) return;
      shown = frame;
      show(el, name, frame);
      onFrame?.(frame);
    });
    // Everything here is fixed for the life of the figure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const style: CSSProperties = { aspectRatio: `${w} / ${h}`, backgroundSize: `${n * 100}% 100%`, ...(near ? { backgroundImage: `url(${src})` } : {}) };
  return <div ref={box} className={`sprite ${className}`} style={style} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} />;
}
