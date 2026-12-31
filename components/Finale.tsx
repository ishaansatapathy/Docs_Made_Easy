'use client';
import { Heading } from './Heading';
import { LinkBox } from './LinkBox';
import { Sprite } from './Sprite';

/** Everybody again: the three who did not understand a word at the top of the page now do. */
export function Finale() {
  return (
    <footer className="end">
      <div className="wrap end__copy">
        <Heading>Bring your hardest docs.</Heading>
        <p className="lede">Paste the link you have been avoiding. We start with why it exists.</p>
        <LinkBox />
      </div>
      <div className="end__scene">
        <Sprite name="hitesh-chai" play={[0, 0, 0, 1, 2, 2, 2, 1, 3, 3, 3, 4, 5, 4, 6, 4, 5, 5, 6, 7, 7, 7]} fps={6} className="end__guest" label="Hitesh Choudhary as a doodle, on a stool with a cup of tea" />
        <Sprite name="girl-happy" play={[0, 0, 0, 1, 2, 3, 4, 1, 2, 3, 4, 5, 5, 5, 6, 6, 6, 6, 7, 7, 7, 7]} fps={7} still={6} className="end__friend" label="The girl who was confused is clapping now" />
        <Sprite name="student-cheer" play={[0, 0, 0, 1, 2, 3, 3, 4, 5, 6, 7, 7, 7, 7, 0, 1, 2, 3, 3, 4, 5, 6, 7, 7]} fps={9} still={7} className="end__boy" label="The student jumps for joy" />
        <div className="end__engine">
          <Sprite name="paper-tumble" play={[0, 1, 2, 3, 4, 5, 6, 7]} fps={9} className="end__paper" />
          <Sprite name="engine" play={[0, 0, 1, 2, 3, 4, 5, 3, 4, 5, 3, 4, 5, 6, 7, 7]} fps={7} label="The engine swallows pages and turns them into lessons" />
        </div>
        <Sprite name="dev-happy" play={[0, 0, 0, 1, 1, 1, 2, 3, 4, 5, 2, 3, 4, 5, 6, 6, 6, 6, 7, 7, 7]} fps={7} still={6} className="end__friend" label="Their friend gives a thumbs up" />
        <Sprite name="piyush-stand" play={[0, 0, 0, 0, 1, 2, 1, 2, 1, 0, 3, 4, 5, 4, 3, 4, 5, 4, 6, 6, 6, 6, 7, 7, 7, 7]} fps={6} still={6} className="end__guest" label="Piyush Garg as a doodle, clapping" />
      </div>
      <div className="wrap foot">
        <b>Docs Made Easy</b>
        <span>Read less. Understand more.</span>
        <a href="/pricing">Pricing</a>
        <a href="/privacy">What we keep</a>
        <a href="/terms">Terms</a>
        <a href="/refunds">Refunds</a>
        <a href="#top">Back to top</a>
      </div>
    </footer>
  );
}
