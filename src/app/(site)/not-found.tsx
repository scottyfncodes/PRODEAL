import Link from "next/link";

export default function NotFound() {
  return <div className="wrap page"><div className="empty"><h1>Off the trail</h1><p>This page isn&rsquo;t here. It may have moved, or the brand left the directory.</p><Link className="btn" href="/">See the brands</Link></div></div>;
}
