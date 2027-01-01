import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { Classroom, Empty } from '@/components/Classroom';
import { pageOf } from '@/engine/course';
import { docOf, isFile } from '@/engine/http';
import { visitorHere } from '@/engine/page';
import { store } from '@/engine/store';

export async function generateMetadata(props: PageProps<'/learn/[id]'>): Promise<Metadata> {
  const doc = await store().doc((await props.params).id);
  // The name of a file is only for those who may open it, and this page does not know yet who that is.
  return { title: `${doc && !isFile(doc) ? doc.title : 'Lesson'}: Docs Made Easy`, robots: { index: false } };
}
export default async function Page(props: PageProps<'/learn/[id]'>) {
  const { id } = await props.params;
  if (!(await store().doc(id))) notFound();
  // Whoever has signed in gets the lessons together with the page. For all others only their browser knows who they are.
  const who = await visitorHere();
  const doc = who ? await docOf(who, id) : undefined;
  const [first, place] = who && doc ? await Promise.all([pageOf(store(), doc, who), store().people.place(who, id)]) : [];
  return <Suspense fallback={<Empty />}><Classroom key={id} id={id} {...(first ? { first, place: place ?? { marks: [], seen: [], asked: [] } } : {})} /></Suspense>;
}
