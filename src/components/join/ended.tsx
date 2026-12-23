import Link from "next/link";
import { buttonClass } from "../ui/button";
import { JoinColumn } from "./join-shell";

export function LinkEnded() {
  return (
    <JoinColumn>
      <h1 className="text-3xl">This link has stopped working</h1>
      <p className="mt-3 max-w-prose text-ink-soft text-lg">
        A group link ends when the order is placed, when the person who sent it stops sharing, or
        after 24 hours. Ask them for a new one.
      </p>
      <Link href="/" className={`${buttonClass("secondary")} mt-7`}>
        Order something yourself
      </Link>
    </JoinColumn>
  );
}

export function OwnLink() {
  return (
    <JoinColumn>
      <h1 className="text-3xl">This is your own link</h1>
      <p className="mt-3 max-w-prose text-ink-soft text-lg">
        Send it to your friends. What they pick shows up on your ticket, under their name.
      </p>
      <Link href="/" className={`${buttonClass()} mt-7`}>
        Back to your ticket
      </Link>
    </JoinColumn>
  );
}
