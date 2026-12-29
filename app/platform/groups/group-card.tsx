"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  addCompanyAction,
  addViewerAction,
  createGroupAction,
  deleteGroupAction,
  removeCompanyAction,
  removeViewerAction,
  updateGroupAction,
} from "./actions";

export interface GroupPerson { id: string; name: string; company: string }
interface Named { id: string; name: string }
type Run = (work: () => Promise<{ ok: boolean; error?: string }>, done?: () => void) => void;

function useRun(): { pending: boolean; error: string | null; run: Run } {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return {
    pending,
    error,
    run: (work, done) => {
      setError(null);
      start(async () => {
        try {
          const r = await work();
          if (r.ok) done?.();
          else setError(r.error ?? "That didn't save. Try again.");
        } catch {
          setError("That didn't save. Try again.");
        }
      });
    },
  };
}

const ErrorLine = ({ error }: { error: string | null }) =>
  error ? <p role="alert" className="text-sm text-danger-foreground">{error}</p> : null;

export function NewGroup() {
  const [name, setName] = useState("");
  const { pending, error, run } = useRun();
  return (
    <form
      className="space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => createGroupAction(name), () => setName(""));
      }}
    >
      <label htmlFor="new-group" className="block text-sm font-medium">New group</label>
      <div className="flex max-w-md gap-2">
        <Input id="new-group" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. HG Care" required />
        <Button type="submit" disabled={pending || !name.trim()}>Add</Button>
      </div>
      <ErrorLine error={error} />
    </form>
  );
}

/** Pick one from a list and add it. */
function Adder({ id, label, options, pending, onAdd }: { id: string; label: string; options: Named[]; pending: boolean; onAdd: (id: string, done: () => void) => void }) {
  const [picked, setPicked] = useState("");
  // A pick that has since left the list (just added) counts as none.
  const value = options.some((o) => o.id === picked) ? picked : "";
  return (
    <div className="flex gap-2">
      <select id={id} aria-label={label} value={value} onChange={(e) => setPicked(e.target.value)} className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm">
        <option value="">{label}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
      <Button type="button" variant="outline" disabled={pending || !value} onClick={() => onAdd(value, () => setPicked(""))}>Add</Button>
    </div>
  );
}

export function GroupCard({ group, companies, freeCompanies, viewers, otherPeople }: {
  group: { id: string; name: string; showsNames: boolean };
  companies: Named[];
  freeCompanies: Named[];
  viewers: GroupPerson[];
  otherPeople: GroupPerson[];
}) {
  const { pending, error, run } = useRun();
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(group.name);
  const withCompany = (p: GroupPerson) => `${p.name} (${p.company})`;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        {renaming ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => updateGroupAction(group.id, { name }), () => setRenaming(false));
            }}
          >
            <Input aria-label="Group name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
            <Button type="submit" size="sm" disabled={pending}>Save</Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setName(group.name); setRenaming(false); }}>Cancel</Button>
          </form>
        ) : (
          <CardTitle>{group.name}</CardTitle>
        )}
        <div className="flex gap-2">
          {companies.length > 1 && <Link href={`/platform/groups/${group.id}/move`} className={buttonVariants({ size: "sm", variant: "outline" })}>Move carers</Link>}
          {!renaming && <Button size="sm" variant="ghost" onClick={() => setRenaming(true)}>Rename</Button>}
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => {
              if (window.confirm(`Delete the group ${group.name}? Its companies stay exactly as they are, but nobody can see them together any more.`)) {
                run(() => deleteGroupAction(group.id));
              }
            }}
          >
            Delete group
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <ErrorLine error={error} />
        <div className="grid gap-6 md:grid-cols-2">
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Companies</h3>
            <ul className="divide-y rounded-lg border">
              {companies.length === 0 && <li className="px-3 py-2.5 text-sm text-muted-foreground">No companies yet.</li>}
              {companies.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                  <Link href={`/platform/organisations/${c.id}`} className="font-medium hover:underline">{c.name}</Link>
                  <Button size="sm" variant="ghost" disabled={pending} aria-label={`Take ${c.name} out of the group`} onClick={() => run(() => removeCompanyAction(group.id, c.id))}>Remove</Button>
                </li>
              ))}
            </ul>
            <Adder id={`company-${group.id}`} label="Choose a company" options={freeCompanies} pending={pending} onAdd={(id, done) => run(() => addCompanyAction(group.id, id), done)} />
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold">Who can see the whole group</h3>
            <ul className="divide-y rounded-lg border">
              {viewers.length === 0 && <li className="px-3 py-2.5 text-sm text-muted-foreground">Nobody yet.</li>}
              {viewers.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                  <span><span className="font-medium">{p.name}</span> <span className="text-muted-foreground">{p.company}</span></span>
                  <Button size="sm" variant="ghost" disabled={pending} aria-label={`Stop ${p.name} seeing the group`} onClick={() => run(() => removeViewerAction(group.id, p.id))}>Remove</Button>
                </li>
              ))}
            </ul>
            <Adder id={`viewer-${group.id}`} label="Choose a manager or office worker" options={otherPeople.map((p) => ({ id: p.id, name: withCompany(p) }))} pending={pending} onAdd={(id, done) => run(() => addViewerAction(group.id, id), done)} />
          </section>
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5"
            checked={group.showsNames}
            disabled={pending}
            onChange={(e) => {
              const on = e.target.checked;
              run(() => updateGroupAction(group.id, { showsNames: on }));
            }}
          />
          <span>
            <span className="font-medium">Show staff by name</span>
            <span className="block text-muted-foreground">Off, they see each company&apos;s totals only. For franchises, turn this on once each one has agreed.</span>
          </span>
        </label>
      </CardContent>
    </Card>
  );
}
