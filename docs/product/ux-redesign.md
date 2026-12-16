# UX redesign plan (2026-12-16)

## What the review found

Walkthrough of the public site and the app (fresh account, one brand) on 2026-12-16.

- **Landing page** is a placeholder: one headline, two buttons, four text cards. No product visual,
  no feature depth, no visual identity, nothing that says "this is worth $399 a month".
- **Pricing** is three thin boxes (three lines each), no highlighted plan, no comparison, no FAQ.
- **Auth pages** are a bare card with the word "Statwide"; no logo, no reason to sign up.
- **App navigation is the main source of clutter.**
  - The sidebar holds 4 product links and 9 settings links: the product is hidden, settings dominate.
  - Every brand has 15 horizontal tabs (Visibility … Settings) that overflow behind a scrollbar
    ("Rev…" is cut off at 1536px), with second rows of tabs under Revenue and Ads.
  - Nothing is grouped by job, so a user cannot tell where "fix my content" or "see revenue" lives.
- **Home** shows "Brands: 1, Team members: 1": no visibility, no next step once a brand exists.
- **Pages are stacks of same-looking cards** with long explanatory paragraphs; headings, help text
  and actions all have the same weight.

## Principles

1. Navigation follows the job: Monitor → Improve → Automate → Grow, then Settings.
2. One brand in focus at a time, switchable from the sidebar; no horizontal tab overflow.
3. Settings stay one click away but out of the way (one entry, its own sub-navigation).
4. Real data only: dashboards show measured numbers or an honest empty state with the next step.
   The landing page uses a clearly labelled illustration, never invented customers or results.
5. Keep link names stable (tests and muscle memory): Prompts, Facts, Revenue, Settings, …

## Plan

### 1. Design system
- Stronger brand colour (violet-indigo) with a gradient accent, refined neutrals, dark mode kept.
- Logo mark (SVG) used in the sidebar, auth pages and site header.
- Page header with breadcrumb and quieter description; stat tile component; card spacing tightened.

### 2. App shell
- Sidebar: logo + organization switcher; brand switcher; brand sections grouped
  (Monitor: Visibility, Prompts, Competitors, Shopping · Improve: Opportunities, Website, Facts,
  Content, Projects · Automate: Analyst, Agents, Sheets · Grow: Revenue, Ads · Settings);
  workspace links (Home, Notifications, Cross-brand visibility, Skills, All clients, Workspace settings).
- Brand header replaces the 15 tabs: brand name, domain, section breadcrumb.
- Workspace settings get their own layout with a sub-navigation (Brands, Team, Organization, Usage,
  Alert preferences, Billing, API keys, Webhooks, Audit log).
- Mobile: sidebar becomes a slide-over drawer with a menu button.

### 3. Home dashboard
- One row per brand with the last 30 days: answers collected, mention rate, AI visits, AI leads
  (revenue figures only for roles allowed to see them), plus setup progress and the next step.

### 4. Public site
- Landing page: dark hero with gradient and an animated, labelled product illustration (an AI answer
  where the brand is recommended), engines strip, how-it-works, bento feature grid
  (Monitor / Improve / Automate / Grow revenue), "how we measure" trust section, FAQ, final CTA.
- Pricing: highlighted Growth plan, full comparison table from the real plan limits, FAQ.
- Auth: split layout with the logo and what you get.

### 5. Verify
- Typecheck, lint, unit, integration, the full e2e suite (updated for the new navigation),
  screenshots at desktop and phone width, then deploy.
