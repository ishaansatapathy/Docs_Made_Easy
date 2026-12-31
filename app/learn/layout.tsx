import { Shell } from '@/components/Shell';
import { homeHere } from '@/engine/page';

/** The app behind the front page. */
export default async function Layout({ children }: LayoutProps<'/learn'>) {
  return <Shell first={await homeHere()}>{children}</Shell>;
}
