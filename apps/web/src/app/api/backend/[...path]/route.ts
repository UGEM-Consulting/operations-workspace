import { NextRequest, NextResponse } from 'next/server';
import { backendConfig } from '@/lib/auth';
import { allowedEndpoint, bodyLimit, forwardedQuery, isFileEndpoint, isVideoEndpoint, validMutation } from '@/lib/bff-policy';
import { backendFailureCode } from '@/lib/backend-connection';
import { DEMO_ROLE_COOKIE, demoFetch, isDemo } from '@/lib/demo-mode';
import { deviceCookieName, sessionCookieName, sessionKindForPath, usesDeviceCookie } from '@/lib/session-cookie';
export const runtime = 'nodejs';
// Allow a sleeping Render Free API time to start; keep the request deadline
// below Vercel's function budget. Requires Vercel Fluid Compute.
export const maxDuration = 120;
async function proxy(req: NextRequest, context: { params: Promise<{ path: string[] }> }) {
  const path = (await context.params).path.join('/');
  if (!allowedEndpoint(req.method, path)) return NextResponse.json({ message: 'Not found' }, { status: 404 });
  // The live demo: the same allowlist, then fictional answers from this process. Nothing reaches the API or is saved.
  if (isDemo()) {
    const query = new URLSearchParams();
    for (const name of forwardedQuery(path)) { const value = req.nextUrl.searchParams.get(name); if (value !== null) query.set(name, value); }
    const mutating = !['GET', 'HEAD'].includes(req.method);
    if (mutating && !validMutation(req.headers, backendConfig().origins)) return NextResponse.json({ message: 'Invalid request origin or CSRF protection' }, { status: 403 });
    const answer = await demoFetch(req.method, `${path}${query.size ? `?${query}` : ''}`, req.cookies.get(DEMO_ROLE_COOKIE)?.value, mutating ? await req.text() : undefined);
    return new NextResponse(answer.status === 204 ? null : await answer.arrayBuffer(), { status: answer.status, headers: { 'content-type': answer.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' } });
  }
  try {
    const { base, key, origin: primary, origins } = backendConfig();
    const mutating = !['GET', 'HEAD'].includes(req.method);
    if (mutating && !validMutation(req.headers, origins)) return NextResponse.json({ message: 'Invalid request origin or CSRF protection' }, { status: 403 });
    // Forward the browser's own allowlisted origin so NestJS checks the same value independently.
    const origin = mutating ? req.headers.get('origin')! : primary;
    const body = mutating ? await req.text() : undefined;
    if (body && Buffer.byteLength(body) > bodyLimit(path)) return NextResponse.json({ message: 'Request too large' }, { status: 413 });
    const name = sessionCookieName(sessionKindForPath(path));
    const cookie = req.cookies.get(name), device = usesDeviceCookie(path) ? req.cookies.get(deviceCookieName()) : undefined;
    const query = new URLSearchParams();
    for (const name of forwardedQuery(path)) {
      const value = req.nextUrl.searchParams.get(name);
      if (value !== null) query.set(name,value);
    }
    const upstream = await fetch(`${base}/api/${path}${query.size ? `?${query}` : ''}`, { method: req.method, body,
      headers: { 'content-type': 'application/json', 'x-workspace-key': key, origin,
        'x-csrf-protection': '1', 'x-forwarded-proto': process.env.NODE_ENV === 'production' ? 'https' : 'http',
        cookie: [cookie && `${name}=${cookie.value}`, device && `${deviceCookieName()}=${device.value}`].filter(Boolean).join('; '),
        // Signature evidence. Vercel sets x-forwarded-for to the real client address; the API trusts these only with the BFF secret.
        'x-client-ip': req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? '', 'x-client-user-agent': req.headers.get('user-agent')?.slice(0, 500) ?? '' },
      // Section 76: Stop in the Co-driver chat ends the question at the API too, so a use Claude hadn't answered comes back.
      cache: 'no-store', redirect: 'manual', signal: path === 'co-driver/ask' || path === 'claims-co-driver/ask' || path === 'co-driver/staff/ask' ? AbortSignal.any([AbortSignal.timeout(90000), req.signal]) : AbortSignal.timeout(90000) });
    const type = upstream.headers.get('content-type')?.split(';')[0].trim();
    // Private photos and PDFs pass through as files of an allowlisted type; everything else is JSON.
    if (upstream.ok && isFileEndpoint(path) && (type === 'image/jpeg' || type === 'application/pdf' || ((type === 'video/mp4' || type === 'video/quicktime') && isVideoEndpoint(path)))) {
      const disposition = upstream.headers.get('content-disposition');
      return new NextResponse(await upstream.arrayBuffer(), { status: 200, headers: { 'content-type': type, 'cache-control': 'no-store, private', 'x-content-type-options': 'nosniff',
        ...(disposition && /^inline; filename="[a-z0-9._-]+"$/.test(disposition) ? { 'content-disposition': disposition } : {}) } });
    }
    // Section 81 slice 1: a Co-driver answer written as it comes (JSON lines) goes through as it arrives, under the same deadline and Stop.
    if (path === 'co-driver/ask' && upstream.ok && type === 'application/x-ndjson' && upstream.body)
      return new NextResponse(upstream.body, { status: 200, headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
    const response = new NextResponse(upstream.status === 204 ? null : await upstream.text(), {
      status: upstream.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
    });
    for (const value of upstream.headers.getSetCookie()) response.headers.append('set-cookie', value);
    return response;
  } catch (error) {
    const code = backendFailureCode(error);
    console.error('Backend proxy unavailable:', code);
    return NextResponse.json({ message: code === 'BACKEND_TIMEOUT'
      ? 'The service is taking too long to respond. It may be starting up. Please wait a minute and try again.'
      : 'The service is unavailable. Please try again.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
  }
}
export { proxy as GET, proxy as POST, proxy as PATCH };
