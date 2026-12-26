import Link from "next/link";

export default function NotFound() {
  return <div className="wrap page"><div className="empty"><h1>Off the trail</h1><p>This page isn&rsquo;t here. It may have moved, or left the shop.</p><Link className="btn" href="/shop">Back to the shop</Link></div></div>;
}
