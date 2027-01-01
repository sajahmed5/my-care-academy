# Free trials and the "You may also be interested in" card — agreed (30 Oct 2026)

Agreed with Saj on 30 Oct 2026, mock-ups approved the same day
(https://claude.ai/artifact/UV6tmKp6tTQswczounMtAS), built in v3.5.0–v3.5.5.
First company: **The Care Bureau**, trial from Monday 2 November 2026 to the
end of Monday 9 November.

## The trial

- **30 days of Training only** (`TRIAL_DAYS` and `TRIAL_TIER` in
  `lib/trial.ts`): online training and nothing else, since 29 Dec 2026
  (Ammara). Until then a trial was Enterprise, with every add-on on. A trial
  already running keeps the package it started with. What it includes is
  whatever Training only (`core`) has ticked on the Packages screen.
- **`organisations.trial_ends_at`** — empty means not on a trial. Set from
  the platform's organisation page: **Start 30-day trial** (Training only, ends
  at the end of the 30th day, UK time), **Extend 7 days**, and **Convert**
  (the package they chose, date cleared). The organisations list shows
  "Trial · 3 days left".
- **During the trial** managers and office staff see a thin banner with the
  days left, the end date and **Choose a package** (the Account page).
  Carers never see it.
- **When the date passes, the whole company pauses** — carers too, so
  training doesn't carry on for free. Checked on every request beside the
  suspended check (`lib/auth.ts`), so it's exact to the minute, no cron.
  - Managers: "Your trial has ended" — what they used, the four packages,
    the request button, and that their data is kept for 30 days.
  - Office staff and carers: the trial has ended, speak to your manager.
- **Data is kept for 30 days** after the trial ends, then removed. Converting
  in that time keeps everything; anything outside the chosen package is
  locked but kept, as today.
- **Emails:** the manager at 2 days left and on the end day; Saj on the end
  day.

## Signing up on the website (6 Nov 2026)

A care company starts its own trial from **/free-trial** ("Try it free for
30 days": the header, the home page, the pricing page where the monthly /
annual switch was, and every closing band). Nobody at our end sets it up.

- **The form:** company name, the person's name and email, phone (optional),
  kind of service, size band, and a tick. Any email address; small providers
  run on Gmail.
- **What it makes:** the same company and the same welcome email as the
  platform's invite form — Training only, `trial_ends_at` the end of day 30
  from today, the person as its manager, the trial welcome with the set-up
  button (`lib/company-people.ts`, `sentBy` null). Nothing works until that
  button is pressed, so the address is proven. The company is empty; the
  first-sign-in walkthrough leads them.
- **Guards:** the contact form's honeypot and a per-IP throttle (3 an hour),
  one trial per email address (any account anywhere), and no second company
  under a name already here. Saj gets an email for every sign-up, reply-to
  the person, with a button to the company's platform page; the audit log
  records `organisation.signed_up`.
- Pure parts in `lib/trial-signup.ts` (the form's reading, the email to us);
  the action in `app/(marketing)/free-trial/actions.ts`.
- **Book a demo** (6 Nov 2026): on the success screen, a 30-minute demo
  with us, from `lib/demo-booking.ts`. On offer: 30-minute slots 9am to 5pm
  UK time on the next 10 working days (never today), less weekends and bank
  holidays, every Tuesday from 2pm and every Thursday 10:30 to 12:30, and
  any slot already booked (`demo_bookings`, one live booking per slot). The
  booking must be the company's manager's email, from the sign-up that just
  happened. We're emailed to confirm it, they get the time back, and the
  company's platform page lists it under Free trial. The header's Book a
  demo button went when this arrived; the other pages' buttons still go to
  the contact form.

## What a trial can't do

A trial on Training only has none of these anyway; the rules matter for a
trial moved to a bigger package from its Settings.

- **Face-to-face booking** — off. They see the page and the sessions, with
  "Booking opens once you choose a package"; nothing can be booked.
- **Bespoke reports** — they can send a request, but are told first that it's
  a trial and the report won't be built during it.
- **AI** — stays off and can't be switched on. Wherever AI is offered (offer
  letters, HR letters, references, the governance report, the AI card on the
  Account page) they see that AI is built in, but unavailable during the
  trial.

## You may also be interested in

A card advertising our other products. Shown to **managers and office staff
in every company**, never to carers, with a Hide button.

- **Where:** on the right of the Overview page, on the Account page, and on
  the "trial ended" page.
- **Each advert in its own brand**, taken from its website; the rest of the
  card is ours.
- **Yellowloaf** (yellowloaf.com) — yolk yellow (#FFC824) panel, charcoal
  text, the loaf logo, Bricolage Grotesque headline, rounded charcoal button.
  "Websites, freshly baked." / "We build websites. Need a new one for your
  care company? Talk to us."
- **MyRoster** (myroster.care) — pale green panel, dark green (#164D42)
  button, the MyRoster mark. "Care rostering made simple." / "Rotas, visits,
  ECM and e-MAR for home care, and it connects straight to your training
  here." Hidden for a company already connected to MyRoster.
- Each has a link to the site and **I'm interested**, which sends Saj the
  enquiry with the company and person, like the upgrade request.

## Build order

One change per release commit, as always. All built 30 Oct 2026:

1. Trial date, the platform buttons and the banner (v3.5.0).
2. The trial ending, and the trial-ended pages (v3.5.1). The daily jobs also
   send nothing to a paused company's people, and trials aren't in MRR. Since
   v3.19.4 that covers every automatic email, and our own low-engagement
   alert about them; only the removal warning and notice still come to us.
3. Trial limits: face-to-face, bespoke reports, AI (v3.5.2).
4. The day-5 and end-day emails, from the daily job (v3.5.3).
5. The "You may also be interested in" card (v3.5.4; called "From the same team" until v3.7.0). Hide is per browser (a cookie).
6. Removing a lapsed trial's data after 30 days (v3.5.5): its own cron,
   `/api/cron/trials` at 07:30, with a warning email to us a week before.
   Never removes a company with a Stripe subscription; one per run.
