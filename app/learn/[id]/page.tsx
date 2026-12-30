import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Classroom } from '@/components/Classroom';
import { isFile } from '@/engine/http';
import { store } from '@/engine/store';

export async function generateMetadata(props: PageProps<'/learn/[id]'>): Promise<Metadata> {
  const doc = await store().doc((await props.params).id);
  // The name of a file is only for those who may open it, and this page does not know yet who that is.
  return { title: `${doc && !isFile(doc) ? doc.title : 'Lesson'}: Docs Made Easy`, robots: { index: false } };
}
export default async function Page(props: PageProps<'/learn/[id]'>) {
  const { id } = await props.params;
  if (!(await store().doc(id))) notFound();
  return <Suspense><Classroom id={id} /></Suspense>;
}
