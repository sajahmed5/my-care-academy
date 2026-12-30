-- The package called Starter until 9 Nov 2026 is Training only everywhere
-- else; the platform's Packages screen reads its name from here and still
-- showed the old one (Ammara, 30 Dec 2026).
update public.subscription_tiers
   set label = 'Training only', tagline = 'Online training for your whole team.'
 where key = 'core';
