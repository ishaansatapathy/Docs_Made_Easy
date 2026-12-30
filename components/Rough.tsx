'use client';
import { useEffect, useRef } from 'react';
import rough from 'roughjs';
import type { RoughSVG } from 'roughjs/bin/svg';
import { calm, whileSeen } from '@/lib/motion';

const SVG = 'http://www.w3.org/2000/svg';
/** The same line drawn this many times. Showing them in turn makes the ink alive, like in a drawn film. */
const TAKES = 3;
const BOIL_FPS = 5;

export type Draw = (rc: RoughSVG, w: number, h: number, seed: number) => SVGGElement[];

/** Fills its parent with something drawn by hand, and keeps the line moving a little. */
export function Rough({ draw, className = '', boil = true }: { draw: Draw; className?: string; boil?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current!;
    const takes = boil && !calm() ? TAKES : 1;
    let groups: SVGGElement[] = [];
    const paint = (): void => {
      const { width: w, height: h } = svg.getBoundingClientRect();
      if (!w || !h) return;
      svg.replaceChildren();
      const rc = rough.svg(svg);
      groups = Array.from({ length: takes }, (_, i) => {
        const g = document.createElementNS(SVG, 'g');
        g.append(...draw(rc, svg.clientWidth || w, svg.clientHeight || h, i * 7 + 3));
        g.style.display = i ? 'none' : '';
        svg.append(g);
        return g;
      });
    };
    paint();
    const ro = new ResizeObserver(paint);
    ro.observe(svg);
    let t = 0;
    let on = 0;
    const stop = takes > 1
      ? whileSeen(svg, (dt) => {
          t += dt;
          if (t < 1 / BOIL_FPS) return;
          t = 0;
          on = (on + 1) % takes;
          groups.forEach((g, i) => (g.style.display = i === on ? '' : 'none'));
        })
      : undefined;
    return () => {
      ro.disconnect();
      stop?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <svg ref={ref} className={`rough ${className}`} aria-hidden="true" />;
}

export const INK = '#141414';
export const COLOR = { coral: '#f2766b', sun: '#f3c24f', sky: '#8fb8de', mint: '#9ccfb1', paper: '#ffffff' };

/** A box with a drawn border and, if wanted, a flat colour inside. */
export const box = (fill?: string, stroke = INK, width = 2): Draw => (rc, w, h, seed) => [
  rc.rectangle(4, 4, w - 8, h - 8, { seed, stroke, strokeWidth: width, roughness: 1.3, bowing: 1.2, ...(fill ? { fill, fillStyle: 'solid' } : {}) }),
];
export const underline = (stroke: string, width = 7): Draw => (rc, w, h, seed) => [
  rc.curve([[4, h * 0.6], [w * 0.3, h * 0.35], [w * 0.65, h * 0.6], [w - 4, h * 0.35]], { seed, stroke, strokeWidth: width, roughness: 1.4 }),
];
