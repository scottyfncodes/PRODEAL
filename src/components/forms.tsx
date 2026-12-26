"use client";

import { startTransition, useActionState, useEffect, useRef, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/forms";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function Submit({ children, busy = "One moment", className = "btn", ...rest }: { children: ReactNode; busy?: string; className?: string; name?: string; value?: string; formAction?: (form: FormData) => void | Promise<void> }) {
  const { pending } = useFormStatus();
  return <button type="submit" className={className} disabled={pending} {...rest}>{pending ? busy : children}</button>;
}

export function Result({ state }: { state: FormState }) {
  const box = useRef<HTMLParagraphElement>(null);
  // On a long form the message can be off screen: bring it into view.
  useEffect(() => { if (state.at) box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [state.at]);
  if (state.error) return <p key={state.at} ref={box} className="notice bad" role="alert">{state.error}</p>;
  if (state.done) return <p key={state.at} ref={box} className="notice good" role="status">{state.done}</p>;
  return null;
}

/** A form wired to a server action, with its result shown above the button. Keeps what was typed when something is wrong. */
export function ActionForm({ action, children, submit, busy, className = "form", buttonClass, confirm, resetOnDone, footer }: {
  action: Action; children?: ReactNode; submit: ReactNode; busy?: string; className?: string; buttonClass?: string; confirm?: string; resetOnDone?: boolean; footer?: ReactNode;
}) {
  const [state, run, pending] = useActionState(async (before: FormState, data: FormData): Promise<FormState> => {
    try {
      return await action(before, data);
    } catch (error) {
      unstable_rethrow(error); // a redirect, on its way
      return { error: "That didn’t go through. Check your signal and try again. Everything you typed is still here.", at: Date.now() };
    }
  }, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.done && resetOnDone) form.current?.reset(); }, [state.at, state.done, resetOnDone]);
  return (
    <form
      ref={form}
      className={className}
      action={run}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) { e.preventDefault(); return; }
        // React clears a form after its action. Submitting by hand keeps the fields as they were.
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const data = new FormData(e.currentTarget, submitter);
        startTransition(() => run(data));
      }}
    >
      {children}
      <Result state={state} />
      <div className="form-foot">
        <button type="submit" className={buttonClass ?? "btn"} disabled={pending}>{pending ? (busy ?? "One moment") : submit}</button>
        {footer}
      </div>
    </form>
  );
}
