import type { Metadata } from 'next';
import { Paper } from '@/components/Paper';

export const metadata: Metadata = { title: 'Terms: Docs Made Easy' };

export default function Page() {
  return (
    <Paper title="Terms">
      <h2>What this is</h2>
      <p>Docs Made Easy turns docs into short lessons. This is a concept demo. It can change, pause or end at any time.</p>
      <h2>Lessons can be wrong</h2>
      <p>An AI writes the lessons from the docs, and we check them against the docs by program. Mistakes still happen. The original docs always count, and they stand below every lesson.</p>
      <h2>What you may give us</h2>
      <p>Only upload files that you are allowed to use. The docs belong to the people who wrote them, and a lesson does not change that.</p>
      <h2>Please do not</h2>
      <p>Do not try to break the service, use it for others in bulk, or copy the voices you hear.</p>
      <h2>Your own AI</h2>
      <p>Your own AI writes your lessons. If you use a key, its company sends you the bill. Set a limit there. If you connect an app like Claude or ChatGPT, the lessons count against the limits of your plan there.</p>
      <h2>Buying docs</h2>
      <p>You pay once, in Indian rupees, and there is no subscription. What you bought belongs to your account and stays as long as Docs Made Easy runs. Here is <a href="/refunds">when you get your money back</a>.</p>
      <h2>Your account</h2>
      <p>You can delete it at any time. What you bought goes with it. We can close an account that breaks these terms.</p>
    </Paper>
  );
}
