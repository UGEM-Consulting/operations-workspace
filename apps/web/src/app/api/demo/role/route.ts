import { NextRequest, NextResponse } from 'next/server';
import { DEMO_ROLE_COOKIE, isDemo } from '@/lib/demo-mode';
import { DEMO_ROLE_CHOICES } from '@/lib/demo-roles';
// The live demo's role switcher: keeps the chosen role in a plain cookie. It isn't a sign-in and grants nothing outside
// the demo, which answers from fictional records. Without demo mode this route doesn't exist (404).
export async function POST(req: NextRequest) {
  if (!isDemo()) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  const body = await req.json().catch(() => null) as { role?: unknown } | null;
  const choice = DEMO_ROLE_CHOICES.find(entry => entry.role === body?.role);
  if (!choice) return NextResponse.json({ message: 'Unknown role' }, { status: 400 });
  const response = NextResponse.json({ role: choice.role });
  response.cookies.set(DEMO_ROLE_COOKIE, choice.role, { path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 });
  return response;
}
