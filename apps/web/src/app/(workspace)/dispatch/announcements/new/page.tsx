import { redirect } from 'next/navigation';
/** New announcement is a window over Announcements (section 100); its old address goes there. */
export default function NewAnnouncementPage() { redirect('/dispatch/announcements'); }
