import { BookPage } from '../../ui/bookPage';
export const metadata = { title: 'Book a time', robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <BookPage token={token} />;
}
