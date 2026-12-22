"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { api, type TokenInfo } from "@/client/api";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { CopyBlock } from "./copy-block";

export function Connect({
  endpoint,
  tools,
}: {
  endpoint: string;
  tools: { name: string; title: string }[];
}) {
  const [secret, setSecret] = useState<string | null>(null);
  return (
    <div className="px-4 pt-6 pb-16 sm:px-6">
      <h1 className="text-3xl">Order from another assistant</h1>
      <p className="mt-2 max-w-prose text-ink-soft">
        Claude, Cursor or anything else that speaks MCP can order for you here. It gets the same
        tools Genie uses, and your diet, allergies and budget hold there too.
      </p>
      <div className="mt-8 max-w-2xl space-y-10">
        <Tokens secret={secret} onSecret={setSecret} />
        <Setup endpoint={endpoint} token={secret ?? "YOUR_TOKEN"} />
        <section aria-labelledby="tools-heading">
          <h2 id="tools-heading" className="text-xl">
            What it can do
          </h2>
          <p className="mt-1.5 text-ink-soft">
            Placing an order needs a confirmation id that only a preview gives out. Orders above
            ₹2,000 need a second one.
          </p>
          <ul className="mt-3 divide-y divide-line border-line border-y">
            {tools.map(({ name, title }) => (
              <li
                key={name}
                className="flex flex-wrap items-baseline justify-between gap-x-6 py-2.5"
              >
                <span>{title}</span>
                <code className="text-ink-soft text-sm">{name}</code>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Tokens({
  secret,
  onSecret,
}: {
  secret: string | null;
  onSecret: (token: string) => void;
}) {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["tokens"] });
  const [label, setLabel] = useState("");
  const { data } = useQuery({ queryKey: ["tokens"], queryFn: api.tokens });
  const create = useMutation({
    mutationFn: api.createToken,
    onSuccess: ({ token }) => {
      onSecret(token);
      setLabel("");
      return refresh();
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (label.trim() !== "") create.mutate(label.trim());
  }

  return (
    <section aria-labelledby="token-heading">
      <h2 id="token-heading" className="text-xl">
        Your access tokens
      </h2>
      <p className="mt-1.5 text-ink-soft">
        A token lets an assistant order as you for 90 days. Revoke it here at any time.
      </p>
      <form onSubmit={onSubmit} className="mt-4 flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-60">
          <Field
            label="Name"
            value={label}
            maxLength={40}
            placeholder="Claude on my laptop"
            onChange={(event) => setLabel(event.target.value)}
            error={create.error?.message}
          />
        </div>
        <Button
          type="submit"
          className="min-h-12"
          pending={create.isPending}
          disabled={label.trim() === ""}
        >
          Create token
        </Button>
      </form>
      {secret && (
        <div className="mt-5">
          <p className="mb-2 font-semibold">Copy it now. It will not be shown again.</p>
          <CopyBlock label="token" text={secret} />
        </div>
      )}
      {data && data.tokens.length > 0 && (
        <ul className="mt-5 divide-y divide-line border-line border-y">
          {data.tokens.map((token) => (
            <TokenRow key={token.id} token={token} onRevoked={refresh} />
          ))}
        </ul>
      )}
    </section>
  );
}

const day = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

function TokenRow({ token, onRevoked }: { token: TokenInfo; onRevoked: () => void }) {
  const revoke = useMutation({ mutationFn: api.revokeToken, onSettled: onRevoked });
  return (
    <li className="flex items-center justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <p className="truncate font-semibold">{token.label}</p>
        <p className="numeric text-ink-soft text-sm">
          Works until {day.format(new Date(token.expires_at))}
        </p>
      </div>
      <Button
        variant="danger"
        size="sm"
        pending={revoke.isPending}
        onClick={() => revoke.mutate(token.id)}
      >
        Revoke
      </Button>
    </li>
  );
}

function Setup({ endpoint, token }: { endpoint: string; token: string }) {
  const config = JSON.stringify(
    {
      mcpServers: {
        twiggy: { type: "http", url: endpoint, headers: { Authorization: `Bearer ${token}` } },
      },
    },
    null,
    2,
  );
  return (
    <section aria-labelledby="setup-heading">
      <h2 id="setup-heading" className="text-xl">
        Connect it
      </h2>
      <div className="mt-4 space-y-5">
        <div>
          <h3 className="mb-2 font-semibold text-base">Claude Code</h3>
          <CopyBlock
            label="Claude Code command"
            text={`claude mcp add --transport http twiggy ${endpoint} --header "Authorization: Bearer ${token}"`}
          />
        </div>
        <div>
          <h3 className="mb-2 font-semibold text-base">
            Cursor and other clients with a JSON config
          </h3>
          <CopyBlock label="JSON config" text={config} />
        </div>
      </div>
    </section>
  );
}
