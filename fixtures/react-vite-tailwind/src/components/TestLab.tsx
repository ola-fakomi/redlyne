/**
 * Lab: one labelled specimen per Redlyne feature, for manual checks and the
 * automated run in e2e/. Open with ?tab=lab. Every specimen has a data-testid;
 * keep them stable, the e2e checks select by them.
 */

import React from 'react';
import './lab.css';

function Group({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500">{title}</h2>
      {note && <p className="mt-1 text-xs text-gray-400">{note}</p>}
      <div className="mt-4 flex flex-wrap items-start gap-4">{children}</div>
    </section>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {children}
      <span className="text-[11px] text-gray-400">{label}</span>
    </div>
  );
}

const box = 'h-16 w-28 rounded-xl';

export function TestLab() {
  return (
    <div className="min-h-screen bg-gray-100 p-10">
      <header className="mb-8">
        <h1 className="text-2xl font-bold text-gray-900">Redlyne Lab</h1>
        <p className="mt-1 text-sm text-gray-500">
          One example per feature. Select any of these with Redlyne and check the panel, the Changes tab and the copied prompt.
        </p>
      </header>

      <div className="grid max-w-5xl gap-6">
        <Group title="Fill" note="Pick, hide, remove, and + on the empty one. Check the From value in the prompt.">
          <Item label="Tailwind class (bg-red-500)">
            <button data-testid="fill-tailwind" className="rounded-xl bg-red-500 px-4 py-3 text-sm font-semibold text-white">Tailwind button</button>
          </Item>
          <Item label="Inline style">
            <div data-testid="fill-inline" className={box} style={{ background: '#22c55e' }} />
          </Item>
          <Item label="Hex in CSS (#0ea5e9)">
            <div data-testid="fill-hex" className={`${box} lab-hex-fill`} />
          </Item>
          <Item label="Token var(--brand)">
            <div data-testid="fill-token" className={`${box} lab-token-fill`} />
          </Item>
          <Item label="shadcn token hsl(var(--primary))">
            <div data-testid="fill-shadcn" className={`${box} lab-shadcn-fill`} />
          </Item>
          <Item label="Gradient">
            <div data-testid="fill-gradient" className={`${box} bg-gradient-to-r from-pink-500 to-yellow-400`} />
          </Item>
          <Item label="Image">
            <div data-testid="fill-image" className={`${box} lab-image-fill`} />
          </Item>
          <Item label="No fill (use +)">
            <div data-testid="fill-none" className={`${box} border border-dashed border-gray-300`} />
          </Item>
        </Group>

        <Group title="Pseudo-elements" note="::before (red square) and ::after (teal dot) fills.">
          <Item label="::before and ::after">
            <div data-testid="pseudo" className="lab-pseudo h-20 w-40 rounded-xl bg-gray-50" />
          </Item>
        </Group>

        <Group title="Stroke" note="Pick, hide, remove, and + on the one without a border.">
          <Item label="Tailwind border">
            <div data-testid="stroke-tailwind" className={`${box} border-2 border-gray-300 bg-white`} />
          </Item>
          <Item label="No stroke (use +)">
            <div data-testid="stroke-none" className={`${box} bg-white`} />
          </Item>
        </Group>

        <Group title="Text color">
          <Item label="Tailwind class (text-gray-900)">
            <p data-testid="text-tailwind" className="text-lg font-bold text-gray-900">Heading text</p>
          </Item>
          <Item label="Token var(--brand)">
            <p data-testid="text-token" className="lab-token-text text-lg font-bold">Token text</p>
          </Item>
          <Item label="Inherited (no own color)">
            <div className="text-emerald-600"><p data-testid="text-inherited" className="text-lg font-bold">Inherited text</p></div>
          </Item>
        </Group>

        <Group title="Layout, spacing, radius, effects">
          <Item label="Padding, gap, radius (Tailwind)">
            <div data-testid="layout-flex" className="flex gap-3 rounded-2xl bg-white p-4 ring-1 ring-gray-200">
              <span className="h-8 w-8 rounded-lg bg-indigo-200" />
              <span className="h-8 w-8 rounded-lg bg-indigo-300" />
              <span className="h-8 w-8 rounded-lg bg-indigo-400" />
            </div>
          </Item>
          <Item label="Shadow (shadow-lg)">
            <div data-testid="effects-shadow" className={`${box} bg-white shadow-lg`} />
          </Item>
          <Item label="Typography">
            <p data-testid="type-body" className="max-w-xs text-sm leading-6 tracking-tight text-gray-600">
              Body copy with a set size, line height and letter spacing.
            </p>
          </Item>
          <Item label="Image element">
            <img data-testid="img" alt="" width={112} height={64} className="rounded-xl"
              src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='112' height='64'%3E%3Crect width='112' height='64' fill='%2393c5fd'/%3E%3C/svg%3E" />
          </Item>
        </Group>

        <Group title="Cascade" note="The From value must come from the rule that wins (see lab.css).">
          <Item label="Layer, id, later rule, !important, var(), media">
            <div id="lab-cascade" data-testid="cascade" className="lab-cascade w-48 bg-amber-100 text-xs text-amber-900">
              cascade specimen
            </div>
          </Item>
        </Group>
      </div>
    </div>
  );
}
