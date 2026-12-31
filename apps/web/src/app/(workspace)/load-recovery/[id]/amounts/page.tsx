import { notFound, redirect } from 'next/navigation';
/** Edit amounts is a window over its load recovery (section 100); its old address goes there. */
export default async function EditAmountsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  redirect(`/load-recovery/${id}`);
}
