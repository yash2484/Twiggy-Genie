"use client";

import { Check, Copy, Share, Users } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
import { Problem } from "./slip";

interface Group {
  code: string;
  friends: { id: string; name: string; portions: number }[];
}

interface FriendsProps {
  group: Group | null;
  /** Friends pick from the restaurant on the ticket, so there has to be one. */
  canOpen: boolean;
  pending: boolean;
  problem: string | null;
  onOpen: () => void;
  onClose: () => void;
  onRemove: (memberId: string) => void;
}

/** The host's half of a group order, on the ticket it belongs to. */
export function Friends({ group, canOpen, problem, ...actions }: FriendsProps) {
  if (!group && !canOpen) return null;
  return (
    <>
      {group ? (
        <Shared group={group} {...actions} />
      ) : (
        <Button
          variant="carbon"
          className="mt-2 w-full"
          pending={actions.pending}
          onClick={actions.onOpen}
        >
          {!actions.pending && <Users aria-hidden size={17} />}
          Order with friends
        </Button>
      )}
      {problem && <Problem>{problem}</Problem>}
    </>
  );
}

const EVERYONE = "everyone";

function Shared({
  group,
  pending,
  onClose,
  onRemove,
}: Pick<FriendsProps, "pending" | "onClose" | "onRemove"> & { group: Group }) {
  /** Whose dishes are about to come off. Nobody loses what they picked to a single tap. */
  const [asking, setAsking] = useState<string | null>(null);
  const picked = group.friends.reduce((sum, friend) => sum + friend.portions, 0);
  // A friend can empty their list while we are asking, and then there is nothing to ask about.
  const asks = (who: string, portions: number) => asking === who && portions > 0;

  function remove(who: string, portions: number, act: () => void) {
    if (portions > 0 && asking !== who) return setAsking(who);
    setAsking(null);
    act();
  }

  return (
    <section aria-label="Friends" className="mt-6 border-carbon/25 border-t border-dashed pt-4">
      <h3 className="text-lg">Ordering with friends</h3>
      <p className="mt-1 text-carbon-soft text-sm leading-snug">
        Anyone with this link can add dishes until you order. You pay for all of them.
      </p>
      <InviteLink url={`${window.location.origin}/join/${group.code}`} />
      <ul aria-live="polite" className="mt-3 divide-y divide-dashed divide-carbon/25">
        {group.friends.map(({ id, name, portions }) => (
          <li key={id} className="flex min-h-12 items-center justify-between gap-3 py-1.5">
            <span className="wrap-anywhere min-w-0 leading-snug">
              <span className="font-semibold">{name}</span>{" "}
              <span className="numeric text-carbon-soft text-sm">{dishes(portions)}</span>
            </span>
            <span className="flex shrink-0 gap-1">
              {asks(id, portions) && (
                <Button size="sm" variant="carbon" onClick={() => setAsking(null)}>
                  Keep
                </Button>
              )}
              <Button
                size="sm"
                variant="carbon"
                disabled={pending}
                aria-label={
                  asks(id, portions)
                    ? `Yes, take ${name}'s dishes off`
                    : `Remove ${name} from the group`
                }
                onClick={() => remove(id, portions, () => onRemove(id))}
              >
                {asks(id, portions) ? "Take dishes off" : "Remove"}
              </Button>
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex gap-2">
        <Button
          variant="carbon"
          className="flex-1"
          pending={pending}
          onClick={() => remove(EVERYONE, picked, onClose)}
        >
          {asks(EVERYONE, picked) ? "Yes, stop sharing" : "Stop sharing"}
        </Button>
        {asks(EVERYONE, picked) && (
          <Button variant="carbon" className="flex-1" onClick={() => setAsking(null)}>
            Keep sharing
          </Button>
        )}
      </div>
      {/* Below the buttons, so that asking does not push the answer off a short screen. */}
      {asks(EVERYONE, picked) && (
        <p role="status" className="mt-3 text-sm leading-snug">
          Everything your friends picked comes off this ticket, and the link stops working.
        </p>
      )}
    </section>
  );
}

function dishes(count: number): string {
  if (count === 0) return "nothing yet";
  return `${count} ${count === 1 ? "dish" : "dishes"}`;
}

function InviteLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The browser said no. The address is in the box, selectable by hand.
    }
  }

  return (
    <div className="mt-3 space-y-2">
      <input
        readOnly
        aria-label="Link for your friends"
        value={url}
        onFocus={(event) => event.target.select()}
        className="narrow min-h-11 w-full text-ellipsis rounded-control border border-carbon/45 bg-transparent px-3 text-sm"
      />
      <div className="flex gap-2">
        <Button variant="carbon" className="flex-1" onClick={copy}>
          {copied ? <Check aria-hidden size={17} /> : <Copy aria-hidden size={17} />}
          <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
        </Button>
        {"share" in navigator && (
          <Button
            variant="carbon"
            className="flex-1"
            // Closing the share sheet rejects, and that is not a problem to report.
            onClick={() => navigator.share({ title: "Order with me", url }).catch(() => {})}
          >
            <Share aria-hidden size={17} />
            Send link
          </Button>
        )}
      </div>
    </div>
  );
}
