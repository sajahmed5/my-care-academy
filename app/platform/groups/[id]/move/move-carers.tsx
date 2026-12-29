"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { movePeopleAction } from "./actions";

export interface Mover {
  id: string;
  name: string;
  email: string | null;
  left: boolean;
  courses: number;
  completed: number;
  /** The company's own records of them, which stop a move. */
  stoppedBy: string[];
}
interface Company { id: string; name: string; myRoster: boolean }

const SELECT = "h-11 w-full rounded-lg border bg-background px-3 text-sm";
const carers = (n: number) => `${n} ${n === 1 ? "carer" : "carers"}`;

export function MoveCarers({ companies, from, movers }: { companies: Company[]; from: string; movers: Mover[] }) {
  const router = useRouter();
  const [to, setTo] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const source = companies.find((c) => c.id === from);
  const target = companies.find((c) => c.id === to);
  const q = query.trim().toLowerCase();
  const shown = movers.filter((m) => !q || m.name.toLowerCase().includes(q) || (m.email ?? "").toLowerCase().includes(q));
  const canMove = shown.filter((m) => m.stoppedBy.length === 0);
  // Counted from the list as it is now: someone moved since has left it.
  const chosen = movers.filter((m) => picked.has(m.id) && m.stoppedBy.length === 0);
  const allPicked = canMove.length > 0 && canMove.every((m) => picked.has(m.id));
  const losesMyRoster = !!source?.myRoster && !!target && !target.myRoster;

  const toggle = (ids: string[], on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });

  function move() {
    if (!source || !target || chosen.length === 0) return;
    const warning = losesMyRoster ? ` ${target.name} isn't linked to MyRoster, so their training will stop showing there.` : "";
    if (!window.confirm(`Move ${carers(chosen.length)} from ${source.name} to ${target.name}?${warning}`)) return;
    setMessage(null);
    start(async () => {
      try {
        const r = await movePeopleAction(source.id, target.id, chosen.map((m) => m.id));
        setMessage(r.ok ? { ok: true, text: `${carers(r.moved ?? 0)} moved to ${target.name}.` } : { ok: false, text: r.error ?? "Nobody was moved. Try again." });
        if (r.ok) setPicked(new Set());
      } catch {
        setMessage({ ok: false, text: "We couldn't tell whether that worked. Refresh before trying again." });
      }
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <label htmlFor="move-from" className="block text-sm font-medium">From</label>
          <select id="move-from" className={SELECT} value={from} onChange={(e) => router.push(e.target.value ? `?from=${e.target.value}` : "?")}>
            <option value="">Choose a company</option>
            {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="move-to" className="block text-sm font-medium">To</label>
          <select id="move-to" className={SELECT} value={to} onChange={(e) => setTo(e.target.value)} disabled={!from}>
            <option value="">Choose a company</option>
            {companies.filter((c) => c.id !== from).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </div>

      {losesMyRoster && (
        <p role="note" className="max-w-3xl rounded-lg border bg-muted px-3 py-2.5 text-sm font-medium">
          {source!.name} is linked to MyRoster and {target!.name} isn&apos;t. Anyone moved will stop showing their training in MyRoster.
        </p>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`text-sm font-medium ${message.ok ? "text-foreground" : "text-danger-foreground"}`}>{message.text}</p>
      )}

      {source && (movers.length === 0 ? (
        <p className="text-sm text-muted-foreground">{source.name} has no carers.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Input aria-label="Search carers" placeholder="Search by name or email" value={query} onChange={(e) => setQuery(e.target.value)} className="max-w-xs" />
            <Button type="button" disabled={pending || !target || chosen.length === 0} onClick={move}>
              {pending ? "Moving…" : chosen.length ? `Move ${carers(chosen.length)}` : "Move"}
            </Button>
          </div>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th scope="col" className="w-12 px-4 py-3">
                    <input type="checkbox" className="size-5 align-middle" aria-label="Choose everyone shown" checked={allPicked} disabled={canMove.length === 0} onChange={(e) => toggle(canMove.map((m) => m.id), e.target.checked)} />
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">Carer</th>
                  <th scope="col" className="px-3 py-3 text-right font-medium">Courses</th>
                  <th scope="col" className="px-4 py-3 text-right font-medium">Completed</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {shown.length === 0 && <tr><td colSpan={4} className="px-4 py-4 text-muted-foreground">Nobody matches that.</td></tr>}
                {shown.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-2.5">
                      <input type="checkbox" className="size-5 align-middle" aria-label={`Choose ${m.name}`} checked={picked.has(m.id) && m.stoppedBy.length === 0} disabled={m.stoppedBy.length > 0} onChange={(e) => toggle([m.id], e.target.checked)} />
                    </td>
                    <th scope="row" className="px-3 py-2.5 text-left font-normal">
                      <span className="font-medium">{m.name}</span>{m.left && <span className="text-muted-foreground"> (deactivated)</span>}
                      <span className="block text-muted-foreground">{m.email}</span>
                      {m.stoppedBy.length > 0 && <span className="block text-danger-foreground">Can&apos;t be moved. {source.name} holds other records about them: {m.stoppedBy.join(", ")}.</span>}
                    </th>
                    <td className="px-3 py-2.5 text-right tabular-nums">{m.courses}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{m.completed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ))}
    </div>
  );
}
