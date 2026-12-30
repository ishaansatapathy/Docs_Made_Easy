'use client';
import { SplitText } from 'gsap/SplitText';
import { useRef, type ReactNode } from 'react';
import { calm, gsap, useMotion } from '@/lib/motion';

/** A headline that arrives as messy as a docs page, letter by letter, and falls into place until it is easy to read. */
export function Heading({ as: Tag = 'h2', children, className = '' }: { as?: 'h1' | 'h2'; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useMotion(ref, (el) => {
    if (calm()) return;
    const split = SplitText.create(el, { type: 'words,chars' });
    const rnd = gsap.utils.random;
    // Only what does not change the width moves: else the page below would jump.
    gsap.fromTo(el, { '--bnce': 100, '--infm': 100 }, { '--bnce': 0, '--infm': 0, duration: 1.3, ease: 'elastic.out(1, 0.45)', scrollTrigger: { trigger: el, start: 'top 84%' } });
    gsap.from(split.chars, {
      yPercent: () => rnd(-90, 90), xPercent: () => rnd(-60, 60), rotation: () => rnd(-75, 75), scale: () => rnd(0.4, 1.5), autoAlpha: 0,
      duration: 1.05, ease: 'elastic.out(1, 0.6)', stagger: { each: 0.018, from: 'random' }, scrollTrigger: { trigger: el, start: 'top 84%' },
    });
    return () => split.revert();
  });
  return <Tag ref={ref} className={`display ${className}`}>{children}</Tag>;
}
