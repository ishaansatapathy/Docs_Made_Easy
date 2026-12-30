import { Board } from '@/components/Board';
import { Confused } from '@/components/Confused';
import { Finale } from '@/components/Finale';
import { Hero } from '@/components/Hero';
import { How } from '@/components/How';
import { Keys } from '@/components/Keys';
import { Nav } from '@/components/Nav';
import { Shelf } from '@/components/Shelf';
import { SmoothScroll } from '@/components/SmoothScroll';
import { Stairs } from '@/components/Stairs';
import { Teachers } from '@/components/Teachers';
import { Tools } from '@/components/Tools';
import { Ways } from '@/components/Ways';
import { examples } from '@/engine/diagram';

export default function Page() {
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <SmoothScroll />
      <Nav />
      <main id="main">
        <Hero />
        <Confused />
        <How />
        <Teachers />
        <Board />
        <Ways />
        <Tools examples={examples()} />
        <Shelf />
        <Stairs />
        <Keys />
      </main>
      <Finale />
    </>
  );
}
