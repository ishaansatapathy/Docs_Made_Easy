import type { Metadata } from 'next';
import { Paper } from '@/components/Paper';

export const metadata: Metadata = { title: 'What we keep: Docs Made Easy' };

export default function Page() {
  return (
    <Paper title="What we keep about you">
      <h2>Without signing in</h2>
      <p>Your history stays in your browser. We give your browser a random number, so that your files and your own lessons find you again. To stop misuse, our server remembers your internet address for a while, in its memory only.</p>
      <h2>When you sign in</h2>
      <p>From Google or Claude we get your name, your email address and a number that stands for you there. We never see your password, and we get no access to your mail, files or chats.</p>
      <p>In your account we keep which docs you opened, which lessons you finished and what you asked. One cookie keeps you signed in for 60 days. We use no cookies for advertising and we do not track you on other sites.</p>
      <h2>Files you upload</h2>
      <p>We keep the text of the file and the lessons made from it. Only you can open them, and whoever uploads exactly the same file.</p>
      <h2>Questions you ask</h2>
      <p>If you ask about docs from the web, the question and its answer are saved without your name. Somebody who asks the same gets the same answer. So please write nothing private into a question.</p>
      <h2>Who else gets something</h2>
      <p>The company of the AI you choose gets the piece of the docs a lesson is about, and your question. ElevenLabs gets the text of a lesson to speak it. Neither of them gets your name or your address from us. Your own AI key goes along with each request and is never saved by us.</p>
      <h2>Deleting it</h2>
      <p>You can remove docs from your history at any time. If you delete your account, everything in it is gone at once, and files that only you uploaded are deleted too. In our safety copies it is gone after seven days. A recorded voice of a lesson can stay longer, without anything that leads to you.</p>
    </Paper>
  );
}
