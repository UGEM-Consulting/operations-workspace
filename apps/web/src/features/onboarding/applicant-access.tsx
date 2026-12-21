'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, Notice } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/field';
import { PendingHint } from '@/components/ui/pending-hint';
import { ApiError, errorMessage, mutate } from '@/lib/client-api';
import { markApplicantVerified } from '@/lib/applicant-session';
// The API reports how codes are delivered, so this guidance always matches its real behaviour.
type Delivery = 'email' | 'manual';
const codeGuidance: Record<Delivery, string> = {
 email: 'Check your inbox for an email with your 8-digit code. It expires in 10 minutes. If it has not arrived after a few minutes, check your spam folder or select Start again.',
 manual: 'Local development: issue a code for the reference above with npm run verification:demo -- followed by the reference.',
};

/**
 * Email verification: begin (email plus invitation token or application reference), then the 8-digit code.
 * Used by the invitation and resume pages and by the in-place re-verification dialog on the application form.
 * The invitation token stays in memory only.
 */
export function VerifyAccess({ token, applicationId, email, onVerified }: { token?: string; applicationId?: string; email?: string | null; onVerified: () => void }) {
 const [challenge,setChallenge] = useState(''), [delivery,setDelivery] = useState<Delivery>('email'), [message,setMessage] = useState(''), [busy,setBusy] = useState(false), [failed,setFailed] = useState(false);
 // One open application per email (AlreadyHereSecondApplicationPhoneScreen): the API answers 409 after the right code.
 const [second,setSecond] = useState('');
 // Section 82 (HereNowStoppedAtCodeScreen, HereNowStoppedExpectedLinkScreen, HereNowWelcomeBackScreen): someone who works here now
 // is refused after the right code, about their own record only; a link for one expected email has nothing else to try. Someone
 // who left is welcomed back and continues.
 const [stop,setStop] = useState<{ title: string; message: string; expected: boolean } | null>(null), [welcome,setWelcome] = useState(false);
 const code = useRef<HTMLInputElement>(null);
 // Move focus to the code as soon as it is requested, so keyboard and screen-reader users land on the next step.
 useEffect(() => { if (challenge) code.current?.focus(); }, [challenge]);
 async function begin(event: React.FormEvent<HTMLFormElement>) {
  event.preventDefault();setBusy(true);setFailed(false);setMessage('');const data=new FormData(event.currentTarget);
  try {const result=await mutate<{challengeId:string;delivery?:string;message:string}>('applicant/begin','POST',{ email:data.get('email'), ...(token ? {token} : {applicationId:data.get('applicationId')}) });setChallenge(result.challengeId);setDelivery(result.delivery==='manual'?'manual':'email');setMessage(result.message);}
  catch(error){setFailed(true);setMessage(errorMessage(error,'Verification unavailable. Please try again.'));}finally{setBusy(false);}
 }
 async function verify(event: React.FormEvent<HTMLFormElement>) {
  event.preventDefault();setBusy(true);setFailed(false);setMessage('');setSecond('');const data=new FormData(event.currentTarget);
  try {const result=await mutate<{applicationId:string;welcomeBack?:boolean}>('applicant/verify','POST',{challengeId:challenge,code:data.get('code')});markApplicantVerified();if(result?.welcomeBack){setWelcome(true);return;}onVerified();}
  catch(error){if(error instanceof ApiError&&error.status===409){const code=error.reason?.code;
   if(code==='ALREADY_HERE'||code==='ALREADY_HERE_EXPECTED'){setStop({title:error.reason?.title??'You’re already in the UGEM workspace',message:error.message,expected:code==='ALREADY_HERE_EXPECTED'});return;}
   setSecond(error.message);return;}setFailed(true);setMessage(errorMessage(error,'Invalid or expired verification.'));}finally{setBusy(false);}
 }
 function startAgain(){setChallenge('');setMessage('');setFailed(false);setSecond('');setStop(null);}
 if(welcome) return <div className="space-y-4"><Alert tone="info" title="Welcome back to UGEM"><p>We have your earlier record. Fill in this application as usual; your manager links it to your earlier record when they review it.</p></Alert>
  <Button onClick={onVerified}>Continue</Button></div>;
 // The code is used up and the link stays unclaimed: the code field and Continue go, and the one way on is another email.
 if(stop) return <div className="space-y-4"><Alert tone="info" title={stop.title}><p>{stop.message}</p></Alert>
  {!stop.expected&&<Button variant="outline" onClick={startAgain}>Use a different email</Button>}</div>;
 return <div className="space-y-4">
  {!challenge ? <form onSubmit={begin}><fieldset disabled={busy} className="space-y-4">
   <Input label="Personal email" name="email" type="email" placeholder="name@example.com" required maxLength={254} autoComplete="email" autoCapitalize="none" spellCheck={false} defaultValue={email ?? undefined} width="md"/>
   {!token && <Input label="Application reference" name="applicationId" required maxLength={36} placeholder="Reference saved after verification" autoComplete="off" autoCapitalize="none" spellCheck={false} defaultValue={applicationId} readOnly={!!applicationId} width="md"/>}
   <Button disabled={busy}>{busy?'Requesting…':'Send verification code'}</Button></fieldset></form>
  : <form onSubmit={verify}><fieldset disabled={busy} className="space-y-4">{delivery==='manual'&&<><p className="text-sm">Verification reference (expires in 10 minutes):</p><p className="break-all rounded-md bg-muted p-3 font-mono text-sm">{challenge}</p></>}<p className="text-sm text-muted-foreground">{codeGuidance[delivery]}</p>
   <Input ref={code} label="Verification code" name="code" inputMode="numeric" pattern="[0-9]{8}" minLength={8} maxLength={8} autoComplete="one-time-code" required width="sm"/>
   {second&&<Alert tone="warning" title="You already have an application"><p>{second}</p></Alert>}
   <div className="flex flex-wrap gap-3"><Button disabled={busy||!!second}>{busy?'Verifying…':'Continue securely'}</Button><Button type="button" variant="ghost" onClick={startAgain}>{second?'Use a different email':'Start again'}</Button></div></fieldset></form>}
  <PendingHint pending={busy}/>
  <Notice message={message} error={failed}/>
 </div>;
}

export function ApplicantAccess({ token }: { token?: string }) {
 const router = useRouter();
 return <Card className="space-y-5 p-6 sm:p-8"><h1 className="text-2xl font-normal">{token ? 'Your dispatcher invitation' : 'Resume your application'}</h1><p className="text-sm text-muted-foreground">Verify your personal email before accessing application information. If your manager specified an expected email, use that exact address. We will send you an 8-digit code.</p>
 <VerifyAccess token={token} onVerified={()=>router.replace('/apply/draft')}/>
 <p className="text-sm text-muted-foreground">Expired, revoked, or invalid invitations cannot be used. Contact your manager for a new invitation.</p><Link className="text-sm text-primary underline" href={token ? '/apply/resume' : '/apply/draft'}>{token ? 'Already verified? Resume a saved draft' : 'Continue with an existing verified session'}</Link></Card>;
}
