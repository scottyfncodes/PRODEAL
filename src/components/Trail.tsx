import type { GearStatus } from "@prisma/client";
import { FLOW, STATUS_LABEL } from "@/lib/gear-status";
import { dayShort } from "@/lib/text";

/** Where a request is, start to finish. */
export function Trail({ status, events }: { status: GearStatus; events: { status: GearStatus | null; createdAt: Date }[] }) {
  const at = FLOW.indexOf(status as (typeof FLOW)[number]);
  const when = (s: GearStatus) => events.findLast((e) => e.status === s)?.createdAt;
  return (
    <ol className="trail" role="list">
      {FLOW.map((s, i) => {
        const date = i <= at ? when(s) : undefined;
        return <li key={s} data-done={i <= at || undefined} data-now={i === at || undefined} aria-current={i === at ? "step" : undefined}><span>{STATUS_LABEL[s]}</span>{date && <time dateTime={date.toISOString()}>{dayShort(date)}</time>}</li>;
      })}
    </ol>
  );
}

const TONE: Partial<Record<GearStatus, string>> = { QUOTED: "act", DECLINED: "off", COMPLETED: "off" };
const OWNER_TONE: Partial<Record<GearStatus, string>> = { REQUESTED: "act", ACCEPTED: "act", PAID: "act", DECLINED: "off", COMPLETED: "off" };
export const Status = ({ status, owner }: { status: GearStatus; owner?: boolean }) => <span className="status" data-tone={(owner ? OWNER_TONE : TONE)[status]}>{STATUS_LABEL[status]}</span>;
