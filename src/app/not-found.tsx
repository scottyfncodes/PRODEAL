import Link from "next/link";
import { Wordmark } from "@/components/Wordmark";

export default function NotFound() {
  return <main className="wrap page"><Wordmark className="lone-mark" /><div className="empty"><h1>Off the trail</h1><p>There&rsquo;s nothing at this address.</p><Link className="btn" href="/">Go to PRODEAL</Link></div></main>;
}
