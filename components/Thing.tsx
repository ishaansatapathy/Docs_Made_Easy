import type { CSSProperties } from 'react';
import things from '@/lib/things.json';

export type ThingName = keyof typeof things;

/** One small drawing that does not move by itself. */
export function Thing({ name, alt = '', className = '', style }: { name: ThingName; alt?: string; className?: string; style?: CSSProperties }) {
  const { src, w, h } = things[name];
  return <img src={src} width={w} height={h} alt={alt} loading="lazy" decoding="async" draggable={false} className={`thing ${className}`} style={style} />;
}
