"use client";

import { useActionState } from "react";
import { invite, newLink, type InviteState } from "@/app/actions/admin";
import { CopyButton } from "../CopyButton";
import { smsLink } from "@/lib/message";
import { Result } from "../forms";

const LinkBox = ({ state }: { state: InviteState }) => state.link ? <div className="linkbox"><code>{state.link}</code><div className="pair"><a className="btn small" href={smsLink("", { subject: "", body: `Here’s your way into PRODEAL. The link works once: ${state.link}` })}>Text it</a><CopyButton text={state.link} label="Copy the invitation link">Copy link</CopyButton></div></div> : null;

export function InviteForm({ emailOn }: { emailOn: boolean }) {
  const [state, run, pending] = useActionState(invite, {} as InviteState);
  return (
    <form className="form" action={run} key={state.done ? state.at : "form"}>
      <label className="field"><span>Name</span><input name="name" type="text" maxLength={80} required autoComplete="off" /></label>
      <label className="field"><span>Email</span><input name="email" type="email" autoCapitalize="none" required autoComplete="off" /></label>
      <label className="field"><span>They can</span><select name="role"><option value="CUSTOMER">Browse and request</option><option value="ADMIN">Run the dashboard too</option></select></label>
      {emailOn ? <label className="check"><input type="checkbox" name="send" defaultChecked />Email the invitation</label> : <p className="muted small">You&rsquo;ll get a link to text them.</p>}
      <Result state={state} />
      <LinkBox state={state} />
      <div className="form-foot"><button className="btn" disabled={pending}>{pending ? "Inviting" : "Invite"}</button></div>
    </form>
  );
}

export function NewLink({ userId }: { userId: string }) {
  const [state, run, pending] = useActionState(newLink.bind(null, userId), {} as InviteState);
  return <form className="form" action={run}><Result state={state} /><LinkBox state={state} />{!state.link && <button className="btn quiet small" disabled={pending}>New sign-in link</button>}</form>;
}
