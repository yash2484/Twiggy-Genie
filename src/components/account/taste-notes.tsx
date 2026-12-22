"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { api } from "@/client/api";

/** Everything Genie has noted about the user's taste, each one removable. */
export function TasteNotes() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["notes"], queryFn: api.notes });
  const forget = useMutation({
    mutationFn: api.forgetNote,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["notes"] }),
  });
  if (!data) return null;
  return (
    <section aria-labelledby="notes-heading" className="mt-12 max-w-xl border-line border-t pt-6">
      <h2 id="notes-heading" className="text-xl">
        What Genie remembers
      </h2>
      <p className="mt-1.5 text-ink-soft">
        {data.notes.length === 0
          ? "Nothing yet. Tell Genie something like “I like it very spicy” and it will show up here."
          : "Tastes you mentioned in chat. They steer suggestions and never loosen the rules above."}
      </p>
      {data.notes.length > 0 && (
        <ul className="mt-3 divide-y divide-line border-line border-y">
          {data.notes.map(({ id, note }) => (
            <li key={id} className="flex min-h-12 items-center justify-between gap-3">
              <span className="py-2">{note}</span>
              <button
                type="button"
                disabled={forget.isPending}
                onClick={() => forget.mutate(id)}
                className="grid size-11 shrink-0 place-items-center rounded-control text-ink-soft transition-colors hover:bg-danger-soft hover:text-danger"
              >
                <X aria-hidden size={18} />
                <span className="sr-only">Forget “{note}”</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
