"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { COURSE_PROGRESS_PATH } from "@/lib/bespoke/course-progress";

/**
 * What the report is run for: organisations from a tick list, and whether to
 * include people who are no longer active. A plain GET form, so the choice is
 * in the address and the report runs only when the button is pressed.
 */
export function ChooseForm({ organisations, chosen, includeInactive }: { organisations: { id: string; name: string }[]; chosen: string[]; includeInactive: boolean }) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(chosen));
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const all = organisations.length > 0 && ticked.size === organisations.length;

  useEffect(() => {
    // Back to this page from the browser's memory: the button is ready again.
    const ready = () => setRunning(false);
    window.addEventListener("pageshow", ready);
    return () => window.removeEventListener("pageshow", ready);
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  const toggle = (id: string) =>
    setTicked((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const names = organisations.filter((o) => ticked.has(o.id)).map((o) => o.name);
  const summary = names.length === 0 ? "Choose organisations…" : all ? `All ${names.length} organisations` : names.length <= 2 ? names.join(", ") : `${names.length} organisations`;

  return (
    <form action={COURSE_PROGRESS_PATH} method="get" onSubmit={() => setRunning(true)} className="flex flex-wrap items-end gap-x-6 gap-y-4 rounded-card border bg-card p-5">
      {all ? <input type="hidden" name="org" value="all" /> : [...ticked].map((id) => <input key={id} type="hidden" name="org" value={id} />)}
      <div ref={box} className="relative w-full sm:w-96">
        <span id="org-label" className="mb-1.5 block text-sm font-semibold">
          Organisations
        </span>
        <button
          ref={button}
          type="button"
          aria-expanded={open}
          aria-controls="org-list"
          aria-labelledby="org-label org-summary"
          onClick={() => setOpen(!open)}
          className="flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-input bg-background px-3 text-left text-[15px]"
        >
          <span id="org-summary" className={`truncate ${names.length ? "" : "text-muted-foreground"}`}>
            {summary}
          </span>
          <ChevronDown className={`size-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
        </button>
        {open && (
          <fieldset id="org-list" className="absolute z-30 mt-1 max-h-80 w-full overflow-y-auto rounded-xl border bg-card p-1.5 shadow-lg">
            <legend className="sr-only">Organisations</legend>
            <label className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg border-b px-2.5 font-semibold hover:bg-muted">
              <input type="checkbox" checked={all} onChange={() => setTicked(new Set(all ? [] : organisations.map((o) => o.id)))} className="size-4 accent-primary" />
              Select all
            </label>
            {organisations.map((o) => (
              <label key={o.id} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-lg px-2.5 hover:bg-muted">
                <input type="checkbox" checked={ticked.has(o.id)} onChange={() => toggle(o.id)} className="size-4 accent-primary" />
                {o.name}
              </label>
            ))}
          </fieldset>
        )}
      </div>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px]">
        <input type="checkbox" name="inactive" value="1" defaultChecked={includeInactive} className="size-4 accent-primary" />
        Include inactive users
      </label>
      <Button type="submit" disabled={ticked.size === 0 || running} className="h-11! px-5 text-[15px]">
        <Play className="size-4" aria-hidden />
        {running ? "Running…" : "View report"}
      </Button>
    </form>
  );
}
