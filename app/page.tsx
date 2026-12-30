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
import { Ways } from '@/components/Ways';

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
        <Shelf />
        <Stairs />
        <Keys />
      </main>
      <Finale />
    </>
  );
}
