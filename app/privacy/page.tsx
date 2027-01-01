import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Paper } from '@/components/Paper';
import { own } from '@/pipeline/own.mjs';

export const metadata: Metadata = { title: 'What we keep: Docs Made Easy' };

export default async function Page() {
  await connection();
  return (
    <Paper title="What we keep about you">
      <h2>Without signing in</h2>
      <p>Your history stays in your browser. We give your browser a random number, so that your files and your own lessons find you again. To stop misuse, our server remembers your internet address for a while, in its memory only.</p>
      <h2>When you sign in</h2>
      <p>From Google we get your name, your email address and a number that stands for you there. We never see your password, and we get no access to your mail, files or chats.</p>
      <p>In your account we keep which docs you opened, which lessons you finished, where you stopped and what you asked. One cookie keeps you signed in for 60 days. We use no cookies for advertising and we do not track you on other sites.</p>
      <h2>Files you upload</h2>
      <p>We keep the text of the file and the lessons made from it. Only you can open them, and whoever uploads exactly the same file.</p>
      <h2>Questions you ask</h2>
      <p>If you ask about docs from the web, the question and its answer are saved without your name. Somebody who asks the same gets the same answer. So please write nothing private into a question.</p>
      <h2>Who else gets something</h2>
      <p>The company of the AI you choose gets the piece of the docs a lesson is about, and your question, but not your name or your address. {own('story', 'en') ? 'The voices are our own, so no other company gets the text of a lesson.' : 'ElevenLabs gets the text of a lesson to speak it, and nothing about you.'} Your own AI key goes along with each request and is never saved by us.</p>
      <h2>When you buy docs</h2>
      <p>You pay on a page of Razorpay. What you type there, like your card, your UPI address or your phone number, goes to them and not to us. We tell them the price and what it is for, not who you are. From them we learn that it was paid, and the number of the payment.</p>
      <h2>If you connect your own AI app</h2>
      <p>An app like Claude, ChatGPT or Codex can then open docs here and put lessons into your account, until you disconnect it. It gets the pieces of the docs that it writes about, also from files you uploaded. We get the lesson that it wrote, and nothing about your account there or your other chats.</p>
      <h2>Deleting it</h2>
      <p>You can remove docs from your history at any time. If you delete your account, everything in it is gone at once, and files that only you uploaded are deleted too. Of your payments only the sum, the day and the number stay in our books, without your name. In our safety copies the rest is gone after seven days. A recorded voice of a lesson can stay longer, without anything that leads to you.</p>
    </Paper>
  );
}
