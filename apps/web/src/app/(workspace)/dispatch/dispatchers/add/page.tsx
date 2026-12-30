import { redirect } from 'next/navigation';
/** Add existing dispatchers is a window over Dispatchers (section 100); its old address goes there. */
export default function AddExistingPage() { redirect('/dispatch/dispatchers'); }
