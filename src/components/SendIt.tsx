import { mailLink, smsLink, type Message } from "@/lib/message";
import { Icon } from "./icons";

/** Two buttons that open the person's own messages or mail app with the words already written. */
export function SendIt({ to, message, quiet }: { to: { email: string; phone: string }; message: Message; quiet?: boolean }) {
  return (
    <div className="pair">
      <a className={`btn ${quiet ? "quiet" : ""}`} href={smsLink(to.phone, message)}><Icon name="text" size={19} />Text</a>
      <a className="btn quiet" href={mailLink(to.email, message)}><Icon name="mail" size={19} />Email</a>
    </div>
  );
}
