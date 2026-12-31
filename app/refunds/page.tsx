import type { Metadata } from 'next';
import { Paper } from '@/components/Paper';

export const metadata: Metadata = { title: 'Refunds: Docs Made Easy' };

export default function Page() {
  return (
    <Paper title="Refunds">
      <h2>You changed your mind</h2>
      <p>Within 7 days you get all of your money back, as long as none of the docs you bought are in use. Docs are in use as soon as the first lesson or answer from them was written for you.</p>
      <h2>You paid twice</h2>
      <p>If you bought the same thing twice by mistake, you get the second payment back.</p>
      <h2>How it works</h2>
      <p>Write to us from the email address you signed in with. The money goes back the way it came. Banks usually need 5 to 7 working days for that.</p>
      <p>There is no subscription, so there is nothing to cancel.</p>
    </Paper>
  );
}
