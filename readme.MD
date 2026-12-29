# Cookbook

A self-hosted recipe website with a public front office, an admin back office, and an automated
pipeline that scrapes, translates, and cleans up recipes from other sites using Claude before they
go live.

**Live at [easy2cook.app](https://easy2cook.app)** — the site itself links back here from its
footer on every page (AGPL-3.0, see [License](#license)).

## Contents

- [Screenshots](#screenshots)
- [Status](#status)
- [Features](#features)
- [Architecture](#architecture)
- [Tech Stack](#tech-stack)
- [UI Conventions](#ui-conventions)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Core Workflows](#core-workflows)
- [Data Model](#data-model-sketch)
- [Deployment](#deployment)
- [Debug](#debug)
- [Testing](#testing)
- [Design Decisions](#design-decisions)
- [License](#license)
- [Original Spec](#original-spec)

## Screenshots

**Accounts** — self-service signup behind a Cloudflare Turnstile CAPTCHA. Login is by email now, not
a separate username — see [Design Decisions](#design-decisions) ("Removing usernames"):

<img src="docs/screenshots/signup-turnstile.jpg" alt="Signup form with email/password fields and a Cloudflare Turnstile CAPTCHA" width="800">

The same login form serves regular users and admins — there's no separate back-office login. A
"Forgot your password?" link starts the self-service reset flow:

<img src="docs/screenshots/backoffice-login.jpg" alt="Login form with email/password fields, a link to sign up, a forgot-password link, and a note that admin access uses the same login" width="800">

**Front office** — public recipe browsing, filterable by category, with recipes that were
scraped and cleaned up by the import pipeline:

<img src="docs/screenshots/frontoffice-home.jpg" alt="Recipe grid on the front office home page, filterable by category" width="800">

Recipe detail page showing the parsed title, image, description, ingredients (each annotated with
an estimated gram weight), and numbered steps:

<img src="docs/screenshots/frontoffice-recipe-detail.jpg" alt="Recipe detail page with parsed ingredients and steps" width="800">

Nutrition panel at the bottom of the recipe page — calories/protein/carbs/sugars/fat per serving,
plus the estimated serving count, computed live from the ingredient database rather than stored
on the recipe (see [Design Decisions](#design-decisions), "Ingredient nutrition"):

<img src="docs/screenshots/frontoffice-nutrition-panel.jpg" alt="Nutrition panel showing calories, protein, carbs, sugars, and fat per serving with icons" width="800">

A logged-in user's own recipe page ends with a smaller "From the community" section — every
manually-added recipe here was explicitly shared by its owner and approved, from three different
users' accounts:

<img src="docs/screenshots/frontoffice-community.jpg" alt="From the community section showing manually-added recipes shared by different users" width="800">

**Account page** — every signed-in user's private space: importing from a URL (including
Instagram links) is now open to everyone, not just admins, and each import stays visible only to
whoever created it:

<img src="docs/screenshots/account-imports.jpg" alt="Account page's Import from URL section, explaining that imports are private, with a per-job imported-by badge" width="800">

Further down, "My recipes" lists everything this account owns — imports and manually-added
recipes together — with a share/unshare toggle on anything that isn't an import:

<img src="docs/screenshots/account-my-recipes.jpg" alt="Account page's My recipes section with a Make private toggle on a shared recipe" width="800">

A just-finished import stays in a dismissible "Recently imported" card — with an Instagram
play-button warning where relevant, and an Edit link — until the owner clicks "OK, got it"; a
failed import shows a plain-language reason instead of a raw error, with a link to add the recipe
manually and its own "OK" to dismiss (see [Design Decisions](#design-decisions), "Post-import
review panel"):

<img src="docs/screenshots/account-pending-imports.jpg" alt="Account page's post-import review panel, showing an unreviewed Instagram import with a play-button warning and Edit link, and two dismissible failed-import cards with plain-language error messages" width="800">

**Back office** — JWT-gated admin area, split into two pages (**Recipes** / **Setări**) behind a
small sub-nav — see [Design Decisions](#design-decisions):

<img src="docs/screenshots/backoffice-categories-import.jpg" alt="Back office Recipes page: category manager, import-from-URL queue, and the Recipes/Settings sub-nav" width="800">

Further down the same page, the recipe manager — every row now shows who owns the recipe and
whether it's shared with the community, alongside the existing preview/approve/delete actions:

<img src="docs/screenshots/backoffice-recipes-owner-badges.jpg" alt="Back office recipe list showing owner and shared badges across recipes from different users" width="800">

Clicking "Editează" opens full per-language editing — title, description, ingredients, steps,
tips, and image upload — for correcting anything an automated import gets wrong, not just
manually-authored recipes; saving a changed translation re-syncs every other language and
nutrition automatically (see [Core Workflows](#core-workflows), workflow #5):

<img src="docs/screenshots/backoffice-recipe-edit.jpg" alt="Full recipe editing form with title, category, description, ingredients, steps, tips, and image upload fields" width="800">

The new **Failed imports** page (admin-only, paginated) lists every failed import job across every
user, with its full raw error and an `error_kind` badge — unlike the owner's own Account page,
this never hides an entry just because its owner already dismissed it:

<img src="docs/screenshots/backoffice-failed-imports.jpg" alt="Backoffice Failed imports page listing two failed jobs with their category, importer, timestamp, error-kind badge, full raw error text, and Retry/Delete buttons" width="800">

Settings page (super-admin only): the admin-editable subset of config — languages, credentials
including the CalorieNinjas/Anthropic/Turnstile keys and SMTP settings for verification emails,
and the import pipeline's rate limit/timeout/image tuning — can be changed and applied live. Shown
below is the newer SMTP/Turnstile section further down the same page (the SMTP username/from-address
fields are blurred here since this is a real deployment's mailbox, not placeholder data); the
CalorieNinjas/Anthropic keys, language config, and the "Reparsează toate ingredientele" ("Reparse
all ingredients") button live in the same form, above this section — see
[Design Decisions](#design-decisions):

<img src="docs/screenshots/backoffice-settings.jpg" alt="Back office Settings page's SMTP and Turnstile fields, with the SMTP username and from-address fields blurred" width="800">

## Status

The project is being built as a vertical slice, widening outward one piece at a time rather than
building every layer fully before the next (see [Design Decisions](#design-decisions)). Current
state:

- [x] Docker Compose skeleton (Postgres + API + frontend)
- [x] API backend: categories + recipes CRUD, tested
- [x] Frontend: front office browsing + back office CRUD, tested
- [x] RabbitMQ + worker: API publishes import jobs, worker consumes them
- [x] Real scraping: robots.txt-respecting fetch with per-domain rate limiting, single-call Claude
      extraction/cleanup/translation — tested against real servers (`example.com`,
      `google.com/search`); see [Core Workflows](#core-workflows)
- [x] Image download + compression: worker downloads each extracted image, downscales/re-encodes it
      to a configurable max dimension/size, and serves it from the API at `/images/<file>` via a
      volume shared with the worker
- [x] Back office import request flow (`ImportManager`): submitting a URL creates a
      `pending` `import_jobs` row that is **not** sent to RabbitMQ yet; **Approve** is what
      publishes it to the queue, and the UI calls it itself the instant the row is created — so in
      practice submitting a URL just starts the import, with no second click. The button stays in
      the UI as a manual fallback, and doubles as retry for a `failed` job. The list polls every 3s
      while any job is `queued`/`fetching`/`processing`. A successful import now publishes
      the recipe immediately (`status=approved`, `approved_at` set) rather than landing as a
      separate `unapproved` review step — the human review already happened when the admin approved
      the import request. See [Design Decisions](#design-decisions) for why this replaced the
      original post-import moderation queue. Submitting a URL that's already been imported, or is
      already sitting anywhere in the queue, is rejected with a `409` shown inline in the form.
- [x] `RecipeManager` still exposes preview + manual `POST /recipes/{id}/approve` for any recipe an
      admin has manually set back to `unapproved` (there's no UI to do that yet, only the API) —
      useful for unpublishing/republishing a specific recipe, no longer the primary import path
- [x] Frontoffice design: Tailwind CSS (v4, CSS-first `@theme`) + React Router, mobile-first —
      category pill nav, responsive recipe grid, an AllRecipes-style recipe detail page
      (`/recipes/:id`: hero image, description, ingredients, numbered steps, tips), warm/rustic
      palette (cream background, terracotta/olive accents, serif headings)
- [x] Multi-language site: `recipes`/`recipe_translations` split (one row per language, unique on
      recipe+language), `SUPPORTED_LANGUAGES`/`DEFAULT_LANGUAGE` config shared by API and worker,
      `GET /languages`, a single Claude call now produces one translation per configured language,
      a hand-rolled frontend i18n system with one switcher controlling both UI chrome and which
      recipe translation loads — verified live: a real import produced distinct Romanian and
      English content from one Claude call, and switching languages in the browser updated both
      the UI and the recipe content instantly with no reload; migration `0004`'s data copy was also
      verified against the real (non-empty) dev database
- [x] Per-user accounts: self-service signup (`POST /auth/signup`, email/password behind
      a Cloudflare Turnstile CAPTCHA) gated on email verification — a signed-up account can't log
      in until it clicks the link from a verification email, sent by the worker over SMTP. The
      email is sent in the language active on the signup form (`users.language`, snapshotted at
      signup, independent of `default_language`/browsing-language changes afterward) with a
      one-paragraph "what this site is" blurb, not just a bare link. A
      `POST /auth/resend-verification` endpoint (also CAPTCHA-gated) covers a lost/expired email or
      a signup blocked by broken SMTP settings, and re-signing up with an already-registered-but-
      unverified email transparently resends instead of erroring. Login (`POST /auth/login`) is now
      JWT against the `users` table (bcrypt-hashed passwords, `PyJWT` signing) — the same login form
      serves regular users and admins, there's no separate back-office login. There is no username —
      email is the only account identifier (see [Design Decisions](#design-decisions), "Removing
      usernames"). `JWT_SECRET`/`JWT_EXPIRES_MINUTES` stay `.env`-only.
- [x] 5-day login sessions (`JWT_EXPIRES_MINUTES=7200`) with a real revocation path: a self-service
      password change or a forgot-password reset invalidates every token issued before that moment
      (`users.token_valid_after`, migration `0039`), checked via a DB lookup `get_current_user` now
      does on every request — which also means a demoted admin or a deleted account loses access
      immediately rather than whenever their token happened to expire. See
      [Design Decisions](#design-decisions), "5-day login sessions".
- [x] Self-service password recovery: `POST /auth/forgot-password` (CAPTCHA-gated) always returns
      the same generic response regardless of whether the email is registered — only a real match
      actually gets a `password_reset_tokens` row and an email — and `POST /auth/reset-password`
      consumes a one-hour, single-use token. A "Forgot your password?" link sits under the login
      form, and the signup form itself surfaces the same link inline when it rejects an
      already-registered email, instead of leaving the visitor at a dead end. See
      [Design Decisions](#design-decisions).
- [x] "Sign in with Google": one Google Identity Services button, shown on both the login and
      signup pages, that transparently logs in, links, or creates an account depending on what
      Google's proven email matches (`POST /auth/google`) — see
      [Core Workflows](#core-workflows) #0 and [Design Decisions](#design-decisions). No client
      secret is stored anywhere; the ID token's signature is verified against Google's own public
      keys. `app_settings.google_client_id` (admin-editable, not secret) gates it — the button
      renders nothing until it's configured.
- [x] Two admin tiers: `users.is_admin` (back office access — categories/recipes/imports
      moderation) and a stricter `users.is_super_admin` (the Settings subpage only, since it holds
      API keys and SMTP/Turnstile secrets). A super admin is expected to also be a regular admin,
      but they're independent flags, not a role enum.
- [x] Recipe privacy & opt-in community sharing: every recipe has an `owner_user_id` and is private
      to its owner by default — a fresh user no longer sees another user's imports (the bug that
      prompted this). A manually-added recipe can be explicitly shared with the community
      (`PATCH /recipes/{id}/share`), at which point — once approved — it shows up on the logged-out
      landing page and in a smaller "From the community" section on every logged-in user's own
      recipe page. Imported recipes can never be shared. A non-admin's shared recipe still goes
      through the existing admin-approval step before it's actually public; an admin's own goes live
      immediately. See [Design Decisions](#design-decisions).
- [x] Importing from a URL is open to every signed-in user, not just admins — each import is
      private to whoever created it, with per-user duplicate-URL checks so two different users can
      independently import the same public page. A non-admin's import is queued immediately (no
      approval step, since nothing becomes public without the separate share action); an admin's
      import still goes through the existing pending→approve step.
- [x] Instagram post/reel links, pasted into the same "Import from URL" field, are auto-detected
      by host and routed to a headless-browser fetch (Playwright, `worker/app/instagram_client.py`)
      instead of a plain HTML GET, since Instagram serves mostly client-side-rendered content to
      normal requests. The caption/comments and a preview image are read from there, then handed to
      the same Claude extraction and image pipeline as any other import.
- [x] Full recipe editing in the back office (`RecipeManager`): title/description/ingredients/
      steps/tips per language, plus image upload/replace/delete via `POST /images`
      (`api/app/routers/images.py`) — for correcting anything an automated import gets wrong, not
      just for manually-authored recipes.
- [x] Editing a recipe's translation keeps every language in sync and re-runs nutrition: `PUT
      /recipes/{id}` enqueues a `translation_sync_jobs` job whenever a translation field changes;
      the worker translates that edit into every other supported language via Claude (the same tool
      used on import), then re-triggers nutrition enrichment once everything matches again. A
      recipe's `processing_status` (`translating` \| `recalculating_nutrition` \| `null`) shows this
      as a badge in the back office recipe list, polling until it clears.
- [x] Admin-editable settings (`SettingsManager`, super-admin only): languages, the Anthropic and
      CalorieNinjas API keys, SMTP host/port/credentials for verification emails, the Turnstile
      site/secret key pair, the public site URL (used to build verification-email links), and the
      import pipeline's rate limit/timeout/HTML-size/image-size tuning live in a single-row
      `app_settings` Postgres table instead of `.env`, editable from the back office and applied
      live — no container restart, no Docker socket access from the app. `.env` only seeds that
      row's initial values via migrations `0006`/`0017`. See [Design Decisions](#design-decisions).
- [x] Ingredient nutrition: automatic, not a button — a successful import queues a nutrition job
      (own `nutrition_jobs` queue, consumed by the same worker container, right after the import
      job that created the recipe) that asks Claude to parse each ingredient line into a canonical
      food name/quantity/unit, then resolves that against the CalorieNinjas API for both the
      per-100g nutrient panel and a real per-line gram estimate (falling back to Claude's own gram
      guess when the lookup finds nothing) — see [Design Decisions](#design-decisions). The
      resulting `ingredients` + `recipe_ingredient_links` rows are the only thing stored; a
      recipe's calories/protein/carbs/sugars/fat totals are computed live by
      `GET /recipes/{id}/nutrition` (join + sum), never cached in the DB. The front office shows a
      nutrition panel (per serving, with an estimated servings count) and annotates each ingredient
      line with its estimated gram weight.
- [x] Portions stepper on the recipe detail page: a +/- control next to the ingredients heading
      (shown whenever `estimated_servings` is known) lets a reader scale the recipe up or down,
      labeled `Portions: {count} ({grams}g)` where the gram figure is the constant per-portion
      weight (`total_grams / estimated_servings`) — unlike the count, it doesn't change as the
      stepper moves, since scaling up just means making more same-size portions. Moving it
      immediately rescales each ingredient's `(Xg)` annotation and the nutrition panel's total-
      weight badge and servings badge by the new/original ratio, and reveals an additional "Total
      for N portions" row of batch totals; the per-serving calorie/protein/carbs/sugars/fat tiles
      are deliberately left untouched, since one serving's content doesn't change just because you
      make more of them. It also rewrites the leading quantity of each ingredient's own free-text
      line (`ingredientScaling.ts`, e.g. "400 g lentils" → "1200 g lentils" at a 3x ratio) — a
      first pass of this left that line alone (ingredients are stored as plain strings, not
      structured amount/unit/name), which looked actively wrong once live: the written quantity
      and the separately-computed gram annotation would disagree after scaling (worse when both
      happened to already be in grams, e.g. "400 g linte verde (1200g)"). `scaleIngredientQuantity`
      pattern-matches just the leading quantity (plain numbers, unicode/ascii fractions, mixed
      numbers, ranges) and leaves a line with no recognizable leading quantity exactly as written
      rather than guessing. See [Design Decisions](#design-decisions).
- [x] Printable recipe: a print button (`window.print()` — no PDF library, no new endpoint; a
      browser's own print dialog already offers "Save as PDF") on the recipe detail page hides
      the photo slider, the favorite/send/stepper controls, and the back link via Tailwind's
      `print:hidden` variant, printing the same single DOM tree the screen shows (ingredients at
      whatever portion count is currently selected, steps, tips, nutrition facts) rather than a
      separate duplicated layout, so there's no fixed page template forcing a short recipe onto a
      full sheet. A public (approved + shared) recipe additionally gets a QR code
      (`QrCode.tsx`, via `qrcode-generator` — rendered as inline SVG rects, generated fully
      client-side, no third-party image API call) plus its canonical URL, print-only, since a
      printed page has no address bar. See [Design Decisions](#design-decisions).
- [x] Ingredient nutrition data refresh: a global **"Reparse all ingredients"** button in the back
      office Settings page (own `ingredient_refresh_jobs` queue, same worker container) re-fetches
      CalorieNinjas data for every `Ingredient` row already in the database, by its normalized name
      (e.g. an ingredient resolved before a CalorieNinjas key was configured, left at zeroed
      placeholder values). Unlike the per-import nutrition job above, this doesn't touch Claude or
      any recipe's ingredient list — it only refreshes the shared nutrition-reference rows. See
      [Design Decisions](#design-decisions).
- [x] Backoffice split into two pages behind a small sub-nav: **Recipes** (`/backoffice` —
      categories, URL import, recipe manager) and **Settings** (`/backoffice/settings` —
      `SettingsManager` + the ingredient refresh button above), so the settings form isn't buried
      at the bottom of an ever-growing single page.
- [x] Ingredient/step sub-groups (e.g. "For the cake:" / "For the frosting:"): a recipe can mark a
      line as a sub-group label instead of a real ingredient/step by prefixing it `"### "`
      (`SECTION_HEADER_PREFIX`, `recipe_sections.py`) — no schema change, and the flat-array
      index-based nutrition linking (`RecipeIngredientLink.ingredient_index`) still works unchanged,
      since the nutrition parser skips any line matching the prefix. Extraction, translation, and
      reparse prompts all know the convention; the frontend renders a marked line as a sub-heading
      instead of a bullet/numbered item. See [Design Decisions](#design-decisions).
- [x] **Reparse** a single already-imported recipe, or **reparse all imported recipes** in bulk
      (`POST /recipes/{id}/reparse`, `POST /recipes/reparse-all-imported`, both admin-only) —
      re-scrapes the recipe's existing `source_url` and re-runs Claude extraction, updating the
      existing translations in place (slug and images untouched) without creating a duplicate
      recipe or losing its id/favorites/shares. Own `recipe_reparse_jobs` queue/table, same
      job-pipeline shape as every other async op; a recipe's `processing_status` reports
      `reparsing` while one is in flight. Useful for picking up extraction-quality fixes (like the
      sub-group convention above) on recipes imported before they existed, without re-importing.
- [x] Claude API cost reduced for every import/reparse: `fetch_page` now strips
      `<script>`/`<style>`/`<nav>`/`<footer>`/`<header>`/`<aside>`/`<form>`/`<iframe>`/`<svg>`,
      comments, and noisy attributes (`class`, `style`, `data-*`, `on*`, `aria-*`) from scraped HTML
      before truncating to `max_html_chars`, so the character budget goes to recipe content instead
      of page boilerplate; and the mechanical, forced-tool-call extraction/parsing calls
      (`extract_recipe`, `parse_recipe_from_text`, `parse_ingredients_for_nutrition`) moved from
      `claude-sonnet-5` to the cheaper `claude-haiku-4-5` (`translate_recipe` stays on Sonnet — small
      input, quality-sensitive). Verified live: the same recipe reparse that cost ~26¢ before this
      change cost ~3¢ after, with no observed quality regression across a 5-recipe spot check
      spanning four different source sites plus the Instagram text-extraction path. See
      [Design Decisions](#design-decisions).
- [x] Lifetime import limit per user (`app_settings.max_imports_per_user`, admin-configurable,
      default 30): a non-admin's account tracks a lifetime `imported_recipes_count`, incremented
      once by the worker per *successful* import and never decremented — deleting the resulting
      recipe (or its `import_jobs` row) never frees up quota, so the cap can't be gamed by
      importing-then-deleting. `POST /imports` 403s once the count reaches the limit; admins are
      exempt (this is a lever aimed at end users, not the site's own curators). The Account page's
      Import panel shows "`used` / `limit` imports used" and blurs+disables the Add button once the
      limit is hit, with a note that refilling it will be a paid upgrade in the future. See
      [Design Decisions](#design-decisions).
- [x] Bookmark-file import: a separate "Import from bookmarks" panel on the Import page, below
      the single-URL form — upload a browser-exported bookmarks HTML file, pick which of the
      links found in it to import from a checklist, and each selected one becomes a normal
      `import_jobs` row (`type=bookmark`) that goes through the exact same fetch → extract →
      categorize pipeline, and the same "in progress" list, as any other import. Counts against
      the same lifetime `imported_recipes_count` quota as a single-URL import, so selection is
      capped at however many the user has left (admins unlimited); a link already imported or
      already queued is shown disabled with a badge rather than costing a quota slot. A "How do I
      export my bookmarks?" link opens a scrollable overlay with Chrome/Firefox/Safari/Internet
      Explorer instructions. See [Core Workflows](#core-workflows) and
      [Design Decisions](#design-decisions), "Bookmark import".
- [x] Reverse proxy (Caddy) in front of frontend + API — production only, see
      [Deployment](#deployment)
- [x] Superadmin Users page (`UsersManager`, `/backoffice/users`): a table of every account —
      email, confirmed/unconfirmed, joined date, last login, and lifetime
      imported/currently-owned/currently-shared recipe counts (`GET /users`, one query with two
      correlated scalar subqueries for the live counts, portable across the Postgres used in
      production and the SQLite the test suite runs against). "Last login" is a new
      `users.last_login_at` column stamped once per successful `POST /auth/login` — a proxy for
      "last used," not a full activity log, since this API is stateless JWT auth with no
      per-request session to hook into. A **Show recipes** button per row expands a read-only,
      10-per-page list of that user's recipes (title, status, shared/imported badges) inline,
      reusing `GET /recipes`'s existing pagination — its `owner` query param now also accepts an
      explicit user id for an admin caller (previously only `"me"`), 403ing a non-admin and 404ing
      an unknown id. See [Design Decisions](#design-decisions).
- [x] Owner-editable recipe category: `PATCH /recipes/{id}/category` lets a recipe's owner (or an
      admin, for anyone's) change its category after the fact — manually-added or imported alike.
      Surfaced as a `<select>` per card in the Account page's "My recipes" list, saving on change.
      See [Design Decisions](#design-decisions), "Owner-editable category".
- [x] Post-import review panel + owner-editable recipes + an admin failed-imports page: a finished
      import used to just quietly join the "My recipes" grid, and a failed one showed only a raw,
      admin-facing error string. The Account page now surfaces both under "My recipes" until
      dismissed — a **"Recently imported"** card per unreviewed recipe (thumbnail, an Instagram-
      specific warning that the preview photo may still have Instagram's own play-button icon baked
      into it — see `TODO.MD` for why that isn't fixed automatically — an **Edit** link, and an
      **OK, got it** button setting the new `recipes.import_reviewed_at`), and an **"Import
      problems"** card per undismissed failed job (a canned message keyed off the new
      `import_jobs.error_kind` — `disallowed` vs `technical`, never the raw `error` text for a
      non-admin — a link to add the recipe manually instead, and an **OK** button setting the new
      `import_jobs.dismissed_at`). `PUT /recipes/{id}` is now reachable by the recipe's owner (not
      just an admin) via a new `/recipes/{id}/edit` page, with a guard rejecting a non-admin's
      attempt to change `status` through it. A new admin-only, paginated **Failed imports** back
      office page (`/backoffice/failed-imports`) shows every failed job's full raw error regardless
      of whether its owner already dismissed it from their own view. See
      [Design Decisions](#design-decisions), "Post-import review panel".
- [x] Admin review tracking for failed imports, and the Import page's review panel scoped to the
      viewer's own jobs: the Failed Imports page's **"Mark as reviewed"** button sets a new
      `import_jobs.admin_reviewed_at`, hiding that job from the page's default view — completely
      independent of the owner's own `dismissed_at`, so neither actor's action can clear the
      other's. `GET /imports` gained an `admin_reviewed` filter for this. Separately, the Account
      page's "Import problems" panel (`PendingImportsPanel`) is now scoped to the logged-in
      viewer's own jobs regardless of admin status — `GET /imports` intentionally returns every
      user's jobs for an admin caller (needed for backoffice moderation), which meant an admin's
      own personal Account page was incidentally showing every other user's failures mixed in
      before this; cross-user triage now lives exclusively on the dedicated Failed Imports page.
      See [Design Decisions](#design-decisions), "Post-import review panel".
- [x] AI-suggested import category, replacing manual pre-selection: the category `<select>` is
      gone from the "Import from URL" form — Claude picks the best-matching category from the
      app's real, current list as part of the same extraction call, and the worker resolves it to
      a `category_id` (falling back to the first category on no match, never failing the import
      over it). Shown as a small "AI-selected category: {name}" label on each card in the Account
      page's "Recently imported" panel; overridable any time via the recipe's own Edit page, which
      already has a category `<select>`. See [Design Decisions](#design-decisions),
      "AI-suggested import category".
- [x] Public **Contact** page (`/contact`), reachable both logged in and logged out: name
      (required), message (required, min 50 characters), and email/phone where at least one of
      the two is required (both may be given). Submissions queue on a new `contact_messages`
      table/`contact_message_jobs` queue — same async job pattern as every other worker task —
      and the worker emails the submission to the admin-configured
      `app_settings.contact_recipient_email` (Settings page). An anonymous submitter must solve a
      Turnstile CAPTCHA (same widget as signup); a logged-in one skips it entirely. See
      [Design Decisions](#design-decisions), "Contact page".
- [x] Local backups (`scripts/backup.sh`, cron-driven): Postgres + the `images_data` volume,
      dated and compressed under `./backups/`, pruned to keep today's, yesterday's, and one
      oldest-survivor each from a ~4-day and a ~8-day window (at most 4 backups of each kind). See
      [Deployment](#deployment) for setup + restore, and [Design Decisions](#design-decisions),
      "Local backup strategy".
- [x] Offsite backup pull (`maintenance/pull-cookbook-backups.sh`, meant to run on a separate
      machine the operator controls — a Raspberry Pi, a NAS, anywhere with `rsync`/`ssh`): pulls
      the VPS's own `./backups/db`/`./backups/images` down over SSH on its own schedule, with an
      independent local retention (`KEEP_COUNT`, defaults to 50 per kind) so this copy outlives
      the VPS's own ~4-per-kind pruning. No VPS host/user/path is hardcoded — all configured via
      env vars/script variables, kept out of git. See `maintenance/README.md` for setup.
- [x] DeepSeek as an alternate AI provider: an admin-editable `app_settings.preferred_ai_provider`
      (Settings page) switches every Claude call site (extraction, ingredient parsing,
      translation) to DeepSeek instead, reached through DeepSeek's own Anthropic-API-compatible
      endpoint — same `anthropic` SDK, same forced-tool-use request shape, just a different
      `base_url`/`api_key`/model, so no separate provider SDK or code path. See
      [Design Decisions](#design-decisions), "DeepSeek as an alternate AI provider".
- [x] A dedicated **Import** page (`/import`), separate from **Account** (`/account`): manual
      add/URL/bookmark import and "My recipes" moved off the account page onto their own,
      reachable via a header nav link and an "Add or import recipes" button on the recipes page.
      Favorites stopped being an Account section and became a **Favorites filter** on the recipes
      page instead — a separately-colored pill after the category pills, combinable with a
      category (not mutually exclusive with one), collapsing the usual My recipes/From the
      community split into one flat list while active. See
      [Design Decisions](#design-decisions), "Splitting Import out of the account page".
- [x] Recipe search box on the front-office recipes page, the backoffice `RecipeManager`, and the
      Import page's "My recipes" list: 3+ characters, 1.5s debounce, title-only, AND-substring
      multi-word matching, diacritic-insensitive in both directions ("briose" matches "Brioșe" and
      vice versa), composable with whatever other filter is already active. Server-side (new
      `search` param on `GET /recipes`, backed by a `pg_trgm` + `unaccent` GIN index, migration
      `0036`) on the first two; client-side on the Import page, whose list was already unpaginated.
      See [Design Decisions](#design-decisions), "Recipe search".
- [x] Person-to-person recipe sharing (`recipe_shares`, migration `0037`): a "Send to a friend"
      action on any owned recipe generates an open, multi-use, 24-hour link (`/share/:token`,
      `ShareRecipeDialog.tsx`). Opening it while logged out shows a teaser (thumbnail, title, a
      160-char-truncated description) plus Google/manual sign-up-or-log-in CTAs, without exposing
      the sender's email; once authenticated it shows the full recipe (via the same
      `RecipeDetailView` every other detail page uses) with a "Copy to my recipes" button that
      duplicates the recipe — translations, physically-copied image files, and nutrition/ingredient
      links all included — under the recipient's own account (`Recipe.shared_from_recipe_id` tracks
      provenance); that button is withheld (replaced with "This is your own recipe.") when the
      authenticated viewer already owns the recipe, e.g. testing their own link or re-opening it
      from their own sent message. A `cookbook-pending-share` localStorage key survives the multi-page manual-
      signup chain (signup → email verify → login) so the visitor lands back on the share page
      once authenticated, not on the home page. The "Send to a friend" entry point (a small
      share-icon pictogram, reused across all three) lives on every recipe card in
      `RecipeBrowser`/`RecipeGrid`, and next to the title on both `RecipeDetail` and
      `PublicRecipeDetail`. `ShareRecipeDialog` itself branches on whether the recipe is already
      public (shared with the community *and* approved, the same condition
      `routers/recipes.py`'s `_is_public` checks): a public recipe already has a permanent,
      no-account-needed URL, so the dialog just shows/copies that instead of generating a
      `recipe_shares` row — no expiry, no sign-up wall, since the recipe is already visible to
      anyone. See [Design Decisions](#design-decisions), "Recipe sharing", for why the link is
      open/multi-use, why images are duplicated rather than referenced, the public/private
      branching, and a StrictMode double-effect bug this surfaced in the redirect itself.

## Features

- **Front office** — browse recipes by category (desserts, main courses, ...) and view a single
  recipe page modeled after sites like
  [AllRecipes](https://www.allrecipes.com/shredded-zucchini-casserole-recipe-11747790): hero image,
  description, ingredients, steps, tips.
- **User accounts** — self-service signup behind a CAPTCHA, gated on email verification, plus a
  resend flow for a lost link or a signup blocked by broken mail settings. Every account gets a
  private recipe collection: favorites, their own imports, and anything they've added by hand.
  Accounts are identified by email only — there's no separate username (see
  [Design Decisions](#design-decisions), "Removing usernames").
- **Self-service password recovery** — a "Forgot your password?" link on the login page, and the
  same link surfaced inline on the signup form when it rejects an email that's already registered,
  so a returning visitor who mistypes their password never dead-ends. See
  [Design Decisions](#design-decisions).
- **Sign in with Google** — one button on both the login and signup pages, driven by Google
  Identity Services. Handles login, first-time account creation (behind the same Terms overlay
  manual signup uses), and linking to an existing password account by email, all through a single
  `POST /auth/google` endpoint. No client secret involved — only a Google Client ID (not secret,
  admin-editable) — since the ID token's signature is verified against Google's own public keys.
  See [Design Decisions](#design-decisions).
- **Recipe privacy, with opt-in community sharing** — recipes are private to whoever owns them by
  default. A manually-added (not imported) recipe can be shared with the community, at which point
  it appears on the public landing page and everyone's own recipe page, after admin approval for a
  non-admin's recipe.
- **Send a recipe to a friend** — a share-icon button on every recipe card and detail page. For a
  private recipe (distinct from community sharing above), it's a 24-hour link a person can open,
  sign up or log in behind, and copy into their own account as a fully independent, editable
  recipe — which they can then send onward the same way. For a recipe that's already public, it's
  just that recipe's own permanent URL — no account needed, never expires. See
  [Design Decisions](#design-decisions), "Recipe sharing".
- **Back office** — email/password-protected admin area with full CRUD for categories and
  recipes, full per-language recipe editing, moderation of shared submissions, and a stricter
  super-admin tier for the Settings page, split into a **Recipes** page and a **Settings** page
  behind a small sub-nav.
- **URL and Instagram scraping, open to every user** — submit a URL (including an Instagram
  post/reel link) from your own account, no category needed up front — Claude suggests one from
  extraction. It starts fetching right away either way: a non-admin's import queues immediately for
  their own private use, and an admin's — which the API still lands as a `pending` row before
  anything is fetched — gets auto-approved by the page itself the moment it's created, so there's no
  extra click. See [Design Decisions](#design-decisions), "Approval gate moved to the import
  request, not the imported result".
- **Bookmark-file import** — upload a browser-exported bookmarks HTML file and pick which of the
  links found in it to import from a checklist, capped at however many imports you have left under
  your account's lifetime limit; each selected link then runs through the exact same
  fetch/Claude(or DeepSeek)/image pipeline as a single-URL import, and shows up in the same
  "in progress" list.
- **Multi-language site** — the site itself (nav, labels, buttons) and every recipe's content are
  available in Romanian (default) and English, with more languages addable via config rather than a
  schema change (see [Design Decisions](#design-decisions)).
- **Review gate on the request, not the result** — since an admin explicitly approves every URL
  before it's ever fetched, a successful import publishes immediately; there's no second
  after-the-fact review of Claude's output. Any individual recipe can still be manually
  unpublished/republished via the API today. The frontend now makes that approval itself (see
  [Design Decisions](#design-decisions), "Approval gate moved to the import request, not the
  imported result") the moment the admin submits the URL — the *decision* still happens (typing/
  pasting this exact URL and clicking Add *is* the approval), it's just no longer a second click.
- **Portable deployment** — everything runs in Docker Compose, locally on a Fedora laptop and later
  on a Raspberry Pi.
- **Live-editable settings** — languages, the Anthropic/CalorieNinjas API keys, SMTP credentials,
  the Turnstile key pair, and the import pipeline's rate limit/timeout/image tuning can all be
  changed from a super-admin-only back office Settings page, with each change taking effect
  immediately (no restart).
- **Support link** — a small, low-key note at the bottom of the logged-out landing page
  (`frontoffice/LandingPage.tsx`) links to a Buy Me a Coffee page, with a line explaining that it
  covers the VPS, domain, and AI subscription costs. Deliberately the quietest element on the page
  (muted color, small type, last thing before the footer) so it's discoverable without competing
  with the signup/browse CTAs.
- **Estimated nutrition per recipe** — automatically resolved right after import (no admin action
  needed) against the CalorieNinjas API (nutrients + a real per-line gram estimate, with an
  LLM-parsed gram guess as fallback), and the front office shows calories/protein/carbs/sugars/fat
  per serving plus an estimated gram weight next to each ingredient — all clearly labelled as
  estimates, computed live rather than stored.
- **Portions stepper** — a +/- control next to the ingredients list scales the recipe's estimated
  servings up or down, immediately rescaling each ingredient's own written quantity and gram
  annotation plus the nutrition panel's batch totals (per-serving figures stay fixed on purpose).
- **Printable recipe** — a print button opens the browser's own print dialog (which doubles as a
  free "Save as PDF") on a photo-free, chrome-free version of the same page, at whatever portion
  count is currently selected; a public recipe additionally prints a QR code and its URL.
- **Ingredient data refresh** — a separate back office button re-fetches CalorieNinjas nutrition
  data for every ingredient already resolved in the database, without touching Claude or any
  recipe's text — useful for fixing ingredients that were resolved before a CalorieNinjas key was
  configured.
- **Reparse an already-imported recipe** — re-scrapes its `source_url` and re-runs Claude
  extraction in place (single recipe, or all imported recipes in bulk), for picking up
  extraction-quality fixes without re-importing and losing the recipe's id, favorites, or shares.
- **Cost-optimized import pipeline** — scraped HTML is stripped of scripts/styles/nav/boilerplate
  before it ever reaches Claude, and the mechanical extraction/parsing calls run on Haiku instead
  of Sonnet — a single recipe reparse went from ~26¢ to ~3¢ with no observed quality loss.
- **Lifetime import limit, configurable, with a paid-refill hook for later** — a non-admin's
  account can import up to an admin-configurable number of recipes total (default 30), counting
  ones they've since deleted so the cap can't be gamed; the Account page shows current usage and
  disables the import button once it's reached. Admins aren't capped.
- **Superadmin Users page** — a table of every account (email, confirmed status, joined
  date, last login, imported/owned/shared recipe counts), with a per-row **Show recipes** button
  that expands a read-only, paginated (10/page) list of that user's recipes inline, without leaving
  the page.
- **Owner-editable recipe category** — any user can re-categorize a recipe they own, manually-added
  or imported, from a dropdown on their Account page, without needing an admin to fix a category
  guessed wrong at import time.
- **Post-import review, with friendly failure messages** — a finished import shows up in a
  dismissible "Recently imported" card (with an Instagram play-button warning where relevant, and
  an Edit link) until the owner clicks OK, instead of silently joining the recipe grid; a failed
  import shows a plain-language reason instead of a technical error, with a link to add the recipe
  by hand and an admin-only back office page listing every failure's full detail.
- **Contact page** — a public `/contact` form (name, email-or-phone, a min-50-character message)
  reachable whether signed in or not; a signed-out visitor solves a CAPTCHA, a signed-in one
  doesn't. Submissions are emailed to the admin-configured recipient via the same async
  queue-and-worker pattern as every other background task, not sent synchronously from the API.
- **Recipe search** — a search box on the front-office recipe browser, the back office recipe
  manager, and the Import page's "My recipes" list, all filtering by title as you type: it waits
  1.5s after typing stops, requires 3+ characters, treats a multi-word query as "every word must
  appear somewhere in the title" (any order), and ignores diacritics in both directions ("briose"
  matches "Brioșe" and vice versa). Composes with whatever other filter is already active
  (category, Favorites). The front office and back office search server-side, via a Postgres
  trigram + `unaccent` index; the Import page filters client-side, since that list was already
  loaded unpaginated. See [Design Decisions](#design-decisions).

## Architecture

```
                         ┌─────────────────────┐
                         │   Web Frontend       │
                         │ (Front office + Back │
                         │  office SPA)         │
                         └──────────┬───────────┘
                                    │ REST/HTTPS
                                    ▼
                         ┌─────────────────────┐
                         │   API Backend        │◄──────┐
                         │ (auth, recipes,      │       │
                         │  categories, imports) │       │
                         └──────────┬───────────┘       │
                                    │                    │ reads/writes
                    publishes jobs  │                    │
                                    ▼                    │
                         ┌─────────────────────┐         │
                         │   RabbitMQ           │         │
                         └──────────┬───────────┘         │
                                    │ consumes jobs        │
                                    ▼                      │
                         ┌─────────────────────┐          │
                         │  Scraper Workers      │──────────┘
                         │  (Python, one/many    │
                         │   URLs or bookmark    │
                         │   HTML)                │
                         │                        │
                         │  → fetch page          │
                         │  → Claude API:         │
                         │     parse/clean/       │
                         │     translate          │
                         │  → download images     │
                         └──────────┬───────────┘
                                    │ INSERT (status=unapproved)
                                    ▼
                         ┌─────────────────────┐
                         │   PostgreSQL          │
                         └─────────────────────┘
```

Two backend services share the database: the **API backend** (synchronous, serves the SPA) and the
**scraper workers** (asynchronous, consume import jobs off RabbitMQ). This keeps a slow/flaky
scrape from ever blocking a user-facing API request.

## Tech Stack

| Layer                  | Technology                                              | Notes |
|-------------------------|----------------------------------------------------------|-------|
| Frontend                | React + TypeScript (Vite), React Router, Tailwind CSS v4, `qrcode-generator` | Single SPA serving both front office and back office; `/backoffice` is route-gated by a JWT `AuthContext`, front office stays public. `qrcode-generator` (zero runtime deps) renders the printable recipe's QR code fully client-side — see [Design Decisions](#design-decisions), "Printable recipe" |
| UI language              | Hand-rolled i18n (`src/i18n/`), no library                | Small static dictionary per language (`ro`, `en`); one site-wide switcher drives both UI text and which recipe translation is fetched |
| API backend             | Python + FastAPI                                         | REST API; per-user JWT (`PyJWT`) auth against the `users` table, passwords hashed with `bcrypt`; `is_admin`/`is_super_admin` gate the back office and Settings respectively |
| Scraper workers         | Python + Pika (RabbitMQ client), httpx (fetch), Playwright (headless-browser fetch for Instagram), BeautifulSoup4 with the `lxml` parser backend (strip boilerplate before it reaches Claude — `lxml` over stdlib `html.parser` for real-world malformed-HTML resilience, see Design Decisions), stdlib `urllib.robotparser`, Pillow (image resize/compress) | Consume import/reparse jobs, respect robots.txt + rate limits, fetch pages, clean HTML, download + process images |
| AI parsing/translation  | Claude API (Anthropic) or DeepSeek, both via the `anthropic` Python SDK — `claude-haiku-4-5`/`deepseek-v4-flash` for extraction/parsing, `claude-sonnet-5`/`deepseek-v4-pro` for translation | Bookmark HTML → candidate recipe links is a plain BeautifulSoup `<a href>` scan (`api/app/bookmark_parser.py`), not an AI call — Claude/DeepSeek only get involved once a link is actually selected for import, same as a single URL; raw (cleaned) page → cleaned recipe JSON, one translation per `SUPPORTED_LANGUAGES` entry, in a single tool-use call; a second tool-use call parses ingredient lines into structured food/quantity/unit for nutrition lookup; a third tool-use call re-translates a hand-edited recipe into every other language after a back-office edit or a reparse. Provider is an admin-editable setting (`app_settings.preferred_ai_provider`) — DeepSeek is reached through its own Anthropic-API-compatible endpoint, so no separate SDK or request-shape branch is needed — see Design Decisions ("Claude cost optimization", "DeepSeek as an alternate AI provider") |
| Nutrition data           | CalorieNinjas API                                         | Free tier, single natural-language query per lookup; provides both per-100g nutrient panels and a real per-line gram estimate for common ingredients — see Design Decisions ("Ingredient nutrition") |
| Account security         | `bcrypt` (password hashing), Cloudflare Turnstile (CAPTCHA on signup/resend/anonymous contact form), `email-validator` | Signup/resend/an anonymous contact submission are all CAPTCHA-gated; login is gated on email verification |
| Outbound email           | SMTP (stdlib `smtplib`), admin-configured host/port/credentials | Worker sends account-verification emails (`worker/app/email_handlers.py`) and contact-form notifications (`worker/app/contact_handlers.py`), each off its own queue |
| Message queue           | RabbitMQ                                                  | Decouples API from long-running scrape/import/nutrition/translation-sync/reparse/email/contact jobs; queues (`import_jobs`, `nutrition_jobs`, `ingredient_refresh_jobs`, `translation_sync_jobs`, `recipe_reparse_jobs`, `email_jobs`, `contact_message_jobs`) are all consumed by the same worker container |
| Database                | PostgreSQL                                                | Recipes (owned per-user, opt-in shared), categories, import status, `users` (incl. a lifetime `imported_recipes_count`)/email-verification/favorites, a single-row `app_settings` table for admin-editable config (incl. `max_imports_per_user`), `ingredients`/`recipe_ingredient_links` for nutrition (see Data Model) |
| Image storage           | Docker named volume (`images_data`), mounted into both `api` and `worker`, served by the API via `StaticFiles` at `/images` | Worker downloads + writes JPEGs there; API serves them read-only; not hotlinked from source sites |
| Reverse proxy           | Caddy                                                      | TLS termination (automatic Let's Encrypt), routes `/` to the SPA and `/api` to the backend — production only, see [Deployment](#deployment) |
| Orchestration            | Docker Compose                                            | One compose stack for local dev (Fedora) and prod (Raspberry Pi, arm64 images) |

## UI Conventions

Reference this before building any new frontend feature — reusing what's here keeps new UI
consistent with the rest of the app for free, instead of every screen re-deriving its own look and
feel. Most of this was established while building the recipe search box (see the "Recipe search"
Design Decision) and the confirm-dialog/pagination pieces before it; treat it as the baseline, not
a one-off.

- **Design tokens** (`src/index.css`, Tailwind v4 `@theme` block) — a warm/rustic palette:
  `cream`/`cream-card` (backgrounds), `ink` (text, used at full opacity for primary text and at
  `/50`–`/60` opacity for secondary/muted text — see state patterns below), `terracotta`/
  `terracotta-dark` (primary accent/CTA), `olive`/`olive-light` (borders, secondary surfaces), plus
  `font-serif` for headings. Reach for these token classes (`text-ink/60`, `border-olive/30`,
  `bg-terracotta`, etc.) rather than introducing new hex values or Tailwind's default palette.
- **Reusable primitives (`src/ui/`)** — check here before writing something new:
  - `buttonStyles.ts` — `primaryButton`, `secondaryButton`, `dangerButton` (outline, for
    triggering a destructive action), `dangerButtonSolid` (solid fill, reserved for the confirm
    step itself). All four already bake in `focus-visible:outline` and `disabled:` states.
  - `useConfirm.tsx` + `ConfirmDialog.tsx` — async, styled drop-in for `window.confirm(...)`
    (`if (!(await confirm(message))) return;`). Use this for every destructive action instead of
    the native browser dialog.
  - `sharing/ShareRecipeDialog.tsx` — not a shared primitive itself, but the reference for a
    *content-rich* modal (a list, not a single yes/no choice): reuses `ConfirmDialog`'s exact shell
    (portal via `createPortal`, backdrop/panel animation classes, `Escape`-to-close, body-scroll
    lock) with its own body. Copy this shape for the next dialog that needs more than confirm/cancel
    rather than stretching `ConfirmDialog` itself to fit.
  - `Pagination.tsx` — the shared page-number control; reuse for any new paginated list rather than
    hand-rolling prev/next buttons.
  - `useDebouncedValue.ts` / `useRecipeSearch.ts` — the generic debounce hook and its 1.5s/3-
    character-minimum specialization used by the recipe search boxes. Reuse `useRecipeSearch`
    verbatim for any new "filter as you type" input; reach for the lower-level
    `useDebouncedValue` only if the timing/threshold rules genuinely differ.
  - `searchMatch.ts` — the diacritic-insensitive, AND-substring, any-word-order title matcher used
    for client-side filtering (e.g. the Import page's already-loaded list). Reuse it rather than
    writing a new `.includes()` check for any similar client-side filter.
  - `nutritionIcons.tsx`, `hostnameOf.ts` — small presentational/formatting helpers; check before
    re-implementing similar formatting inline.
- **State pattern cookbook** — the same four states recur on every list/feed (`RecipeBrowser.tsx`,
  `RecipeManager.tsx`), rendered with these exact classes:
  - Loading (more): `<p className="text-sm text-ink/50">{t.section.loadingMore}</p>`
  - Error: `<p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>`
  - Empty (nothing to show, no filter active): `<p className="text-ink/60">{t.section.empty}</p>`
  - No search/filter results (distinct from genuinely empty — don't conflate the two messages):
    `<p className="text-ink/60">{t.section.noSearchResults}</p>`, branched on whether a filter is
    active, e.g. `{search ? t.section.noSearchResults : t.section.empty}`
  - Infinite scroll: an `aria-hidden="true"` sentinel `<div>` observed via `IntersectionObserver`
    (see `useInfiniteRecipes.ts`), not a manual "load more" button.
- **Accessibility** — expected on every new interactive piece, not opt-in: `aria-labelledby` tying
  a `<section>` to its own heading `id`; `aria-label` on any input without a visible `<label>`
  (mirror the placeholder text, as the search boxes do); `focus-visible:outline` on every
  clickable/focusable element (already in `buttonStyles.ts` — replicate it on any one-off control);
  `role="alert"` on inline error text; `prefers-reduced-motion` respected for any new animation
  (see the `@media (prefers-reduced-motion: reduce)` block in `index.css`).
- **i18n** — every user-facing string goes through `t.section.key` from `useLanguage()`, never a
  hardcoded literal. A new string needs a key added to *both* `src/i18n/translations/en.ts` and
  `ro.ts` in the same change. The `Translation` type is inferred from `en.ts`, and `ro.ts` is
  declared as `const ro: Translation = {...}` — so a key missing from *either* file is a compile
  error (`tsc -b`/the frontend build catches it), not something that has to be checked by hand.
- **Testing** — every new interactive component/hook gets a Vitest + React Testing Library test in
  `src/tests/`, named after what it tests (`ComponentName.test.tsx`, `useSomething.test.ts`).
  Anything debounced follows `useRecipeSearch.test.ts`'s pattern: `vi.useFakeTimers({
  shouldAdvanceTime: true })`, `userEvent.setup({ advanceTimers: vi.advanceTimersByTime })`, and
  `await act(() => vi.advanceTimersByTimeAsync(ms))` around the wait.
- **Docs** — after a UI change, run the `update-readme` skill so this file (Status, Features, this
  section, Testing counts, Design Decisions) stays current instead of drifting from what's shipped.

## Project Structure

```
cookbook/
├── readme.MD
├── docker-compose.yml
├── docker-compose.override.yml     # local dev overrides (hot reload, exposed ports)
├── .env.example
├── scripts/
│   └── backup.sh                   # cron-driven: pg_dump + tar of images_data into ./backups/,
│                                    #   kept-oldest-in-range retention (~4-day/~8-day slots,
│                                    #   see Design Decisions) — see Deployment
├── maintenance/                    # ops tooling that runs OFF the VPS, not part of the app itself
│   ├── README.md                   # setup steps for pull-cookbook-backups.sh
│   └── pull-cookbook-backups.sh    # rsync/ssh pull of ./backups/{db,images} onto a separate
│                                    #   machine (e.g. a Raspberry Pi), own KEEP_COUNT retention
├── frontend/                       # React + TypeScript SPA (front office + back office)
│   ├── src/
│   │   ├── frontoffice/             # LandingPage (logged-out home + "From the community" section),
│   │   │                            #   RecipeBrowser (logged-in home: My recipes / From the
│   │   │                            #   community split, collapsing to one flat list while the
│   │   │                            #   Favorites filter is active — see Design Decisions,
│   │   │                            #   "Splitting Import out of the account page" — plus the "Add
│   │   │                            #   or import recipes" button linking to /import), RecipeDetail
│   │   │                            #   (/recipes/:id, owns the portions stepper state and scales
│   │   │                            #   each ingredient's gram annotation by it) + NutritionPanel
│   │   │                            #   (calories/protein/carbs/sugars/fat per serving, icon
│   │   │                            #   tiles, plus an optional scaled batch-total row keyed off
│   │   │                            #   the portions prop), CategoryNav (category
│   │   │                            #   pills + a separately-colored, independently-toggled
│   │   │                            #   Favorites pill — combinable with a category, not part of
│   │   │                            #   the same single-select group), RecipeCard,
│   │   │                            #   recipeSections.ts (isSectionHeader/stripSectionHeader —
│   │   │                            #   renders a "### "-prefixed ingredient/step line as a
│   │   │                            #   sub-heading instead of a bullet/numbered item),
│   │   │                            #   ingredientScaling.ts (scaleIngredientQuantity — rewrites
│   │   │                            #   just the leading quantity of a free-text ingredient line
│   │   │                            #   for the portions stepper, e.g. "400 g lentils" at ratio 3;
│   │   │                            #   leaves a line with no recognizable leading quantity as-is),
│   │   │                            #   QrCode.tsx (renders a `qrcode-generator` module matrix as
│   │   │                            #   inline SVG <rect>s — used by the print-only QR/URL block)
│   │   ├── account/                 # AccountPage (/account — just profile + change password now),
│   │   │                            #   ImportPage (/import — "Add a recipe" link, manual/bookmark
│   │   │                            #   import forms, and RecipeList of what the caller has already
│   │   │                            #   added, each with a share/unshare toggle, a delete button
│   │   │                            #   (DELETE /recipes/{id}, owner-or-admin, behind the same
│   │   │                            #   shared ConfirmDialog the backoffice delete uses), and a
│   │   │                            #   per-recipe category selector (PATCH /recipes/{id}/category,
│   │   │                            #   manual or imported alike) — renders ImportManager and
│   │   │                            #   BookmarkImportPanel from backoffice/ too, since /imports is
│   │   │                            #   scoped per-caller; see Design Decisions, "Splitting Import
│   │   │                            #   out of the account page" for why favorites became a
│   │   │                            #   RecipeBrowser filter instead of a section here),
│   │   │                            #   PendingImportsPanel (post-import review: an unreviewed
│   │   │                            #   import's card w/ Instagram play-button warning + an
│   │   │                            #   "AI-selected category: {name}" label + Edit link +
│   │   │                            #   acknowledge button; an undismissed failed job's card w/
│   │   │                            #   canned error-kind message + dismiss button — see Design
│   │   │                            #   Decisions, "Post-import review panel"), RecipeEditPage
│   │   │                            #   (/recipes/:id/edit — owner-or-admin full per-language edit,
│   │   │                            #   the same field set as RecipeManager's inline form minus the
│   │   │                            #   admin-only actions, "back"/save-redirect goes to /import),
│   │   │                            #   RecipeSubmitForm ("Add a recipe", with a share-with-
│   │   │                            #   community checkbox, "back" link goes to /import)
│   │   ├── backoffice/              # CategoryManager, ImportManager (submit URL/Instagram link —
│   │   │                            #   no category picker any more, Claude suggests one after
│   │   │                            #   extraction, see PendingImportsPanel — approve-to-trigger,
│   │   │                            #   polls while active — reused inside AccountPage for
│   │   │                            #   non-admins; shows a non-admin's lifetime import usage and
│   │   │                            #   blurs+disables Add once the limit is hit; accepts an
│   │   │                            #   optional reloadTrigger prop so a job created elsewhere,
│   │   │                            #   e.g. BookmarkImportPanel's batch, shows up here too — see
│   │   │                            #   Design Decisions, "Bookmark import"),
│   │   │                            #   BookmarkImportPanel (separate "Import from bookmarks"
│   │   │                            #   section: load a bookmark HTML file, POST .../bookmark/parse
│   │   │                            #   returns candidate links, check the ones to import — capped
│   │   │                            #   at the caller's remaining quota, an already-imported link
│   │   │                            #   shown disabled with a badge — then POST .../bookmark
│   │   │                            #   creates one ImportJob per selection), plus
│   │   │                            #   HowToImportBookmarksDialog (a "How do I export my
│   │   │                            #   bookmarks?" link opens a scrollable overlay with per-browser
│   │   │                            #   steps, closed by a single OK button — same overlay shape as
│   │   │                            #   legal/TermsOverlay.tsx),
│   │   │                            #   RecipeManager (CRUD + full per-language editing incl. image
│   │   │                            #   upload/replace, preview/approve, owner + shared badges,
│   │   │                            #   processing-status badge, a Reparse button per imported
│   │   │                            #   recipe + a "Reparse all imported" bulk action — nutrition/
│   │   │                            #   translation sync is automatic, no button for those),
│   │   │                            #   FailedImportsManager (/backoffice/failed-imports — every
│   │   │                            #   failed import job, paginated, full raw error regardless of
│   │   │                            #   whether the owner already dismissed it, Retry/Delete),
│   │   │                            #   SettingsManager (view/edit app_settings incl. SMTP/
│   │   │                            #   Turnstile/max_imports_per_user, Apply = live PATCH,
│   │   │                            #   super-admin only), IngredientRefreshPanel ("Reparse all
│   │   │                            #   ingredients" button, polls while queued/processing),
│   │   │                            #   UsersManager (super-admin only: every account's stats
│   │   │                            #   table + a per-row expandable, paginated read-only recipe
│   │   │                            #   list, GET /users), LoginForm — all gated behind
│   │   │                            #   AuthContext. App.tsx's BackofficeLayout renders LoginForm
│   │   │                            #   when unauthenticated, else a Recipes/Failed imports/Users/
│   │   │                            #   Settings sub-nav + <Outlet /> across nested /backoffice
│   │   │                            #   routes
│   │   ├── ui/                      # buttonStyles.ts, nutritionIcons.tsx (hand-rolled inline SVGs:
│   │   │                            #   flame/drumstick/wheat/sugar-cubes/droplet/servings),
│   │   │                            #   Pagination.tsx (classic numbered pagination, shared by
│   │   │                            #   RecipeManager and UsersManager's per-user recipe list),
│   │   │                            #   hostnameOf.ts (shared by RecipeManager, RecipeDetailView,
│   │   │                            #   and UsersManager for the "imported from {domain}" link)
│   │   ├── auth/                    # AuthContext.tsx (useAuth: isAuthenticated/login/logout, token
│   │   │                            #   + role flags in localStorage), SignupForm (email/password +
│   │   │                            #   Turnstile), ForgotPasswordPage (/forgot-password),
│   │   │                            #   ResetPasswordPage (/reset-password?token=),
│   │   │                            #   VerifyEmailPage (/verify-email?token=),
│   │   │                            #   TurnstileWidget (loads the Cloudflare script, wraps
│   │   │                            #   site-key/callback plumbing), useFavoriteIds
│   │   ├── contact/                 # ContactPage.tsx (/contact — reachable logged in or out;
│   │   │                            #   TurnstileWidget shown/required only when logged out, via
│   │   │                            #   useAuth's isAuthenticated)
│   │   ├── i18n/                    # config.ts (SUPPORTED_LANGUAGES, default "ro"), translations/
│   │   │                            #   {ro,en}.ts, LanguageContext.tsx (useLanguage/useT, localStorage)
│   │   ├── api/                     # fetch-based API client (attaches Authorization: Bearer <token>)
│   │   ├── index.css                # Tailwind v4 entry + @theme (warm/rustic palette)
│   │   └── tests/                   # Vitest + React Testing Library
│   ├── package.json
│   └── Dockerfile                  # multi-stage: dev (vite) / production (nginx)
├── api/                            # FastAPI backend
│   ├── app/
│   │   ├── routers/                # auth.py (POST /auth/signup, /resend-verification,
│   │   │                           #   /verify-email, /login — the last one also stamps
│   │   │                           #   users.last_login_at — /forgot-password, /reset-password),
│   │   │                           #   users.py (GET /users/me — incl.
│   │   │                           #   imported_recipes_count, PATCH /users/me/password, GET
│   │   │                           #   /users — super-admin only, every account + live owned/
│   │   │                           #   shared recipe counts via two correlated scalar subqueries),
│   │   │                           #   categories.py, recipes.py (CRUD + /approve + /share +
│   │   │                           #   /category + /reparse + /reparse-all-imported,
│   │   │                           #   owner/visibility-scoped — the `owner` list filter also
│   │   │                           #   accepts an explicit user id for an admin caller, not just
│   │   │                           #   "me", powering the Users page's per-user recipe list;
│   │   │                           #   `PATCH .../category` is owner-or-admin, unlike the
│   │   │                           #   admin-only `PUT .../{id}` full edit — plus
│   │   │                           #   /users/me/favorites + /users/me/submissions on a second
│   │   │                           #   router in the same module), imports.py (CRUD + /approve,
│   │   │                           #   deferred publish for admins, immediate for everyone else,
│   │   │                           #   scoped to the caller unless admin, 403s a non-admin past
│   │   │                           #   their lifetime import limit; also POST /imports/bookmark/
│   │   │                           #   parse — reads an uploaded bookmark HTML file, returns
│   │   │                           #   candidate links + which are already imported + the caller's
│   │   │                           #   remaining quota, writes nothing — and POST /imports/bookmark
│   │   │                           #   — creates one ordinary ImportJob per selected URL, same
│   │   │                           #   admin/non-admin publish split as a single import, skips
│   │   │                           #   duplicates instead of erroring, 400s only if the *new* URLs
│   │   │                           #   alone exceed the caller's remaining quota), images.py (POST /images,
│   │   │                           #   any logged-in user), languages.py, settings.py (GET/PATCH
│   │   │                           #   /settings, router-level require_super_admin),
│   │   │                           #   public_settings.py (GET /settings/public — Turnstile site
│   │   │                           #   key + max_imports_per_user, for the pre-login signup page
│   │   │                           #   and the Account page respectively),
│   │   │                           #   nutrition.py (GET /recipes/{id}/nutrition, public + live-
│   │   │                           #   computed — no POST here, the worker queues its own
│   │   │                           #   nutrition job right after a successful import),
│   │   │                           #   ingredients.py (GET/POST /ingredients/refresh, both admin —
│   │   │                           #   global "reparse all ingredients" job, not per-recipe),
│   │   │                           #   contact.py (POST /contact — reachable both logged in and
│   │   │                           #   out via get_optional_current_user; anonymous requires a
│   │   │                           #   verified Turnstile token, logged-in skips it)
│   │   ├── models/                 # SQLAlchemy models (User [+is_admin/is_super_admin/is_verified/
│   │   │                           #   language — snapshotted at signup, picks the verification
│   │   │                           #   email's language/
│   │   │                           #   imported_recipes_count — lifetime, never decremented/
│   │   │                           #   last_login_at — stamped on login only, a proxy for "last
│   │   │                           #   used" rather than a full activity log],
│   │   │                           #   EmailVerificationToken, PasswordResetToken, EmailJob, Category, Recipe
│   │   │                           #   [+owner_user_id, is_shared, estimated_servings],
│   │   │                           #   RecipeTranslation, RecipeFavorite, ImportJob
│   │   │                           #   [+created_by_user_id, INSTAGRAM type], TranslationSyncJob,
│   │   │                           #   RecipeReparseJob, AppSettings — single-row admin-editable
│   │   │                           #   settings table incl. SMTP/Turnstile/max_imports_per_user,
│   │   │                           #   Ingredient — canonical per-100g nutrition reference,
│   │   │                           #   RecipeIngredientLink — the stored
│   │   │                           #   ingredient-line-to-Ingredient+grams mapping, NutritionJob,
│   │   │                           #   IngredientRefreshJob, ContactMessage
│   │   │                           #   [+submitted_by_user_id — set only when the submitter was
│   │   │                           #   logged in, purely informational])
│   │   ├── auth.py                 # create_access_token, get_current_user/get_optional_current_user,
│   │   │                           #   require_admin, require_super_admin (FastAPI dependencies) —
│   │   │                           #   get_current_user re-reads the User row every request (live
│   │   │                           #   is_admin/is_super_admin, token_valid_after check)
│   │   ├── captcha.py              # verify_turnstile — server-side check against Cloudflare's
│   │   │                           #   siteverify API
│   │   ├── recipe_sections.py      # SECTION_HEADER_PREFIX ("### ") + is_section_header/
│   │   │                           #   strip_section_header — kept in sync by hand with the worker
│   │   │                           #   and frontend copies of the same convention
│   │   ├── bookmark_parser.py      # parse_bookmark_links — plain BeautifulSoup <a href> scan of
│   │   │                           #   an uploaded bookmark-export HTML file, deduped by URL,
│   │   │                           #   http(s)-only; no AI call, no DB access
│   │   ├── schemas/                # Pydantic request/response schemas, incl. nutrition.py,
│   │   │                           #   ingredient_refresh.py, contact_message.py
│   │   │                           #   [ContactMessageCreate — a model_validator requires at
│   │   │                           #   least one of email/phone], bookmark.py
│   │   │                           #   [BookmarkParseResponse, BookmarkImportRequest,
│   │   │                           #   BookmarkImportResult]
│   │   ├── tests/                  # pytest, FastAPI TestClient
│   │   ├── queue.py                # RabbitMQ publisher (pika) — publish_import_job,
│   │   │                           #   publish_nutrition_job, publish_ingredient_refresh_job,
│   │   │                           #   publish_translation_sync_job, publish_reparse_job,
│   │   │                           #   publish_email_job, publish_contact_message_job
│   │   ├── settings_service.py     # get_settings (get-or-create), update_settings (validates +
│   │   │                           #   masks secrets) — see Design Decisions
│   │   ├── main.py                 # also mounts StaticFiles at /images -> settings.images_dir
│   │   ├── database.py
│   │   └── config.py                # env-only config: database_url, rabbitmq_url, jwt_secret,
│   │                                 #   jwt_expires_minutes — everything admin-editable, including
│   │                                 #   per-user credentials, lives in the DB instead (see below)
│   ├── migrations/                 # Alembic — 0001-0009 as before (categories/recipes, import_jobs,
│   │                                #   recipe_translations split, app_settings, ingredient nutrition,
│   │                                #   CalorieNinjas rename), plus: instagram import type 0010,
│   │                                #   translation_sync_jobs 0011, users 0012, email_verification_
│   │                                #   tokens 0013, recipe_favorites 0014, email_jobs 0015, rename
│   │                                #   recipes.submitted_by 0016, app_settings SMTP/Turnstile
│   │                                #   fields 0017, seed the migration-era admin as a real users
│   │                                #   row 0018, users.is_super_admin 0019, recipe ownership +
│   │                                #   is_shared (rename submitted_by -> owner, backfill) 0020,
│   │                                #   users.terms_accepted_at/terms_version 0021, recipe_
│   │                                #   translations.slug 0022, app_settings.
│   │                                #   backoffice_recipes_page_size 0023, recipe_reparse_jobs
│   │                                #   table 0024, app_settings.max_imports_per_user +
│   │                                #   users.imported_recipes_count 0025, users.language 0026,
│   │                                #   users.last_login_at 0027, recipes.import_reviewed_at +
│   │                                #   import_jobs.error_kind/dismissed_at 0028, import_jobs.
│   │                                #   admin_reviewed_at 0029, import_jobs.category_id nullable
│   │                                #   (AI-suggested, not requester-picked, category) 0030,
│   │                                #   contact_messages table + app_settings.
│   │                                #   contact_recipient_email 0031
│   ├── requirements.txt
│   ├── requirements-dev.txt
│   └── Dockerfile
└── worker/                         # RabbitMQ consumer: fetch -> Claude -> download images -> insert
    ├── app/
    │   ├── consumer.py             # connects (with retry), consumes `import_jobs`, `nutrition_jobs`,
    │   │                           #   `ingredient_refresh_jobs`, `translation_sync_jobs`,
    │   │                           #   `recipe_reparse_jobs`, `email_jobs`, AND
    │   │                           #   `contact_message_jobs` — all seven on one connection/channel,
    │   │                           #   same container, see Design Decisions ("Ingredient nutrition")
    │   ├── handlers.py             # handle_import_job — orchestrates fetch -> extract -> resolve
    │   │                           #   Claude's suggested category to a real category_id
    │   │                           #   (_resolve_category_id) -> process images -> insert recipe
    │   │                           #   (owner_user_id from the job's creator, is_shared always
    │   │                           #   False) + one translation row per language; on success, also
    │   │                           #   increments the owner's lifetime imported_recipes_count and
    │   │                           #   creates + publishes a NutritionJob for the new recipe
    │   ├── reparse_handlers.py     # handle_reparse_job — re-fetches the recipe's existing
    │   │                           #   source_url (or re-fetches the Instagram post), re-runs
    │   │                           #   extraction, and updates the existing RecipeTranslation rows
    │   │                           #   in place (slug/images untouched) instead of inserting a new
    │   │                           #   Recipe; also re-enqueues nutrition enrichment on success;
    │   │                           #   still builds a category list for the shared extraction
    │   │                           #   prompt but deliberately ignores the returned suggestion —
    │   │                           #   see Design Decisions ("AI-suggested import category")
    │   ├── recipe_sections.py      # SECTION_HEADER_PREFIX ("### ") + is_section_header/
    │   │                           #   strip_section_header — kept in sync by hand with the api and
    │   │                           #   frontend copies of the same convention
    │   ├── instagram_client.py     # fetch_instagram_post — Playwright headless-browser fetch of a
    │   │                           #   post/reel's caption, comments, and preview image, since
    │   │                           #   Instagram blocks a plain httpx GET
    │   ├── translation_sync_handlers.py  # handle_translation_sync_job — Claude re-translates an
    │   │                           #   edited recipe's content into every other configured
    │   │                           #   language, then re-enqueues nutrition enrichment
    │   ├── email_handlers.py       # handle_email_job — sends a verification email over SMTP using
    │   │                           #   the admin-configured host/port/credentials, in the user's
    │   │                           #   language (en/ro copy only, falls back to en)
    │   ├── contact_handlers.py     # handle_contact_message_job — emails a /contact submission to
    │   │                           #   app_settings.contact_recipient_email over SMTP; fails
    │   │                           #   cleanly (not a crash) when that setting is blank. No
    │   │                           #   Reply-To header on the sent message — live-tested against
    │   │                           #   this deployment's real SMTP provider and found it silently
    │   │                           #   rejects the whole send when Reply-To doesn't match the
    │   │                           #   authenticated From address, so the visitor's email is only
    │   │                           #   ever in the body text
    │   ├── queue.py                # publish_nutrition_job — used by handlers.py to auto-enqueue
    │   │                           #   enrichment right after a successful import
    │   ├── nutrition_handlers.py   # handle_nutrition_job — Claude-parses ingredient lines ->
    │   │                           #   resolves each against the local Ingredient cache or
    │   │                           #   CalorieNinjas -> writes RecipeIngredientLink rows, then sets
    │   │                           #   recipe.estimated_servings from total resolved grams ÷
    │   │                           #   STANDARD_PORTION_GRAMS (not a Claude guess); skips a line matching
    │   │                           #   recipe_sections' SECTION_HEADER_PREFIX defensively, even if
    │   │                           #   the extraction prompt didn't; one bad ingredient line is
    │   │                           #   skipped, not a whole-job failure
    │   ├── ingredient_refresh_handlers.py  # handle_ingredient_refresh_job — re-fetches
    │   │                           #   CalorieNinjas data for every existing Ingredient row by its
    │   │                           #   normalized name; one ingredient's failure is skipped, not a
    │   │                           #   whole-job failure
    │   ├── nutrition_api_client.py # lookup_nutrition (CalorieNinjas REST API, one call per
    │   │                           #   natural-language query), extract_nutrients_per_100g
    │   ├── scraping.py             # robots.txt check + fetch_page (httpx) — strips
    │   │                           #   <script>/<style>/<nav>/<footer>/<header>/<aside>/<form>/
    │   │                           #   <iframe>/<svg>, comments, and noisy attributes
    │   │                           #   (class/style/data-*/on*/aria-*) via BeautifulSoup (lxml
    │   │                           #   backend, not stdlib html.parser — see Design Decisions,
    │   │                           #   "A real import that turned out to be three separate bugs")
    │   │                           #   *before* truncating to max_html_chars, so the char budget
    │   │                           #   goes to recipe content, not boilerplate — see Design
    │   │                           #   Decisions ("Claude cost optimization"); also recovers a
    │   │                           #   JSON-LD Article's articleBody and widens a templated
    │   │                           #   lazy-load image src, same Design Decisions entry;
    │   │                           #   ScrapeDisallowedError
    │   ├── rate_limiter.py         # DomainRateLimiter — in-memory, per-domain, process-local
    │   ├── claude_client.py        # MODEL (claude-sonnet-5, used by translate_recipe only) vs.
    │   │                           #   EXTRACTION_MODEL (claude-haiku-4-5) — mechanical,
    │   │                           #   forced-tool-call extraction/parsing is far cheaper on Haiku
    │   │                           #   with no observed quality loss; extract_recipe — single
    │   │                           #   tool-use call: extract/clean, one translation per
    │   │                           #   `SUPPORTED_LANGUAGES` entry, plus a best-matching category
    │   │                           #   name chosen from the real, current list given in the prompt
    │   │                           #   (_category_instruction), in the same call — same for
    │   │                           #   parse_recipe_from_text; parse_ingredients_for_nutrition —
    │   │                           #   another tool-use call,
    │   │                           #   ingredient lines -> structured food/quantity/unit/grams
    │   │                           #   (servings is computed afterward, not part of this call —
    │   │                           #   see Design Decisions); translate_recipe — third tool-use call,
    │   │                           #   on Sonnet, re-translates an edited recipe into every other
    │   │                           #   language; every call takes a `provider` ("claude"/
    │   │                           #   "deepseek", default "claude") — DeepSeek reuses the same
    │   │                           #   `anthropic.Anthropic` client pointed at DeepSeek's own
    │   │                           #   Anthropic-compatible base_url, with its own model pair
    │   │                           #   (deepseek-v4-flash/deepseek-v4-pro) — see Design Decisions
    │   │                           #   ("DeepSeek as an alternate AI provider")
    │   ├── images.py               # process_images — download, downscale, compress to JPEG,
    │   │                           #   save under images_dir; skips (not fails) bad images
    │   ├── models.py               # User [+imported_recipes_count — lifetime, incremented here on
    │   │                           #   a successful import; the one field the worker writes on this
    │   │                           #   otherwise-read-only mirror], ImportJob, Recipe, Category
    │   │                           #   [minimal — id/name/slug, no relationship field, added so
    │   │                           #   handlers.py can resolve Claude's suggested category name],
    │   │                           #   RecipeTranslation, RecipeReparseJob, AppSettings, Ingredient,
    │   │                           #   RecipeIngredientLink, NutritionJob, IngredientRefreshJob,
    │   │                           #   TranslationSyncJob, ContactMessage (mirror the API's
    │   │                           #   models; see Design Decisions)
    │   ├── settings_service.py     # get_settings — reads app_settings fresh once per job (no
    │   │                           #   cache), read-only from the worker's side
    │   ├── tests/                  # pytest, in-memory SQLite, httpx/Claude/Playwright/smtplib mocked
    │   ├── main.py
    │   ├── database.py
    │   └── config.py
    ├── requirements.txt
    ├── requirements-dev.txt
    └── Dockerfile
```

## Getting Started

Requires Docker and Docker Compose. This brings up Postgres, RabbitMQ, the API, the worker, and the
frontend.

```bash
cp .env.example .env        # fill in real values, especially POSTGRES_PASSWORD/JWT_SECRET
docker compose up --build
```

- Frontend (dev, hot reload): http://localhost:5173
- API: http://localhost:8000 (health check at `/health`)
- Postgres: exposed on `localhost:5432` in dev via the override file
- RabbitMQ management UI: http://localhost:15672 (login with `RABBITMQ_USER`/`RABBITMQ_PASSWORD`
  from `.env`)
- Worker has no HTTP surface; it logs to `docker compose logs -f worker`. Editing `worker/app/`
  requires `docker compose restart worker` (no reload loop for the consumer, unlike the API/frontend)

Every mutating route now needs a real per-user account: sign up at http://localhost:5173/signup
(this needs SMTP configured — see Backoffice → Settings, super-admin only — for the verification
email to actually send; for pure local dev, flipping that account's `users.is_verified` to `true`
directly in Postgres skips needing real SMTP). Then try the import pipeline end to end from the
UI's "Import from URL" form, or from curl (needs a real `ANTHROPIC_API_KEY` set in Settings for the
job to actually reach `done` — without one it still fetches the page respecting robots.txt/rate
limits, then fails cleanly at the Claude call):

```bash
TOKEN=$(curl -s -X POST http://localhost:8000/auth/login -H "Content-Type: application/json" \
  -d '{"email": "<your email>", "password": "<your password>"}' \
  | python3 -c "import sys,json;print(json.load(sys.stdin)['access_token'])")

# At least one category must already exist — the worker fails the job immediately if none do
# (see _resolve_category_id), since it has nothing for Claude to pick from.
curl -X POST http://localhost:8000/categories -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"name": "Desserts"}'

curl -X POST http://localhost:8000/imports -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" -d '{"source": "https://example.com/some-recipe"}'
# non-admin account: {"id":1,"category_id":null,...,"status":"queued",...}   (queues immediately)
# admin account:      {"id":1,"category_id":null,...,"status":"pending",...} (needs a separate approve)

curl http://localhost:8000/imports/1 -H "Authorization: Bearer $TOKEN"
# with a real ANTHROPIC_API_KEY:    {"id":1,"category_id":1,...,"status":"done","error":null,...}
#   (category_id is whatever Claude picked, resolved against the categories that exist)
# without one:                      {"id":1,"category_id":null,...,"status":"failed","error":"unexpected error: ...auth...",...}
```

### Running tests locally (without Docker)

```bash
# API
cd api
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
pytest

# Worker
cd worker
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
pytest

# Frontend
cd frontend
npm install
npm test        # vitest
npm run build   # type-checks (tsc -b) and produces a production bundle
```

## Core Workflows

### 0. Signup, email verification, login, and password recovery
1. A visitor signs up (email/password — no username, see [Design Decisions](#design-decisions),
   "Removing usernames") and solves a Cloudflare Turnstile CAPTCHA (`POST /auth/signup`). The site
   key is fetched from `GET /settings/public` before the visitor has any account, let alone a
   token — it isn't secret, it's the same value embedded in the signup page's own HTML. If the
   email is already registered and verified, the form shows that inline along with a "Forgot your
   password?" link to workflow step 7 below, instead of a dead-end error.
2. The account is created with `is_verified=False` and `language` set to whichever of
   `supported_languages` the signup form was showing (falling back to `default_language` if the
   submitted value is missing/unsupported), and an `email_jobs` row is queued for the worker.
   The worker sends a verification email in that language — explaining what the site is, not just
   a bare link — over the admin-configured SMTP settings, linking back to
   `public_site_url + /verify-email?token=...`. Only "en"/"ro" copy exists in
   `worker/app/email_handlers.py` regardless of how many languages `supported_languages` lists;
   anything else falls back to English.
3. `POST /auth/login` (email + password) rejects an unverified account with a specific error, so
   the login form can point at the resend flow instead of just showing "invalid credentials."
4. `POST /auth/resend-verification` (also CAPTCHA-gated, now keyed by email) issues a fresh token
   and re-sends the email — for a lost/expired link, or a first signup that silently failed to send
   because SMTP wasn't configured yet. Signing up again with the same, still-unverified email
   transparently resends instead of erroring on a duplicate.
5. `POST /auth/verify-email` marks the account verified; `POST /auth/login` then succeeds and
   returns a JWT carrying `is_admin`/`is_super_admin`.
6. `JWT`'s `sub` claim is the account's email (previously username) — `auth.py`'s `AuthUser`
   carries `email` instead of `username` throughout the API.
7. **Forgot password**: `POST /auth/forgot-password` (CAPTCHA-gated) always returns the same
   generic "if that email has an account..." response whether or not the email is registered, to
   avoid leaking which emails are signed up — only a real match actually gets a
   `password_reset_tokens` row (1-hour expiry, single-use) and a `kind="password_reset"`
   `email_jobs` row. `POST /auth/reset-password` consumes the token and sets a new
   `password_hash`, same validation shape (not found/already used/expired) as `verify-email`. See
   [Design Decisions](#design-decisions).
8. **Sign in with Google**: the frontend's `GoogleSignInButton` renders Google's own button (via
   the Google Identity Services script, `clientId` fetched from `GET /settings/public`) and posts
   whatever ID token it gets back to `POST /auth/google`, which verifies the token's signature
   against Google's public keys (no client secret involved) and then, in order: (a) logs straight
   in if `users.google_sub` already matches; (b) else, on an email match, auto-links a verified
   account or claims-and-verifies an unverified one (invalidating its old password — see
   [Design Decisions](#design-decisions)); (c) else creates a new account, but only once
   `terms_accepted` is true — the first call omits it, gets a 400 back, and the frontend shows the
   same `TermsOverlay` component signup already uses before resubmitting the same token with
   `terms_accepted: true`. Every branch returns the same `LoginResponse` shape `POST /auth/login`
   does, so the frontend's `AuthContext.loginWithGoogle` just reuses `login`'s own
   token-persisting logic.

### 1. Manual authoring
Any signed-in user creates their own recipes from their account page (no AI involved); an admin
can additionally edit/delete anyone's from the back office. A newly-created recipe is private to
its owner unless they check "share with the community," in which case a non-admin's goes to
`unapproved` for the existing moderation step (workflow #4) and an admin's goes live immediately.
Full field-level editing (title/description/ingredients/steps/tips/images) is still admin-only,
from `RecipeManager` — a non-admin's one self-service edit is its **category**: the owner (or an
admin) can change it after the fact via `PATCH /recipes/{id}/category`, for a manually-added
recipe or an imported one alike (an import's category is only ever a guess made before the page
was even fetched). See [Design Decisions](#design-decisions), "Owner-editable category".

### 2. Single, Instagram, or bulk URL import
1. Any signed-in user submits one URL — including an Instagram post/reel link — from the back
   office (admin) or their own account page (everyone else). No category is picked up front any
   more — see step 4 below and [Design Decisions](#design-decisions), "AI-suggested import
   category". Each becomes an `import_jobs` row owned by that user (`created_by_user_id`),
   `category_id` starting `NULL`.
   - **Admin:** the API still lands the row `status=pending`, **not** yet sent to RabbitMQ — same
     review-before-fetch gate as before. The frontend (`ImportManager.handleSubmit`), though, calls
     **Approve** on it itself the instant creation returns, so from the admin's point of view the
     import just starts — see [Design Decisions](#design-decisions), "Approval gate moved to the
     import request, not the imported result".
   - **Everyone else:** since the result can never become public without the separate share step
     (workflow #1), there's nothing to gate — the job is queued and published immediately, unless
     the user has already hit their lifetime import limit (`users.imported_recipes_count >=
     app_settings.max_imports_per_user`), in which case `POST /imports` 403s instead of creating a
     job at all — see [Design Decisions](#design-decisions), "Lifetime import limit". Admins are
     exempt from this check.
2. `POST /imports/{id}/approve` publishes a `pending` job to RabbitMQ. A manual **Run import**
   button covering this still exists in the UI (for a job the auto-approve call itself failed to
   reach, and for **Retry** on a `failed` job — a deliberate manual action, not re-automated). The
   UI shows a per-URL status (`pending → queued → fetching → processing → done/failed`), polling
   while any job is mid-flight.
3. If the URL's host is `instagram.com`/`instagr.am`, the worker routes the job through a
   Playwright headless-browser fetch (`instagram_client.py`) that reads the post's caption, top
   comments, and preview image — a plain HTTP GET gets blocked, since Instagram serves mostly
   client-side-rendered content. Any other host goes through the original path: checks
   `robots.txt` (skips/fails the job if disallowed), otherwise applies a politeness rate limit
   (requests-per-domain-per-minute, configurable in the admin settings), then strips scripts,
   styles, nav/footer/header/aside/form/iframe/svg, comments, and noisy attributes from the fetched
   HTML before it's truncated to `max_html_chars` — see [Design Decisions](#design-decisions),
   "Claude cost optimization".
4. The worker sends the fetched (and, for HTML sources, cleaned) content to Claude — on
   `claude-haiku-4-5`, not Sonnet, since this is mechanical forced-tool-call extraction rather than
   open-ended reasoning — in a single call that extracts, cleans (drops any remaining boilerplate,
   keeps images, description, ingredients, tips), and produces one translation per configured site
   language (`SUPPORTED_LANGUAGES`) in the same pass. The same call also asks Claude to pick the
   single best-matching category from the app's real, current category list, given verbatim in the
   prompt (categories are free-text/admin-created, not a fixed enum) — see [Design
   Decisions](#design-decisions), "AI-suggested import category". A sub-group label line (e.g. "For
   the frosting:") comes back prefixed `"### "` instead of being folded into a regular
   ingredient/step — see [Design Decisions](#design-decisions), "Ingredient/step sub-groups".
5. Worker downloads referenced images to local storage, compresses them, and resizes them down to
   a default max dimension/size (configurable in the admin settings). It also resolves Claude's
   returned category name to a real `category_id` (case-insensitive exact match against the list
   sent in step 4, falling back to the first category by id if nothing matches) and writes it onto
   `import_jobs.category_id`. Before inserting anything, it also checks that at least one returned
   translation actually has real content (a non-empty title, and at least one of
   ingredients/steps) — Claude's forced tool-use call has no way to say "there's no recipe here,"
   so a dead URL that now redirects somewhere unrelated (e.g. the original post deleted, now
   bouncing to the site's homepage or the author's Instagram profile) would otherwise come back as
   an empty-but-valid tool call and get saved as a real, blank `APPROVED` recipe. If every
   returned translation is blank, the job fails with `error_kind = not_a_recipe` instead — see
   [Design Decisions](#design-decisions), "Blank recipes from a dead source URL". The same guard
   applies to a reparse (workflow #7), which updates an existing recipe's translations in place
   and would otherwise silently wipe out real, already-published content.
6. Worker inserts the recipe into PostgreSQL already `status = approved`, `owner_user_id` set to
   whoever created the import job, `is_shared = False` (imports are never shareable — see
   [Design Decisions](#design-decisions)), `category_id` from step 5, and `import_reviewed_at =
   NULL`, with one `recipe_translations` row per language, and `added_at`/`approved_at`
   timestamps. In the same transaction, the worker increments the owner's lifetime
   `imported_recipes_count` by one — this is what workflow step 1's limit check reads. Right after
   that commit, the worker automatically queues a nutrition job for the new recipe — see workflow
   #6 below.
7. The owner's Account page surfaces the finished recipe in a "Recently imported" card (filtered
   client-side on `source_url IS NOT NULL AND import_reviewed_at IS NULL`), showing the AI-picked
   category as a small "AI-selected category: {name}" label, until they click **OK, got it**
   (`POST /recipes/{id}/acknowledge-import`, owner-or-admin, 400 on a non-import), which sets
   `import_reviewed_at`. The category itself can be corrected any time from the recipe's own Edit
   page (`/recipes/{id}/edit`), which already has a category selector — no separate approval step
   just for a wrong category. On failure, the worker also sets `import_jobs.error_kind`
   (`disallowed` for a `robots.txt` block, `not_a_recipe` for a technically-successful extraction
   that came back blank, `technical` for everything else) alongside the existing `error` text; the
   same card area shows a canned message keyed off `error_kind` — never the raw
   `error`, which stays admin-only — until the owner clicks **OK** (`POST /imports/{id}/dismiss`,
   400 unless the job is `failed`), which sets `import_jobs.dismissed_at`. Both flags only ever
   affect the owner's own account view: an admin's `/backoffice/failed-imports` page (paginated,
   `GET /imports?status=failed&limit=&offset=`) ignores `dismissed_at` entirely and always shows
   the full history with the raw error. See [Design Decisions](#design-decisions), "Post-import
   review panel".

A URL already imported, or already sitting anywhere in the queue **for that same user**, is
rejected with a `409` shown inline — scoped per owner, not globally, so two different users can
each import the same public page independently.

**Current state:** all six steps are built end to end for single URLs, Instagram links, and each
individual link a user selects from a bookmark-file import (workflow #3 below) — a bookmark-derived
`import_jobs` row is otherwise indistinguishable from a single-URL one once created. The worker
checks `robots.txt` (`urllib.robotparser`, via `httpx`) for
non-Instagram sources, applies a per-domain rate limit (the domain's own `Crawl-delay` if present,
otherwise `DEFAULT_RATE_LIMIT_REQUESTS_PER_MINUTE`), fetches the page, and sends the content to
Claude in one `tool_choice`-forced call that returns structured `{category, images, translations:
[{language, title, description, ingredients, steps, tips}, ...]}` — one translation entry per
`SUPPORTED_LANGUAGES` code, plus the single best-matching category name. Each extracted image URL is downloaded, downscaled to
`IMAGE_MAX_DIMENSION`, re-encoded as JPEG under `IMAGE_MAX_SIZE_KB` (quality stepped down until it
fits or hits a floor), and saved to the shared `images_data` volume under a random filename, served
back at `/images/<file>` by the API; a single broken image URL is skipped, not fatal to the job. On
success the worker inserts one `Recipe` plus one `RecipeTranslation` per language from Claude's
response — visible to its owner immediately, no further action needed; on any failure (`robots.txt`
disallow, fetch error, malformed Claude response, missing/invalid `ANTHROPIC_API_KEY`) it sets
`import_jobs.status=failed` with a specific `error` message and inserts nothing, leaving the request
visible to retry or delete.
Still missing: bulk URL lists (paste several URLs at once) in the single-URL form itself, and the
`settings` table (rate limit/image size/user-agent/etc. are `.env` vars for now, see
[Design Decisions](#design-decisions)).

### 3. Bookmark-file import
1. From the Account page's "Import from bookmarks" panel (a separate section, below the
   single-URL form), the user clicks **Load bookmark file** and picks a browser-exported bookmarks
   HTML file. Nothing is sent anywhere client-side beyond the file itself.
2. `POST /imports/bookmark/parse` reads the file and extracts every `http(s)` link
   (`api/app/bookmark_parser.py`, plain BeautifulSoup `find_all("a", href=True)` — no AI call at
   this step) — deduplicated by URL, `place:`/`javascript:`/other non-http(s) entries dropped.
   Nothing is written to the database yet. The response also flags which of those links are
   `already_imported` (already a `Recipe` or `import_jobs` row for this user) and reports the
   caller's `remaining_quota` — `null` for an admin (unexempt), otherwise
   `max_imports_per_user - imported_recipes_count`.
3. The frontend renders every link as a checkbox — an already-imported one is shown disabled with
   a badge instead of being selectable — and caps how many a non-admin can check at once to
   `remaining_quota`, showing a running "`selected` / `limit` selected" count once they're at the
   cap.
4. Clicking **Import selected** sends the checked URLs to `POST /imports/bookmark`. The endpoint
   re-checks for duplicates server-side (skipped, not an error — reported back as
   `skipped_duplicate`, and **not** counted against the quota, since a duplicate never becomes a
   new import) and re-enforces the remaining-quota limit itself (400 if the caller somehow submits
   more than that many *new* URLs) rather than trusting the frontend's own cap. Each surviving URL
   becomes its own ordinary `import_jobs` row (`type=bookmark`) and goes through the exact same
   fetch → Claude(or DeepSeek)/clean/translate → download-images pipeline as a single-URL import,
   with the same admin-vs-non-admin behavior: a non-admin's jobs queue and publish immediately, an
   admin's own still land `pending` for their usual approval click. A short result message reports
   how many imports started and how many were skipped as duplicates.
5. From there it's indistinguishable from a single-URL import: it shows up in the same "in
   progress" list (`ImportManager`, which now also reloads on an externally-created batch — see
   [Design Decisions](#design-decisions), "Bookmark import"), and on success lands in the same
   "Recently imported" review panel as workflow #2's step 7.

A **How do I export my bookmarks?** link next to the panel opens a scrollable overlay with
step-by-step instructions for Chrome, Firefox, Safari, and Internet Explorer, closed by a single
OK button.

### 4. Moderation
1. An **admin's own** import still goes through an approval gate before it's ever fetched — see
   step 2 of workflow #2 above — and a successful import then publishes immediately; there's no
   second, after-the-fact review of Claude's output for that path.
2. A **non-admin's** content only ever needs review at the moment it could become visible to
   someone other than its owner — i.e. when they explicitly share a manually-added recipe
   (`PATCH /recipes/{id}/share`, workflow #1) or create one already checked "share." That request
   sets `status=unapproved`; it stays invisible to everyone but the owner and admins until an
   admin approves it. Their private recipes and their imports never touch this gate at all, since
   nobody else will ever see them.
3. `RecipeManager` has a **Preview** toggle (image, description, ingredients, steps, tips — pulled
   from `GET /recipes/{id}`, which shows full detail to an admin regardless of status) and an
   **Approve** button (`POST /recipes/{id}/approve`, sets `status=approved` and `approved_at`)
   shown for any recipe currently `unapproved` — this is the same control whether that recipe got
   there via an admin's own import-approval workflow, a non-admin's share request, or a manual
   revert via `PUT /recipes/{id}`.

**Design note:** the [original spec](#original-spec) assumed every import lands `unapproved` and
gets a second human review of Claude's cleaned-up output before publishing. That's been
superseded — see [Design Decisions](#design-decisions) for why the review moved earlier, to
approving the import *request* (for an admin) or the *share request* (for everyone else), instead.
Still no reject action, but `/backoffice` and every mutating API route are now gated behind
per-user JWT auth — see [Design Decisions](#design-decisions).

### 5. Editing a recipe
1. An admin edits any recipe's title/description/ingredients/steps/tips/images from the back
   office (`RecipeManager`'s inline form); a recipe's own owner edits it from their account page
   (`RecipeEditPage`, `/recipes/{id}/edit` — linked from a "My recipes" card's **Edit**, or from
   the post-import review panel for a just-finished import). Both paths call the same
   `PUT /recipes/{id}`, open to the owner or an admin (a non-admin submitting a `status` change
   through it is rejected with `400` — status changes stay admin-only, since they gate public
   visibility) — see [Design Decisions](#design-decisions), "Post-import review panel", for why
   this was opened up now rather than earlier. It applies the change to whichever language was
   being edited.
2. If any translation field changed, the API enqueues a `translation_sync_jobs` row for that
   recipe, sourced from the language just edited. The recipe's `processing_status` immediately
   reports `translating`.
3. The worker asks Claude (a third tool-use call, alongside extraction and ingredient parsing) to
   translate the edited content into every other `SUPPORTED_LANGUAGES` entry — creating a missing
   language's translation row if the recipe didn't have one yet, same as a fresh import would.
4. Once every language is back in sync, the worker re-enqueues nutrition enrichment for the recipe
   (reusing the same job type from workflow #6) — an ingredient-line edit needs its numbers
   recalculated, and this runs unconditionally rather than trying to detect which edits actually
   touched ingredients. `processing_status` reports `recalculating_nutrition` during this phase,
   then clears. The back office recipe list polls while either phase is active, so a saved edit's
   background follow-up work is visible instead of silently stale.

### 6. Ingredient nutrition
1. Set a CalorieNinjas API key in Backoffice → Settings first (free signup:
   [calorieninjas.com/api](https://calorieninjas.com/api)) — without one, enrichment still runs and
   produces gram estimates, but every nutrient figure comes back 0.
2. No button to click: the moment a URL import finishes successfully (workflow #2, step 6), the
   worker automatically queues a nutrition job for the new recipe (own `nutrition_jobs` queue, same
   worker container, right after the import job that created the recipe) — see
   [Design Decisions](#design-decisions) for why this replaced the original per-recipe
   **"Enrich nutrition"** button. Editing a recipe's translation (workflow #5) re-triggers the same
   job once the translation sync finishes, so a corrected ingredient line's numbers stay current too.
3. The worker asks Claude to parse each ingredient line into a canonical food name/quantity/unit,
   resolves each against the CalorieNinjas API (reusing a cached `Ingredient` row if that food's
   already been resolved for another recipe), and writes one `recipe_ingredient_links` row per
   ingredient. Once every line is resolved, `estimated_servings` is computed — not guessed — as
   the total resolved grams divided by a fixed reference portion weight (see
   [Design Decisions](#design-decisions), "Estimated servings: computed from total weight").
4. `GET /recipes/{id}/nutrition` (public, used by the front office) computes calories/protein/
   carbs/sugars/fat live from those rows on every request — nothing is precomputed or cached, so
   correcting an `Ingredient` row later instantly fixes every recipe that uses it. The recipe page
   shows a nutrition panel (per serving) and an estimated gram weight next to each ingredient line.
   It also reports the status of the recipe's latest nutrition job (`not_enriched`/`queued`/
   `processing`/`done`/`failed`), so a manually-authored recipe (workflow #1, which has no import
   job to trigger off of) simply shows `not_enriched` rather than an error.
5. Added a CalorieNinjas key *after* some ingredients were already resolved without one (so they're
   stuck at zeroed placeholder values)? Click **Reparsează toate ingredientele** ("Reparse all
   ingredients") on the Settings page — it re-fetches CalorieNinjas data for every `Ingredient` row
   in one global job (own `ingredient_refresh_jobs` queue), matched by its normalized name. It
   doesn't call Claude and doesn't touch any recipe's ingredient list — see
   [Design Decisions](#design-decisions).

### 7. Reparse a recipe (re-scrape + re-extract in place)

Distinct from workflow #6's "Reparse all ingredients": that one re-fetches only shared nutrition
*reference* data (never touches Claude or a recipe's text); this one re-runs the *whole* extraction
pipeline for one already-imported recipe against its original source page.

1. An admin clicks **Reparse** on an imported recipe in `RecipeManager` to queue a re-extraction for
   just that one recipe. `POST /recipes/{id}/reparse` 400s if the recipe has no `source_url` —
   there's nothing to re-scrape for a hand-authored recipe — and creates one `recipe_reparse_jobs`
   row, published to its own queue immediately (no pending/approve gate — the admin already imported
   this exact recipe once). There's also a bulk `POST /recipes/reparse-all-imported` (queues every
   recipe with a `source_url` at once, e.g. after a prompt/extraction-quality fix like the sub-group
   convention below) — its **Reparse all imported recipes** button is currently hidden in
   `RecipeManager` (not removed: handler, endpoint, and translations are all still there, just not
   rendered) because queuing every imported recipe at once re-runs Claude extraction for all of them
   in one go, and an accidental click is real money. Re-enable it deliberately, not by habit.
2. The worker re-fetches `recipe.source_url` the same way as a fresh import (HTML path: robots.txt
   + rate limit + boilerplate-stripping; Instagram path: Playwright), and re-runs the same Claude
   extraction call (Haiku, same as workflow #2).
3. On success, the worker **updates the recipe's existing `recipe_translations` rows in place** —
   title/description/ingredients/steps/tips per language — rather than inserting a new `Recipe`.
   The recipe's id, slug, images, owner, sharing status, and favorites are all left untouched, so a
   reparse can't break a link someone already bookmarked or shared. It then re-enqueues nutrition
   enrichment (same as a fresh import), since a re-extraction can change the ingredient list.
4. A recipe's `processing_status` reports `reparsing` while a job is in flight (alongside the
   existing `translating`/`recalculating_nutrition` values), so the back office list can show and
   poll it the same way it already does for the other background phases.

**Also fixed here:** every prompt that produces or preserves ingredients/steps (extraction,
translation, reparse) now knows the `"### "` sub-group convention (workflow #2, step 4) — a recipe
imported before that convention existed can pick it up via a reparse without losing its id or
being re-imported as a duplicate.

### 8. Superadmin user management
1. A super admin opens `/backoffice/users` (new **Users** tab, alongside Recipes/Settings) to see
   every account in one table: email, confirmed/unconfirmed, joined date, last login,
   and lifetime imported / currently-owned / currently-shared recipe counts, from a single `GET
   /users` call.
2. Clicking **Show recipes** on a row expands a read-only, 10-per-page list of that user's recipes
   (title, status, shared/imported badges) inline, without navigating away — its own independent
   pagination state per row, reusing the same `Pagination` component `RecipeManager` already had.
3. That list is powered by the existing `GET /recipes` endpoint's `owner` filter, extended to
   accept an explicit user id (previously only the literal `"me"`) for an admin caller — 403s a
   non-admin, 404s an unknown id — rather than adding a second, parallel listing endpoint.
   This is deliberately **read-only**: approving/deleting/sharing a recipe still only happens
   through `RecipeManager`, so there's exactly one place that can mutate recipe state, not two.

### 9. Contact page
1. Any visitor opens `/contact` — reachable whether signed in or not, and always in the header nav
   regardless of auth state. Fields: name (required), email and phone (each optional
   individually, but at least one of the two is required — enforced by a Pydantic
   `model_validator` on `ContactMessageCreate`, not just client-side), and message (required,
   minimum 50 characters).
2. If the visitor isn't signed in, they must also solve a Turnstile CAPTCHA (same widget/flow as
   signup) — `POST /contact` verifies it server-side via `get_optional_current_user` +
   `verify_turnstile` and 400s without a valid one. A signed-in visitor skips this entirely; the
   form doesn't even fetch the Turnstile site key in that case.
3. On success, the API inserts a `contact_messages` row (`status=queued`, `submitted_by_user_id`
   set only when the submitter was logged in) and publishes a `contact_message_jobs` message —
   same fire-and-forget-but-durable pattern as every other job type: a broken queue publish is
   recorded on the row (`status=failed`) but doesn't turn the already-successful submission into a
   user-facing error.
4. The worker (`contact_handlers.py`) sends the submission to
   `app_settings.contact_recipient_email` (a plain, admin-configurable Settings field — not
   secret, but not exposed via `GET /settings/public` either) over the same SMTP config used for
   verification emails. A blank `contact_recipient_email` fails the job cleanly with an actionable
   error rather than crashing. The visitor's own email/phone are in the message body, not a
   `Reply-To` header — see [Design Decisions](#design-decisions), "Contact page", for why.

## Data Model (sketch)

- **users** — id, email (unique, `NOT NULL` — the account's only identifier now; see
  [Design Decisions](#design-decisions), "Removing usernames". Migration `0033` dropped the old
  `username` column and backfilled the one pre-existing account that lacked an email, the
  migration-seeded original admin, by hand before deploying),
  password_hash (bcrypt), is_admin, is_super_admin (independent flags, not a role enum — see
  [Design Decisions](#design-decisions)), is_verified, language (default `"ro"` — snapshotted from
  the signup form at signup time, used only to pick which language the verification/password-reset
  email is sent in; not kept in sync with the user's browsing language afterward, since there's
  currently no other account email that would need it), imported_recipes_count (lifetime count of
  *successful* imports, default 0, incremented once by the worker per import and never
  decremented — deleting the resulting recipe or its `import_jobs` row never frees up quota; see
  [Design Decisions](#design-decisions), "Lifetime import limit"), created_at, last_login_at
  (nullable — stamped by `POST /auth/login` on every successful login, null for an account that's
  never logged in since this column existed; powers the superadmin Users page's "last login"
  column, see [Design Decisions](#design-decisions)), google_sub (nullable, unique — Google's
  stable per-account subject id, set once this account signs in via Google; Postgres allows
  unlimited `NULL`s in a unique index, so this needs no special handling for the majority of
  accounts that never set it. Added by migration `0034`, see
  [Design Decisions](#design-decisions), "Sign in with Google"), token_valid_after (nullable —
  a JWT whose `iat` predates this is rejected even if unexpired; bumped on a self-service password
  change or a forgot-password reset, null otherwise. Added by migration `0039`, see
  [Design Decisions](#design-decisions), "5-day login sessions")
- **email_verification_tokens** — id, user_id (FK → users.id), token (unique, random), expires_at,
  used_at (nullable), created_at. A fresh row per signup/resend; old ones are simply left to expire
  rather than explicitly invalidated
- **password_reset_tokens** — id, user_id (FK → users.id, `ON DELETE CASCADE`), token (unique,
  random), expires_at (1 hour from creation — shorter than a verification token's 24h, since a
  reset link directly grants account access), used_at (nullable), created_at. Structurally
  identical to `email_verification_tokens`, kept as a separate table rather than a shared one so
  the two token kinds can't be confused/reused across flows. Added by migration `0033`
- **email_jobs** — id, user_id (FK → users.id), kind (`"verification"` or `"password_reset"`),
  status (`queued` \| `processing` \| `done` \| `failed`), error, created_at. Queued by
  `POST /auth/signup` / `/resend-verification` / `/forgot-password`, sent by the worker over the
  admin-configured SMTP settings
- **recipe_favorites** — id, user_id (FK → users.id), recipe_id (FK → recipes.id), created_at;
  unique on (user_id, recipe_id). Read two ways: `GET /users/me/favorites` (unpaginated, used
  nowhere in the frontend any more) and `GET /recipes?favorites_only=true` (paginated, combinable
  with `category_id`, powers the recipes page's Favorites filter — see
  [Design Decisions](#design-decisions), "Splitting Import out of the account page"), both
  excluding a favorite whose recipe has since lost visibility to the caller (same
  `_visibility_clause` as everywhere else)
- **recipe_shares** — id, recipe_id (FK → recipes.id, `ON DELETE CASCADE`), token (unique, random,
  `secrets.token_urlsafe(24)`), created_by_user_id (FK → users.id), created_at, expires_at (24h
  from creation), revoked_at (nullable — set by the owner canceling an outstanding link early; a
  soft delete, not a row delete, so `GET /recipes/{id}/shares` can still show it as revoked rather
  than it just disappearing). Added by migration `0037`. Status (`active`/`expired`/`revoked`) is
  computed from these two timestamps at request time, never stored. Deliberately multi-use, not
  single-claim: any number of people who have the token can each independently view or copy — see
  [Design Decisions](#design-decisions), "Recipe sharing". The token itself is the sole
  authorization to see this specific recipe regardless of its normal visibility (private, or
  shared-but-pending-approval) — `GET /recipe-shares/{token}` and its `/copy` sibling bypass
  `_visibility_clause` entirely, by design
- **categories** — id, name, slug (a single name shown regardless of site language — not translated
  yet, see [Design Decisions](#design-decisions))
- **recipes** — id, category_id (owner-or-admin editable via `PATCH /recipes/{id}/category` — see
  [Design Decisions](#design-decisions), "Owner-editable category"), images, source_url (nullable,
  set when imported), owner_user_id (FK → users.id, not nullable — every recipe belongs to exactly
  one user), is_shared (bool, default false — only ever meaningful when source_url is null; imports
  never set it), status (`unapproved` \| `approved`), added_at, approved_at, estimated_servings
  (nullable — set by the nutrition-enrichment job, not the original import), import_reviewed_at
  (nullable — null means the owner hasn't acknowledged this import yet on their Account page; only
  ever set for an import, source_url not null; see [Design Decisions](#design-decisions),
  "Post-import review panel"), shared_from_recipe_id (nullable FK → recipes.id, `ON DELETE SET
  NULL` — provenance only, set once at creation when this recipe was produced by copying a
  `recipe_shares` link; see below) — language-independent fields only; text content lives in
  **recipe_translations**. Visibility (see [Design Decisions](#design-decisions)): an admin sees
  everything; the owner always sees their own (any status); anyone else sees it only if
  `status=approved AND is_shared=true`. `PUT /recipes/{id}` (full edit) is owner-or-admin; a
  non-admin changing `status` through it is rejected
- **recipe_translations** — id, recipe_id (FK → recipes.id), language (e.g. `ro`, `en` — a plain
  string validated against `SUPPORTED_LANGUAGES`, not a DB enum, so a new language never needs a
  migration), title, description, ingredients, steps, tips; unique on (recipe_id, language). A
  recipe can have anywhere from one translation (e.g. hand-authored, or Claude failed on one
  language) up to `len(SUPPORTED_LANGUAGES)`. An `ingredients`/`steps` line prefixed `"### "`
  (`SECTION_HEADER_PREFIX`) is a sub-group label (e.g. "For the frosting:"), not a real
  ingredient/step — no separate column for this, since the flat-array `ingredient_index` linking
  to `recipe_ingredient_links` still works as long as the nutrition parser skips those lines too;
  see [Design Decisions](#design-decisions), "Ingredient/step sub-groups". `title` also carries a
  trigram GIN index (`ix_recipe_translations_title_trgm`, on `lower(f_unaccent(title))`, via the
  `pg_trgm` and `unaccent` extensions — migration `0036`) powering `GET /recipes?search=...`'s
  diacritic-insensitive substring title filter; `f_unaccent` is a small `IMMUTABLE` SQL wrapper the
  same migration creates around `unaccent()` (which is only `STABLE` on its own, so can't be used
  in an index expression directly) — see [Design Decisions](#design-decisions), "Recipe search"
- **import_jobs** — id, category_id (nullable — null until the worker resolves it from Claude's
  own suggestion once extraction succeeds; the requester no longer picks one up front, see
  [Design Decisions](#design-decisions), "AI-suggested import category"; the recipe it produces on
  success inherits the resolved value), created_by_user_id (FK →
  users.id — who created the request; the recipe it produces inherits this as `owner_user_id`),
  type (`single` \| `instagram` \| `bulk` \| `bookmark` — `bookmark` is set by
  `POST /imports/bookmark` for each link selected from a bookmark-file import, see [Core
  Workflows](#core-workflows) #3; `bulk` remains unreachable, no pasted-URL-list form exists yet),
  source, status
  (`pending` \| `queued` \| `fetching` \| `processing` \| `done` \| `failed`), error, error_kind
  (nullable — `disallowed` \| `not_a_recipe` \| `technical`, set alongside `error` on failure; a
  non-admin caller only ever receives this categorized kind, never the raw `error` text.
  `not_a_recipe` means extraction technically succeeded but came back entirely blank — see [Design
  Decisions](#design-decisions), "Blank recipes from a dead source URL"), created_at,
  dismissed_at (nullable — set by `POST /imports/{id}/dismiss`, owner-or-admin, when the owner
  clears a failed job from their Account page; ignored entirely by the admin failed-imports page,
  so an owner's dismissal never erases the record — see [Design Decisions](#design-decisions),
  "Post-import review panel"), admin_reviewed_at (nullable — set by `POST
  /imports/{id}/mark-reviewed`, admin-only, when an admin marks a failure as handled on the Failed
  Imports page; entirely independent of dismissed_at above — neither actor's action touches the
  other's column). For an admin, `pending` means created but not yet approved/published to
  RabbitMQ; for everyone else it's queued immediately (see [Core Workflows](#core-workflows),
  workflow #2)
- **translation_sync_jobs** — id, recipe_id (FK → recipes.id), source_language (which language was
  hand-edited — translated *from* this into every other supported language), status
  (`queued` \| `processing` \| `done` \| `failed`), error, created_at. Created by `PUT
  /recipes/{id}` whenever a translation field changes; on completion the worker re-enqueues a
  `nutrition_jobs` row for the same recipe
- **recipe_reparse_jobs** — id, recipe_id (FK → recipes.id, `ON DELETE CASCADE`), status
  (`queued` \| `processing` \| `done` \| `failed`), error, created_at. Created by
  `POST /recipes/{id}/reparse` (or the bulk `/reparse-all-imported` variant), both admin-only; the
  worker re-fetches `recipe.source_url`, re-runs extraction, and updates the existing
  `recipe_translations` rows in place (slug and `recipe.images` untouched) rather than inserting a
  new `Recipe` — see [Design Decisions](#design-decisions), "Reparse"
- **app_settings** — a single row (id=1), not a real multi-row table: supported_languages,
  default_language, anthropic_api_key, calorie_ninjas_api_key,
  default_rate_limit_requests_per_minute, scrape_timeout_seconds, max_html_chars,
  image_max_dimension, image_max_size_kb, smtp_host, smtp_port, smtp_username, smtp_password,
  smtp_from_address, smtp_use_tls, turnstile_site_key, turnstile_secret_key, public_site_url,
  backoffice_recipes_page_size, max_imports_per_user (default 30 — the lifetime import cap; not
  secret, so it's readable via `GET /settings/public` alongside `backoffice_recipes_page_size`),
  contact_recipient_email (default `""` — where a `/contact` submission is emailed; not secret,
  but also not exposed via `GET /settings/public`, since nothing on the pre-login side needs it),
  preferred_ai_provider (default `"claude"`, the other valid value is `"deepseek"` — which provider
  `worker/app/claude_client.py` calls for extraction/parsing/translation), deepseek_api_key
  (default `""` — secret, follows the same masked/blank-means-unchanged convention as
  anthropic_api_key; see [Design Decisions](#design-decisions), "DeepSeek as an alternate AI
  provider"), google_client_id (default `""` — a Google Cloud OAuth Web Client ID, gating "Sign in
  with Google"; not secret, same reasoning as turnstile_site_key, so it's readable via
  `GET /settings/public`. Added by migration `0034`). Seeded once from `.env` by migration `0006`/`0007`/`0017`; editable live from the back office
  Settings page (super-admin only) from then on — see [Design Decisions](#design-decisions). Secrets
  are stored in plaintext, matching this project's single-operator security posture — per-user
  login credentials live in `users.password_hash` (hashed) instead
- **contact_messages** — id, name, email (nullable), phone (nullable — at least one of email/phone
  is required, enforced by `ContactMessageCreate`'s `model_validator`, not a DB constraint),
  message, submitted_by_user_id (FK → users.id, `ON DELETE SET NULL`, nullable — set only when the
  submitter was logged in, purely informational), status (`queued` \| `processing` \| `done` \|
  `failed`), error, created_at. Queued by `POST /contact`, emailed by the worker to
  `app_settings.contact_recipient_email`. No admin viewer page for these — the notification email
  itself is the record; `psql` is the only way to look one up after the fact
- **ingredients** — id, name (Claude's canonical English food name, e.g. "onion") — the only key
  used to match/reuse a row, since CalorieNinjas has no stable per-food id — and
  calories/protein/carbs/sugars/fat_per_100g (zeroed placeholders when nothing matched, rather than
  a skipped row). Resolved once and reused across every recipe that contains the same ingredient
- **recipe_ingredient_links** — id, recipe_id (FK → recipes.id), ingredient_index (position in
  recipe_translations.ingredients), ingredient_id (FK → ingredients.id), raw_text,
  estimated_grams, grams_source (`api_lookup` \| `claude_estimate`); indexed but **not** unique on
  (recipe_id, ingredient_index) — a single source line can legitimately name more than one food
  (e.g. "salt, black pepper"), so two rows sharing an index is real data, not a duplicate. The only
  nutrition data actually stored — see [Design Decisions](#design-decisions), "Ingredient
  nutrition"
- **nutrition_jobs** — id, recipe_id (FK → recipes.id), status
  (`queued` \| `processing` \| `done` \| `failed`), error, created_at. Created and queued by the
  worker itself, automatically, right after a successful import or a completed translation sync —
  not by an API route; mirrors `import_jobs`' shape but simpler (no `pending` gate — it's queued
  immediately)
- **ingredient_refresh_jobs** — id, status (`queued` \| `processing` \| `done` \| `failed`), error,
  ingredients_updated (nullable — how many `ingredients` rows the job actually changed), created_at.
  Global, not per-recipe — created by `POST /ingredients/refresh`; `GET /ingredients/refresh`
  returns the latest one (or `{"status": "never_run"}` if none exists yet)

## Deployment

- Core services (db, rabbitmq, api, worker, frontend) are defined in `docker-compose.yml`. Two
  overlays layer on top of it depending on environment — never both at once:
  - **Local dev:** `docker-compose.override.yml` is loaded automatically by plain `docker compose
    up` — hot reload (frontend on Vite, API on `uvicorn --reload`) and host ports exposed directly
    for debugging (`5173`, `8000`, `5432`, `5672`, `15672`).
  - **Production:** `docker-compose.prod.yml`, loaded explicitly via
    `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build` (explicit `-f`
    flags stop Compose from also auto-loading `docker-compose.override.yml`). Adds a `caddy`
    service that terminates TLS (automatic Let's Encrypt via the `DOMAIN` env var, see
    `Caddyfile`) and reverse-proxies `/api/*` to the `api` container and everything else to
    `frontend` — it's the only service publishing ports (80/443) to the host; none of db,
    rabbitmq, api, worker, or frontend publish anything directly in production, so there's nothing
    for a firewall misconfiguration (or Docker's well-known habit of bypassing `ufw` for published
    ports) to accidentally expose.
- Infra-level secrets (DB credentials, RabbitMQ credentials, JWT signing secret, the domain Caddy
  requests a cert for) are supplied via `.env`, never committed. Everything else editable at
  runtime (Anthropic/CalorieNinjas API keys, SMTP credentials, Turnstile keys) lives in the
  admin-editable `app_settings` table instead — see [Data Model](#data-model-sketch) and
  [Design Decisions](#design-decisions).
- The production `frontend` image's `nginx.conf` includes an SPA fallback
  (`try_files $uri $uri/ /index.html;`) — required for React Router's client-side routes
  (`/account`, `/backoffice`, `/en/recipes/26-...`, ...) to survive a direct navigation or a
  browser refresh in production; see [Design Decisions](#design-decisions), "SPA fallback for
  direct navigation/refresh in production".

### Backups

`scripts/backup.sh` backs up the two things that actually hold durable state — Postgres (all
structured data) and the `images_data` volume (recipe photos) — into dated, compressed files
under `./backups/db/` and `./backups/images/` in the deployed repo checkout.
`rabbitmq_data` is deliberately not backed up: it only ever holds transient in-flight job state,
nothing that isn't already reconstructible.

Set it up on the VPS with a daily cron entry (pick whichever hour; low-traffic is safest):

```cron
0 3 * * * /path/to/cookbook/scripts/backup.sh >> /var/log/cookbook-backup.log 2>&1
```

The script reads `POSTGRES_USER`/`POSTGRES_DB` from the already-running `db` container's own
environment rather than parsing `.env` itself on the host — `.env` has unquoted values containing
spaces/parens (`SCRAPE_USER_AGENT`) that aren't valid to `source` as a shell script. It streams
`pg_dump` and a `tar` of `/data/images` straight out of the already-running `db`/`api` containers
(`docker compose exec`), so no extra containers or knowledge of the volume's actual Docker-assigned
name is needed.

**Retention**: today's and yesterday's backups are always kept; on top of that, the single oldest
survivor aged 2–5 days represents the "~4 days ago" slot and the single oldest survivor aged 6–9
days represents the "~8 days ago" slot — so at most 4 backups of each kind exist at any time. Each
older slot's occupant keeps winning against younger challengers (it stays the "oldest in range")
until it ages out of its range, at which point the slot goes briefly empty and gets re-seeded by
whatever next reaches that age — see [Design Decisions](#design-decisions), "Local backup
strategy", for why this has to work by picking the oldest survivor in a range rather than matching
an exact age. This is a local-only, on-VPS backup; it does not protect against losing the VPS
itself. `maintenance/pull-cookbook-backups.sh` pulls a copy off the server over SSH/rsync onto a
separate machine the operator controls, on its own schedule and its own local retention — see
`maintenance/README.md` for setup. No specific offsite destination/credential is baked into this
repo, deliberately — that script's VPS host/user/path are all set via environment variables/script
config, not hardcoded here.

**Restore**:

```bash
# Database — replaces everything currently in the DB, so stop api/worker first if restoring
# into a live stack, not just a fresh one.
gunzip -c backups/db/cookbook-db-YYYYMMDD.sql.gz \
  | docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T db \
      sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"'

# Images — extracts on top of whatever's already in the volume; wipe /data/images first for a
# clean restore instead of a merge.
gunzip -c backups/images/cookbook-images-YYYYMMDD.tar.gz \
  | docker compose -f docker-compose.yml -f docker-compose.prod.yml exec -T api \
      tar xzf - -C /data/images
```

## Debug

Operational/troubleshooting procedures for a running deployment — the "how", as opposed to
[Design Decisions](#design-decisions), which is the "why".

- **Watching logs.** Same `docker compose` command as everywhere else, just with both prod `-f`
  flags (see [Deployment](#deployment)) run from the project directory on the VPS. No log
  rotation/size limit is configured anywhere (`docker-compose.yml` uses Docker's default
  `json-file` driver, unbounded) — logs grow on disk indefinitely, worth revisiting if that ever
  becomes a problem.
  ```bash
  # tail everything, live
  docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f

  # just one or two services (most often api + worker, since that's where imports/jobs run)
  docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f api worker

  # last N lines instead of following
  docker compose -f docker-compose.yml -f docker-compose.prod.yml logs --tail=200 api
  ```
- **Securely accessing the prod database from a local GUI client.** In dev, `db` already publishes
  `5432` straight to the host (`docker-compose.override.yml`), so any local Postgres client
  (DBeaver, TablePlus, Beekeeper Studio, ...) can just connect to `localhost:5432`. Prod
  deliberately does the opposite: `docker-compose.prod.yml` binds `db`'s port to
  `127.0.0.1:5432:5432` — loopback only, so it's never reachable from outside the VPS no matter
  what the firewall allows. The only way in is an SSH tunnel, riding on the SSH key access that's
  already trusted for the VPS instead of adding any new credential or open port:
  ```bash
  ssh -L 5433:127.0.0.1:5432 <ssh-user>@<vps-host> -N
  ```
  Then point a GUI client at `localhost:5433` with the prod `POSTGRES_USER`/`POSTGRES_PASSWORD`/
  `POSTGRES_DB` from the VPS's `.env`. The two sides of `-L` are independent —
  `-L <local-port>:127.0.0.1:<remote-port>` — so `5433` here is just a local choice to avoid
  clashing with a dev stack's own `5432` running at the same time; the remote side must stay
  `5432` (that's the actual port Postgres binds to on the VPS). Leave the `ssh` command running
  (or add `-f` to background it) for as long as the GUI client needs the connection open.
- **Manual hack: promoting an imported recipe to public.** There is deliberately no UI or API path
  for this (imports can never be shared, permanently, by design — see
  [Design Decisions](#design-decisions), "Recipe privacy, with opt-in community sharing"), but the
  need still comes up in practice — e.g. wanting one specific imported recipe to be publicly
  visible. The only way is to reclassify it as if it had been manually added, by clearing
  `source_url` (the column the app actually uses to decide "is this an import") and setting the
  sharing/approval flags directly:
  ```bash
  docker compose exec -T db psql -U cookbook -d cookbook -c "SELECT id, source_url, status, is_shared FROM recipes WHERE id = <ID>; UPDATE recipes SET source_url = NULL, is_shared = true, status = 'APPROVED' WHERE id = <ID>; SELECT id, source_url, status, is_shared FROM recipes WHERE id = <ID>;"
  ```
  Two permanent side effects, since this changes how the app classifies the recipe, not just a
  flag: it can no longer be re-scraped via **Reparse** (`POST /recipes/{id}/reparse` requires
  `source_url`, 400s without one), and re-importing the same URL later for the same owner is no
  longer blocked as a duplicate (that check is keyed on `Recipe.source_url`). `status` must be set
  to the exact uppercase enum value (`'APPROVED'`) — a hand-typed lowercase `'approved'` is a real
  incident this documents: an ad hoc `UPDATE` once left a recipe with `is_shared=true` and a
  lowercase `status` neither the API nor the ORM would ever produce, which is exactly the
  fingerprint to grep for if a recipe's flags ever look right in the DB but behave wrong in the
  app — `SELECT id FROM recipes WHERE status != upper(status);` finds any row like that.
- **A prod signup confirmation email linked to `localhost`.** The verification link
  (`worker/app/email_handlers.py`) is built from `app_settings.public_site_url` — an
  admin-editable setting (Backoffice → Settings → "Public site URL"), not anything hardcoded or
  read from `.env`. If it was ever set to a local dev value (or never set at all) and that carried
  into prod, every verification/reset email built afterward embeds that same wrong URL. Fix is
  purely operational: log in as a super-admin and set it to the real prod domain
  (`https://easy2cook.app`) via Settings — no restart needed, `settings_service.get_settings`
  reads the current row on every call. The same setting also feeds the sitemap
  (`api/app/routers/sitemap.py`), so a wrong value silently breaks that too.
- **Manual hack: deleting a user and everything they own.** There is deliberately no UI for this
  either (self-service account deletion doesn't exist yet). A plain `DELETE FROM users` fails
  rather than corrupts anything — but not the way the foreign keys suggest it should. Checked the
  live schema directly (`information_schema`) instead of assuming: `recipes.owner_user_id` is
  `NOT NULL` but its FK is `ON DELETE SET NULL` — a real inconsistency — so deleting a user who
  owns any recipe hits a not-null-constraint error, not a clean cascade. `import_jobs.created_by_
  user_id` is nullable but `ON DELETE NO ACTION`, so it blocks a delete too unless cleared first.
  Everything else referencing `users.id` (`email_jobs`, `email_verification_tokens`,
  `password_reset_tokens`, `recipe_favorites`) already cascades on its own. The order that actually
  works:
  ```bash
  docker compose exec -T db psql -U cookbook -d cookbook -c "SELECT id, email, (SELECT count(*) FROM recipes WHERE owner_user_id = users.id) AS owned_recipes, (SELECT count(*) FROM import_jobs WHERE created_by_user_id = users.id) AS created_imports FROM users WHERE id = <ID>; DELETE FROM recipes WHERE owner_user_id = <ID>; UPDATE import_jobs SET created_by_user_id = NULL WHERE created_by_user_id = <ID>; DELETE FROM users WHERE id = <ID>; SELECT id FROM users WHERE id = <ID>;"
  ```
  The first `SELECT` shows what's about to be affected; `DELETE FROM recipes` removes the user's
  own recipes first (cascades cleanly to `recipe_translations`, `recipe_ingredient_links`,
  `nutrition_jobs`, `recipe_reparse_jobs`, `translation_sync_jobs`, and favorites of those
  recipes — verified via the same `information_schema` query against `recipes.id`, all `CASCADE`);
  the `UPDATE` anonymizes rather than deletes their import job history, since losing that felt like
  more collateral damage than necessary; the final `DELETE`/`SELECT` remove the account and confirm
  it's gone. **This is genuinely irreversible** — it deletes the user's recipes too, including
  anything they'd shared with the community, not just their account — back up first
  (`pg_dump`) if this is prod. Reassigning `owner_user_id` to another user instead of deleting
  their recipes is the alternative, for when the goal is removing an account without losing its
  content.

## Testing

| Layer            | Framework                          | Status | Focus |
|-------------------|-------------------------------------|--------|-------|
| API backend        | `pytest` + FastAPI `TestClient`    | 335 tests, passing | Categories/recipes CRUD, validation (unknown category, duplicate slug), status transitions, `GET /languages`, translation language resolution/fallback, recipe approve (sets `approved_at`, 404), rejects a whole-field URL in title/description/ingredients/steps/tips (400) while allowing normal text that merely contains "http". `test_recipe_visibility.py`: an anonymous/other user only sees a recipe if `approved` + `is_shared`, the owner always sees their own regardless of status, an admin sees everything, `GET /recipes/{id}` 404s (not 403s) on an invisible recipe, `PATCH /recipes/{id}/share` succeeds for the owner or an admin, 403s for anyone else, 400s on an imported recipe, and re-sets `status=unapproved` when a non-admin turns sharing on. Import jobs (`test_imports.py`): create stays `pending` for an admin and doesn't publish, queues and publishes immediately for a non-admin, approve publishes and moves to `queued`, approve retries a `failed` job, approve rejects an already-`queued` job (400), duplicate-URL rejection is scoped per creator (409, two different users can import the same URL independently), a non-admin only sees/modifies their own jobs while an admin sees everyone's, `created_by_user_id` is always populated and `created_by_email` only for an admin caller, `category_id` starts `null` on creation (no longer part of `ImportJobCreate` — an extra `category_id` in the POST body, still accepted by some other clients, is just ignored). `test_auth.py`/`test_users.py`: signup requires a valid Turnstile token, rejects a verified duplicate email, resends instead of erroring on a duplicate unverified email, records the submitted `language` on the new user and falls back to `default_language` when it's missing or not in `supported_languages`, login (by email, no username) rejects an unverified account with a specific message, `/verify-email` accepts a valid token once and rejects an expired/reused/unknown one, `/resend-verification` re-sends and is itself CAPTCHA-gated, `GET /users/me` and `PATCH /users/me/password` require a valid current password. Password recovery (`test_auth.py`): `/forgot-password` requires a valid Turnstile token and returns the exact same generic response for a registered vs. unregistered email while only creating a `password_reset_tokens` row for the real one, `/reset-password` succeeds and immediately invalidates the old password (confirmed via a follow-up login with both), rejects an invalid/reused/expired token (400 each), and invalidates a JWT issued before the reset (`token_valid_after`) even though that token isn't itself expired yet. Token staleness (`test_auth.py`): a token for a since-deleted user is rejected, a token issued before an admin was demoted stops granting admin access on the very next request without needing a new login, a token issued before a `token_valid_after` cutoff is rejected while one minted after it is accepted, and a pre-upgrade token with no `iat` claim at all is still caught by a subsequent password change (`PATCH /users/me/password` carries the same invalidate-on-change behavior as reset-password, confirmed via the token used to make the change itself getting rejected afterward). Google sign-in (`test_auth.py`, `verify_oauth2_token` mocked): a new account requires `terms_accepted` first (400, nothing created) then succeeds on retry; a second call with the same `google_sub` logs straight in even if Google's own email changed; auto-links a verified existing account by email; claims an unverified one (verifies it, links it, and invalidates its old password, confirmed via a follow-up `POST /auth/login`); rejects an invalid token, an unverified Google email, and an unconfigured `google_client_id` (blank); stamps `last_login_at`. `google_client_id` round-trips through `PATCH`/`GET /settings` and is exposed via `GET /settings/public` alongside the Turnstile site key. Settings: `GET`/`PATCH /settings` require **super**-admin (a plain admin is rejected), secrets (including `calorie_ninjas_api_key`, `smtp_password`, `turnstile_secret_key`) never appear in the response body, numeric fields reject non-positive values (422), invalid/empty language codes and a `default_language` outside `supported_languages` are rejected (400), an omitted/blank secret leaves the current value untouched, partial updates don't clobber other fields; `GET /settings/public` returns only the Turnstile site key, unauthenticated. Nutrition: `GET /recipes/{id}/nutrition` is public (no `POST` here — enrichment is triggered by the worker, not the API) and reports `not_enriched` for a fresh recipe, 404 for an unknown one, computes totals/per-serving/per-ingredient-grams/`total_grams` correctly from `recipe_ingredient_links` × `ingredients`, and keeps showing previously-good totals even while a re-enrichment is queued/processing or after it fails. Recipe editing: `PUT /recipes/{id}` enqueues a `translation_sync_jobs` row only when a translation field actually changed, `processing_status` reflects whichever of nutrition/translation-sync is currently active for a recipe. Ingredient refresh: `GET`/`POST /ingredients/refresh` both require admin, `GET` reports `never_run` before any job exists and otherwise the latest job (tie-broken by id, not just timestamp), `POST` queues and publishes. Import limit (`test_imports.py`): `POST /imports` 403s a non-admin at/over `max_imports_per_user` with the current/limit counts in the message, allows the request one under the limit, exempts admins even far over it, and the counter is untouched by an admin deleting the resulting recipe; `GET /users/me` exposes `imported_recipes_count`. Recipe search (`test_recipes.py`): `GET /recipes?search=...` matches a title substring case-insensitively, requires every word in a multi-word query (any order, so "chicken soup" also matches "Soup with Chicken"), scopes matching to the requested/default `language` (a match in the other language's translation doesn't leak through), rejects a query under 3 characters (422), composes with `category_id` (AND, not OR), treats a literal `%`/`_` in the query as plain characters rather than SQL wildcards, and ignores diacritics in both directions ("briose" matches "Brioșe cu dovleac...", and "tocăniță" matches a plain-ASCII "Tocanita simpla de vinete"). Reparse (`test_recipes.py`): `POST /recipes/{id}/reparse` and `/reparse-all-imported` both require admin and 400 on a recipe with no `source_url`. Users page (`test_users.py`): `GET /users` requires super-admin (401 unauthenticated, 403 a plain admin), reports correct owned/shared/imported counts including a user with zero recipes, `POST /auth/login` stamps `last_login_at`. `GET /recipes`'s admin-only `owner` lookup (`test_recipe_visibility.py`): returns the target user's recipes in any status, 403s a non-admin or anonymous caller, 404s an unknown id, 400s a non-numeric value. Owner-editable category (`test_recipe_visibility.py`): `PATCH /recipes/{id}/category` succeeds for the owner (manually-added or imported recipe alike) or an admin, 403s a non-owner non-admin, 401s an anonymous caller, 400s an unknown category id. Owner-editable delete (`test_recipes.py`): `DELETE /recipes/{id}` succeeds for the owner or an admin, 403s a non-owner non-admin (the recipe still exists afterward), 401s an anonymous caller. Deleting an imported recipe also frees up its source URL for re-import (`test_imports.py`): `POST /imports` for a URL that was already imported and then deleted succeeds (201) instead of permanently 409ing, confirmed to actually fail without the cleanup by reverting the fix and re-running the test. Favorites filter (`test_recipe_visibility.py`): `GET /recipes?favorites_only=true` returns only the caller's favorited recipes, combines with `category_id` to narrow further, excludes a favorite whose recipe has since lost visibility (e.g. un-shared after favoriting), and 401s an anonymous caller. Post-import review panel (`test_recipe_visibility.py`'s `TestUpdateEndpoint`/`TestAcknowledgeImportEndpoint`, `test_imports.py`): `PUT /recipes/{id}` now succeeds for the owner, 403s a non-owner non-admin, 400s a non-admin's `status` change, still 401s unauthenticated; `POST /recipes/{id}/acknowledge-import` succeeds for the owner or an admin, 403s a non-owner non-admin, 400s a non-imported recipe; `POST /imports/{id}/dismiss` succeeds for the owner or an admin and sets `dismissed_at`, 400s a non-`failed` job, 404s a non-owner non-admin; `GET /imports` with `limit`/`offset` paginates and sets `X-Total-Count`, filters by `status`, and omitting `limit` keeps returning the full unheadered list; a non-admin caller never receives the raw `error` text (only `error_kind`) even for their own job, while an admin sees both. Admin review tracking (`test_imports.py`): `POST /imports/{id}/mark-reviewed` requires admin (403 otherwise), sets `admin_reviewed_at` without touching `dismissed_at`, 400s a job that hasn't failed; the owner's own `/dismiss` afterward leaves `admin_reviewed_at` untouched (and vice versa); `GET /imports`'s `admin_reviewed` filter excludes/includes reviewed jobs correctly. Contact form (`test_contact.py`): anonymous submission 400s without a `turnstile_token` and 400s an invalid one, succeeds with a valid one; a logged-in submitter skips the CAPTCHA check entirely and gets `submitted_by_user_id` set; rejects a payload with neither email nor phone (422) while accepting either alone; rejects a message under 50 characters and a blank name (422); a broken queue publish still returns 201 but leaves the row `status=failed` with the publish error recorded. Settings (`test_settings.py`): `contact_recipient_email` defaults to `""`, round-trips through `PATCH`/`GET`; `preferred_ai_provider` defaults to `"claude"` and `deepseek_api_key_is_set` to `false`, updating both round-trips through `PATCH`/`GET` with the raw key masked, an unrecognized provider value is rejected (422), and a blank `deepseek_api_key` leaves the current value untouched. `test_bookmark_parser.py`: extracts only `http(s)` links (drops `javascript:`/`place:`/other browser-internal entries), dedupes by URL keeping the first title seen, falls back to the URL itself when link text is blank, preserves file order, empty for a linkless file, caps at 1000 links. Bookmark import (`test_imports.py`): `POST /imports/bookmark/parse` returns the candidate links (filtered the same way), reports `remaining_quota: null` for an admin and the correct remaining count for a non-admin, flags a link as `already_imported` whether it matches an existing `Recipe.source_url` or an `ImportJob.source` for that caller, 401s unauthenticated; `POST /imports/bookmark` creates one job per selected URL (type `bookmark`), admin jobs stay `pending` while a non-admin's queue and publish immediately (same split as a single-URL import), rejects a selection whose *new* URLs alone exceed the caller's remaining quota (400) while allowing exactly the remaining amount, exempts admins from that check entirely, skips a URL that's already a recipe/queued job instead of erroring — reported back in `skipped_duplicate` and not counted against the quota check — dedupes a URL repeated within the same request, 401s unauthenticated. `test_url_normalize.py`: strips a `?igsi=...` tracking param and adds a missing trailing slash for `instagram.com`/`www.instagram.com`/`instagr.am` hosts, leaves the query string and any other host untouched, trims whitespace regardless of host. Instagram URL normalization (`test_imports.py`): a re-shared link (a different `igsi` token, same reel) to an already-imported/queued reel is rejected as a duplicate (single-URL and bookmark-parse `already_imported`), two share-link variants of the same reel selected in one bookmark batch collapse to a single created job with the rest reported in `skipped_duplicate`, and the stored `source` is the normalized (query-stripped) form regardless of what was submitted. Recipe sharing
(`test_recipe_shares.py`): `POST /recipes/{id}/shares` requires owner-or-admin and returns a token
expiring ~24h out; `GET /recipe-shares/{token}` reports `active`/`expired`/`revoked` correctly
(expiry/revocation backdated directly in the DB), an unauthenticated caller gets the teaser
(title/image/160-char-truncated description) but not the full recipe or sender email, an
authenticated one gets both; `POST /recipe-shares/{token}/copy` requires auth, 410s an
expired/revoked link, and produces a fully independent `Recipe` (new id, new slug,
`shared_from_recipe_id` set, its own physically-duplicated image files on disk — confirmed via
`tmp_path` that the *original's* photo survives deleting the original recipe afterward — its own
`RecipeIngredientLink` rows so nutrition is available immediately, no re-enrichment wait); the same
link copied by two different users succeeds independently for each (multi-use, not single-claim);
revoke is owner-or-admin only and idempotent |
| Worker              | `pytest`                           | 175 tests, passing | `scraping.fetch_page` (robots.txt allow/disallow/missing/unreachable, truncation *after* HTML cleaning not before, strips script/style/nav/footer/header/aside/form/iframe/svg/comments and noisy attributes while preserving `<img src>` and real content, promotes `data-src`/`data-lazy-src`/`data-original`/`data-srcset` into a real `src` for lazy-loaded images without clobbering an already-real one, keeps a `<noscript>` image fallback intact, recovers a JSON-LD `Article`/`BlogPosting`/`NewsArticle` block's `articleBody` for a page whose real content isn't reachable in the parsed HTML at all, preferring the longest one when a page embeds more than one near-duplicate block and ignoring a non-Article type or malformed JSON entirely, widens a templated lazy-load `data-src` (a `width=` query param pointing at a placeholder size, e.g. `width=1`) to the largest value in a sibling `data-widths` list rather than promoting the tiny placeholder as-is, leaves a normal (non-templated) lazy `src` alone, resolves a Google AMP-viewer or `google.<tld>/url?q=` redirect-notice link to its real destination (returned as the new `final_url`) with a fresh robots.txt + rate-limit check against *that* domain rather than google.com's own (which it deliberately skips — see `_is_google_redirect_url`), a page that merely lives at a path called `/url` on a non-Google host is left alone, HTTP errors, current DB-backed rate limit reaches the rate limiter on every call), `rate_limiter.DomainRateLimiter` (per-domain interval, crawl-delay override, a per-call rate override taking precedence over the constructor default, deterministic via injected clock), `claude_client.extract_recipe` (multi-language tool-use response parsing, the given API key reaches the Anthropic client, runs on `EXTRACTION_MODEL`/Haiku, requests a high enough `max_tokens` for a long recipe in multiple languages, includes the given category list verbatim in the prompt so Claude can pick one — same for `parse_recipe_from_text`), `claude_client.parse_ingredients_for_nutrition` (structured food/quantity/unit/grams parsing, also Haiku), `claude_client.parse_recipe_from_text` (Haiku, same `max_tokens` floor), and `claude_client.translate_recipe` (re-translates edited content into every other configured language, creating a missing language's translation the same way a fresh import would, stays on `MODEL`/Sonnet, same `max_tokens` floor); every one of those four functions also verified for its `provider` argument — omitted, it still resolves to Claude's own models; `provider="deepseek"` selects `DEEPSEEK_EXTRACTION_MODEL`/`DEEPSEEK_MODEL` and reaches `_client`, which points `anthropic.Anthropic` at DeepSeek's own Anthropic-compatible `base_url` instead of the default (not just the model name — a regression test locks in that the provider argument actually reaches client construction, not only model selection), and passes `thinking={"type": "disabled"}` for DeepSeek only, never for Claude, and its shared prompt text explicitly forbids turning a page's own whole-list heading into a sub-group marker and forbids carrying over the source's own step numbers (see Design Decisions, "DeepSeek as an alternate AI provider"), `images.process_images` (resize to max dimension, quality-reduction loop respects/floors on max size, skips failed downloads/non-image content without failing the batch), `test_instagram_client.py` (Playwright drives a headless page load and extracts caption/comments/preview image; a failed/blocked load is handled without crashing the job), `handlers.handle_import_job` (success inserts an already-`approved` recipe owned by the import job's creator with `approved_at` set and one translation row per language, stores `fetch_page`'s resolved URL as `source_url` — not necessarily `job.source` itself, e.g. after a Google redirect-notice link resolves to the real article — and joins a relative image URL against that same resolved page rather than the originally-submitted link, *and* auto-enqueues + publishes a `NutritionJob` for it, *and* increments the owner's `imported_recipes_count` by exactly one; a broken queue publish for that follow-up job marks the `NutritionJob` failed without touching the already-successful import job; each import failure mode, including an empty `translations` list, maps to a distinct `job.error` *and* the correct `error_kind` (`disallowed` only for a `robots.txt` block, `not_a_recipe` when every returned translation is blank — e.g. a dead source URL that now redirects somewhere unrelated, see [Design Decisions](#design-decisions), "Blank recipes from a dead source URL" — `technical` for everything else, Instagram included) without leaving a half-inserted recipe, and does *not* increment the count; succeeds normally when only *some* fields on a translation are blank, since that's a legitimately thin recipe rather than a dead page; also resolves Claude's suggested category name to a real `category_id` by case-insensitive exact match, falls back to the first category by id when the suggestion matches nothing, and fails cleanly with an actionable message when no category exists at all), `reparse_handlers.handle_reparse_job` (updates existing `recipe_translations` rows in place rather than inserting a new `Recipe`, leaves slug/images/owner untouched, re-enqueues nutrition on success, fails cleanly on a scrape/extraction error, and fails with `NotARecipeError` without touching the existing recipe at all when the re-extraction comes back entirely blank — same guard and same reasoning as the import path), `translation_sync_handlers.handle_translation_sync_job` (translates the edited language into every other one, re-enqueues a `NutritionJob` on success, fails cleanly on an unknown recipe/job or an unexpected exception, still succeeds even if the nutrition re-enqueue itself raises), `email_handlers.handle_email_job` (sends a real SMTP message using the admin-configured host/port/credentials/TLS setting, dispatches on `job.kind` — builds the verification link or the password-reset link from `public_site_url` accordingly, looking up the newest unused token of the matching kind — sends the user's own `language` copy for either kind and falls back to English for an unrecognized language, fails cleanly on an unknown `kind` or no matching unused token), `consumer._on_message` (delegates and acks; marks a job `failed` with the exception message if a handler raises *anything* unexpected, even with an unparseable body), `settings_service.get_settings` (falls back to defaults when the row is missing, reads the current row, reflects an update on the very next call — no cache) — including `SettingsSnapshot.ai_api_key`, which resolves to `anthropic_api_key` by default and to `deepseek_api_key` once `preferred_ai_provider` is `"deepseek"`. `nutrition_api_client.lookup_nutrition`/`extract_nutrients_per_100g` (returns the first matching item, sends the `X-Api-Key` header, returns `None` for an empty result, normalizes nutrients to a per-100g basis from whatever `serving_size_g` came back, defaults to zero when the serving size is missing/zero). `nutrition_handlers.handle_nutrition_job` (creates a new `Ingredient` + `RecipeIngredientLink` on success, computes `estimated_servings` from total resolved grams ÷ a reference portion weight floored at 1 (not a separate Claude guess) — `STANDARD_PORTION_GRAMS` by default, or a smaller category-specific weight from `_PORTION_GRAMS_BY_CATEGORY` (e.g. Desserts) when the recipe's category has one, see [Design Decisions](#design-decisions), "Estimated servings" — prefers a CalorieNinjas gram figure over Claude's own estimate when one matches *and* the unit isn't a confirmed-unreliable one, skips the CalorieNinjas refinement call entirely for `ml`/`gr`/`l`/`liter(s)`/`litre(s)` and trusts Claude's estimate directly, reuses an existing `Ingredient` by name without a redundant lookup, rounds a decimal quantity like `5.5` to `6` before querying to work around a CalorieNinjas parser bug that mangles decimals, a malformed ingredient item is skipped without failing the rest, fails cleanly with no ingredients / no parsed items / an unknown recipe / an unexpected exception, replaces (not accumulates) links from a previous run, and allows two returned items to share the same `line_index` — e.g. "salt, black pepper" parsed as two foods on one source line — now that `recipe_ingredient_links` no longer enforces uniqueness on it). `ingredient_refresh_handlers.handle_ingredient_refresh_job` (refreshes an ingredient via a `"100g <name>"` lookup, leaves an ingredient untouched when nothing matches, one ingredient's CalorieNinjas failure doesn't sink the others, fails cleanly with a clear message when no CalorieNinjas key is configured, ignores an unknown job id). `contact_handlers.handle_contact_message_job` (sends a real SMTP message to `contact_recipient_email` with the visitor's name/email/phone/message in the body, confirms no `Reply-To` header is ever set — see Design Decisions, "Contact page" — fails cleanly with an actionable error when `contact_recipient_email` is blank, fails cleanly on a real SMTP error, ignores an unknown job id) |
| Frontend            | Vitest + React Testing Library     | 251 tests, passing | `useRecipeSearch` (fake timers): stays `undefined` until 1.5s after typing stops, never activates under 3 characters even once the debounce settles, and resets the debounce timer on every keystroke. `matchesSearchWords` (`searchMatch.test.ts`): case-insensitive substring match, requires every word in any order, and matches regardless of which side (title or query) has diacritics. `scaleIngredientQuantity` (`ingredientScaling.test.ts`): a no-op at ratio 1 (reformats nothing), scales a plain integer/decimal, a bare or mixed unicode/ascii fraction, and both ends of a range, rounds to a single decimal place, and leaves a line with no recognizable leading quantity — including one with a number only later in the sentence — exactly as written. `QrCode`: renders an accessible SVG (`role="img"`, `aria-label` set to the encoded value) with at least one dark module, and produces a different module pattern for a different value. Recipe search boxes: `RecipeBrowser` and `RecipeManager` send the debounced `search` value to `listRecipesPage` 1.5s after typing 3+ characters and show the new no-results text in place of the grid/list on an empty response (`RecipeManager` also resets to page 1); `ImportPage`'s search filters the already-loaded submissions list client-side with the same debounce/3-character rule (including diacritic-folding), leaving `submissions` itself untouched and showing the no-results text only when the filter (not the underlying list) is empty. `CategoryManager`/`RecipeManager`: list/create/delete, error handling, approve button, preview toggle, full per-language edit form incl. image upload. `ImportManager`: submits just a URL (no category picker any more — the AI suggests one after extraction, see workflow #2), approve button gated to `pending`/`failed` jobs only, delete, shows a job's error, shows who created a job (`imported by {email}`, admin-only — a non-admin's own job shows just the id-based ownership check with no email in the response), explains that imports are private to the importer, polls every 3s while any job is `queued`/`fetching`/`processing` and stops once settled, calls `onJobCreated` after a successful create and after a successful approve; auto-approves a freshly created job that lands `pending` so it starts fetching right away with no extra click (an admin's, per workflow #2), and does not call approve for one that's already `queued` (a non-admin's); lifetime import limit: an admin never fetches or shows usage, a non-admin sees "`used` / `limit` imports used", the Add button is blurred+disabled once the limit is reached (and `handleSubmit` itself also guards on it, not just the `disabled` attribute, verified via a direct form-submit event); reloads the job list when an external `reloadTrigger` prop changes, so a job created elsewhere (bulk bookmark import) shows up without a manual action here. `BookmarkImportPanel`: shows the parsed links as checkboxes after loading a file, renders an already-imported link disabled with a badge and excludes it from selection, caps selection at a non-admin's remaining quota (disabling further boxes and showing a running count) while showing no cap at all for an admin, imports the selected links and reports a created/skipped summary while notifying the parent via `onJobCreated`, surfaces a parse error and lets the admin retry, resets back to the load-file state via "Choose another file", opens and closes the how-to-import dialog. `HowToImportBookmarksDialog`: shows export steps for Chrome/Firefox/Safari/Internet Explorer, closes via the OK button or Escape. `RecipeBrowser`: cards link to `/recipes/:id`, category filter triggers a re-fetch, splits into "My recipes"/"From the community" sections when logged in vs. one public feed when logged out (never double-counting the viewer's own shared recipe in the community section), loads more on scroll via the sentinel, shows/hides the favorite toggle based on auth state and saves it via the API. Favorites filter: hidden while logged out, shows the "Add or import recipes" button (linking to `/import`) only while logged in, toggling the Favorites pill replaces the mine/community split with one flat list (heading changes to "Your favorites", showing an empty state when there are none, no "From the community" section) and combines with a selected category in the same request, toggling it back off restores the normal split. `RecipeDetail`: renders full content once loaded, blocks unapproved recipes with a message, surfaces fetch errors. The portions stepper (in `RecipeDetailView`): shows the base portion count and per-portion weight plus each ingredient's gram annotation once nutrition is known, clicking the +/- controls rescales both the ingredient's own written quantity (e.g. "400 g flour" → "500 g flour") and its gram annotation by the same ratio, in agreement with each other, plus the nutrition panel's servings/weight badges, and reveals its "Total for N portions" batch-total row while leaving the per-serving tiles untouched; the decrease button disables at 1 portion, and the whole control is hidden when there's no servings estimate to scale from. Printing: clicking "Print recipe" calls `window.print()`; a public recipe shows a QR code and its canonical URL (text content matched directly, since the print-only styling that actually hides the screen chrome on paper is real CSS these component tests don't load — see Design Decisions, "Printable recipe"), a private one shows neither. `PublicRecipeDetail`'s JSON-LD: includes `recipeYield` and a `NutritionInformation` block (calories/protein/carbs/sugar/fat, all per serving) once nutrition enrichment is `done`, omits both while it isn't; also confirms the portions stepper, and the print button plus QR code/URL, (both shared with the authenticated `RecipeDetail` page via `RecipeDetailView`) render and work for a logged-out visitor exactly the same way. `LanguageProvider`: defaults to Romanian, reads/persists a stored language, switching updates translations live. `AuthProvider`: starts unauthenticated, reads a stored token (and role flags) on mount, login success persists the token and flips state, login failure leaves it unauthenticated, logout clears both. `LoginForm`: submits entered email/password, shows the translated error message on failure, including the "not verified yet" case with a resend option, links to `/forgot-password`. `SignupForm`: submits the current UI language alongside the form fields once terms are accepted, shows a "Forgot your password?" link instead of a dead-end error when the server reports the email is already registered. `ForgotPasswordPage`: submits the email once the CAPTCHA is solved and shows the server's generic response, requires the CAPTCHA first, shows the server's error on failure. `ResetPasswordPage`: submits the new password with the token read from the URL, shows an error and disables submit when the link has no token, flags a too-short password or a mismatched confirmation before submitting, shows the server's error on a failed reset (expired/reused/invalid token). `GoogleSignInButton` (stubbing `window.google.accounts.id`): renders nothing with a blank `clientId`, initializes and renders Google's own button once the script is available, calls `loginWithGoogle` with the credential on a successful sign-in, shows the shared `TermsOverlay` and resubmits with `terms_accepted: true` on the terms-required error, hands any other failure to `onError`. `SettingsManager`: loads and displays current settings including SMTP/Turnstile/`max_imports_per_user` fields, secret fields (including the new DeepSeek key) stay blank with a placeholder hinting whether one is set, Apply omits a secret from the request when left blank but includes it when typed, saves a changed `max_imports_per_user`, defaults the AI provider select to the current setting and saves a changed one, shows a success message on save and the server error on failure. `NutritionPanel`: renders per-serving values + the servings badge when both are known, shows the total weight badge in grams under 1kg and kilograms above it, hides that badge when `total_grams` is unknown, falls back to whole-recipe totals when there's no servings estimate, renders nothing when nutrition isn't enriched yet or a job is still in flight. Given a `portions` prop different from `estimated_servings`: scales the servings badge and the total weight badge by the resulting ratio and shows an additional row of batch-total tiles labeled "Total for N portions", while the per-serving tiles above are unaffected. `IngredientRefreshPanel`: shows "never run" on first load, creates a job and shows its status on click, polls while active and shows the updated count once done (and stops polling once settled), shows the job's error message on failure, disables the button while a refresh is active. `UsersManager`: lists every user with their stats, shows an error when the list fails to load, expands/collapses a user's recipe list on toggle, paginates it 10-per-page independently per row, shows a message for a user with no recipes. `AccountPage`: shows the logged-in user's email once loaded, shows an error if the profile fails to load, submits a password change and shows the success/error message. `ImportPage`: shows a category selector on an owned recipe preselected to its current category, changing it calls the API and updates the selection, shows an error on failure, links an owned recipe to its edit page, asks for confirmation (the same shared `ConfirmDialog` the backoffice delete uses) before deleting an owned recipe and removes it from the list once confirmed, does nothing if the confirmation is dismissed, shows an error if the delete call fails, submitting a fresh import via the embedded `ImportManager` form makes the resulting recipe appear once created, with no navigation/reload (the full `ImportManager` → `ImportPage` → `PendingImportsPanel` hand-off, not a single component in isolation). `PendingImportsPanel`: renders nothing with nothing pending, shows a just-finished import's card with a working Edit link, shows the AI-selected category name resolved from the recipe's `category_id`, shows the Instagram play-button warning only for an Instagram `source_url`, acknowledging calls the API and removes the card via the parent callback, shows the right canned message per `error_kind` (including the dedicated `not_a_recipe` message and the `technical`/unset fallback), dismissing a failed job calls the API and removes its card, ignores an already-dismissed job, calls the parent's `onImportsPolled` on every poll tick while a job is still active so a just-finished import's recipe shows up without a page reload, reloads immediately (jobs *and* submissions) when an external `reloadTrigger` bump signals a job was just created or approved elsewhere on the page, and never shows another user's failed job even when the viewer is an admin. `RecipeEditPage`: preloads a recipe's current fields, denies access to a non-owner non-admin, allows an admin editing someone else's recipe, saves and navigates back to the import page, shows an error on a failed save. `FailedImportsManager`: lists a failed job with its full raw error and `error_kind` badge, shows the "Not a recipe" badge for that error kind, omits the category badge entirely for the common case of a job that never reached category resolution (`category_id` null), shows an empty state, Retry/Delete both call the right endpoint (Delete behind the shared confirm dialog), marking as reviewed calls the API and reloads, paginates via the shared `Pagination` component. `ContactPage`: requires the CAPTCHA to be solved when logged out and submits successfully once it is, skips the CAPTCHA entirely when logged in (and never even fetches the Turnstile site key in that case), requires at least an email or a phone number, accepts a phone number alone, rejects a message under 50 characters, shows the server's error message on a failed submission. `SharePage`: shows the teaser (no recipe content) and stashes the pending-share token while logged out, shows the full recipe plus a working "Copy to my recipes" button once authenticated (and navigates to the new recipe's edit page on success), hides that button and shows "This is your own recipe." instead when the authenticated viewer is the recipe's own owner, shows a single message for an expired or revoked link. `ShareRecipeDialog`: generates a link and adds it to the list, copies the link to the clipboard with a "Copied!" confirmation, revokes a link (replacing its actions with a revoked message), closes on Escape. `pendingShare`: plain localStorage round-trip (set/get/clear, a later set overwrites an earlier one). `App.test.tsx` (rendered under `<StrictMode>` specifically — see below): landing on `/login` already authenticated redirects to the pending share page, not home; with no pending share, redirects home as before. The send-icon entry points (`RecipeBrowser`, `RecipeDetail`, `PublicRecipeDetail`): clicking it opens `ShareRecipeDialog` scoped to the clicked recipe, showing the generate/list flow for a private one and the permanent public link (with `listRecipeShares` never called) for a public one. `ShareRecipeDialog`'s own public/private branch: a public recipe shows the permanent `/{lang}/recipes/{id}-{slug}` URL and copy button with no generate button and no share list, a private one gets the original generate/list/revoke flow |
| Cross-service       | Integration tests                  | Not scaffolded yet | Full import flow (job published → worker consumes → recipe lands `unapproved` in DB) against the Docker Compose stack — manually verified several times (see below), not automated |

Notes on the current setup:
- Recipe sharing was verified live end to end against the dev stack after applying migration
  `0037`: as one account, generated a share link for a recipe via `ShareRecipeDialog` and confirmed
  its `expires_at` in the dialog matched the DB row exactly. In a logged-out session, opened the
  link and confirmed the teaser (thumbnail/title/description) showed without the sender's email.
  Signed up manually with a fresh account, verified the real email-verification token (fetched from
  `email_verification_tokens` via `psql`, standing in for clicking the emailed link), and logged in
  — confirmed landing back on the share page, not the home page, completing the localStorage-based
  `cookbook-pending-share` hand-off through the full 3-page signup→verify→login chain. This live
  run is what caught a real bug, since it exercises React's actual `<StrictMode>` double-effect
  behavior (dev-only, mount→cleanup→mount) that a plain unit render doesn't by default: the
  redirect's first version cleared the pending token and navigated inside an `App()`-level
  `useEffect`, racing the `/login` route's own `<Navigate to="/">` — and losing that race on
  StrictMode's second effect invocation, which re-read the token *after* the first invocation had
  already cleared it, saw nothing, and silently redirected home instead. Fixed by moving the
  decision into the route itself (`PostAuthRedirect`, replacing the plain `<Navigate>`) and reading
  the pending token exactly once via a lazy `useState` initializer rather than inside the effect —
  see [Design Decisions](#design-decisions), "Recipe sharing", and the regression test in
  `App.test.tsx` that renders under `<StrictMode>` specifically to keep catching this class of bug.
  Clicking "Copy to my recipes" then landed on `/recipes/{id}/edit` with every field, all 22
  images, and category populated; confirmed in Postgres that the copy was an independent row
  (`shared_from_recipe_id` set, distinct `owner_user_id`) and that deleting the *original* recipe
  afterward left the copy's (physically-duplicated) image files intact.
- Recipe search was verified live against the dev stack after applying migration `0036`
  (confirmed `pg_trgm`, `unaccent`, the `f_unaccent` function, and
  `ix_recipe_translations_title_trgm` via `\dx`/`\df f_unaccent`/`\d recipe_translations`):
  on the front-office recipes page, typing a partial title narrowed the grid ~1.5s after typing
  stopped; on the backoffice Recipes page, a two-word query typed in reverse order ("vinete
  tocanita") still matched "Tocanita simpla de vinete...", confirming the any-order AND matching
  against the real Postgres index, and typing "briose" (no diacritics) matched "Brioșe cu
  dovleac..." against the real `f_unaccent`-backed index; on the Import page, a search narrowed
  the already-loaded "My recipes" list client-side with no network request. A non-matching query
  showed the new "no results" text in place of the grid/list on all three pages.
- API and worker tests both run against an in-memory **SQLite** database built from the same
  SQLAlchemy models/metadata used against Postgres in production — schema drift is still caught,
  but Postgres-specific SQL wouldn't be. Swap this for a real disposable Postgres (e.g.
  `testcontainers`) once import-job handling grows Postgres-specific behavior worth catching.
- API tests mock `app.routers.imports.publish_import_job` (via `monkeypatch`), so they don't need a
  running RabbitMQ. Worker tests mock `httpx.get` and the Claude client, so they don't need a
  running RabbitMQ, network access, or an `ANTHROPIC_API_KEY` either.
- Frontend tests mock the `api/client.ts` module with `vi.mock`, so no network/backend is needed.
- `scraping.fetch_page` was also smoke-tested against two real servers outside the automated suite:
  allowed and fetched `example.com` (no `robots.txt`), correctly raised `ScrapeDisallowedError` for
  `google.com/search` (disallowed in Google's real `robots.txt`).
- `alembic upgrade head` (including migration `0003`'s `batch_alter_table`, needed since SQLite can't
  `ALTER` a constrained column without it), `uvicorn app.main:app`, and the full `docker compose up`
  stack (db, rabbitmq, api, worker) have been run and manually verified end-to-end three times: once
  for the RabbitMQ plumbing, once for the fetch → Claude → insert pipeline (reached the Claude call
  and failed cleanly with an auth error, since this environment has no `ANTHROPIC_API_KEY`
  configured), and once for the image path specifically — wrote a JPEG from inside the `worker`
  container to the shared `images_data` volume and fetched that exact file back over HTTP from the
  `api` container's `/images/<file>` mount, confirming the volume and static route both work —
  confirmed via `rabbitmqctl list_queues` showing 0 backlog each time.
- The full pipeline has since been exercised for real, with a real `ANTHROPIC_API_KEY`, against two
  live third-party sites (`sanovita.ro`, `gatesc.ro`): both were fetched, translated
  Romanian→English, and correctly extracted (ingredients/steps/tips, cross-domain CDN images
  downloaded and compressed), landed as `unapproved`, and were approved via the new
  `RecipeManager` UI, after which they appeared on the front office. A third site
  (`allrecipes.com`) returned `403 Forbidden` — Cloudflare-style bot management, not something
  `robots.txt` compliance affects — which is what prompted switching `SCRAPE_USER_AGENT` to a
  browser-like string and lowering the default rate limit (see Design Decisions).
- Migration `0004` (the `recipes`/`recipe_translations` split) was applied against the real,
  non-empty dev Postgres database (recipes imported in earlier sessions, all pre-dating this
  feature) and correctly copied each one's existing text into a single translation row in its
  original language, verified via `GET /recipes` afterward. A new import against `sanovita.ro`
  was then run post-migration and produced both a `ro` and an `en` `RecipeTranslation` from one
  Claude call; `GET /recipes/{id}?language=ro` and `?language=en` returned distinct, correct
  content for each, and the front office's language switcher (`RO`/`EN` in the header) updated
  both the UI chrome and the displayed recipe content live, with no page reload, when clicked.
- The pending→approve→auto-publish import flow was driven end to end through the actual browser UI
  (not just curl): submitted a URL via `ImportManager`'s form (landed `pending`, not on the queue),
  clicked **Approve** (flipped to `queued` immediately), then — with no manual refresh — watched the
  list's 3s poll pick up `processing` and then `done` on its own. The resulting recipe was confirmed
  `status=approved` with `approved_at` set via the API immediately after, with no separate approval
  step needed.
- Duplicate-URL rejection was also verified live: resubmitting an already-imported URL through the
  `ImportManager` form surfaced "This URL has already been imported." inline, immediately, without
  clearing the input. That prompted a small client-side improvement (`api/client.ts`) applying to
  every form in the app, not just this one: error responses now parse FastAPI's `{"detail": ...}`
  body and show that message directly, instead of the raw `POST /path failed (409): {...}` string
  that every back office form was showing before.
- AI-suggested import categories were verified live end to end: submitted
  `https://savoriurbane.com/clatite-pufoase/` (a real chocolate-pancake recipe) with the category
  picker gone from the "Import from URL" form entirely, approved the resulting `pending` job (this
  account is an admin), and watched it finish `done` with `import_jobs.category_id` resolved to
  the real "Desserts" category — confirmed both via `psql` and in the Account page's "Recently
  imported" card, which showed "Categorie aleasă de AI: Desserts" with no manual page reload.
- The contact page's email delivery was verified live end to end against this deployment's real
  SMTP provider (Yahoo Mail), and that verification is what caught a real bug: the first live
  submission landed in `contact_messages` correctly (`status=queued` → the worker picked it up)
  but the send itself failed with `550, b'Request failed; Mailbox unavailable'`. Isolated the
  cause by hand (`docker compose exec worker python`, building the message directly): a bare
  message with no extra headers sent fine; adding a `Reply-To` — even to another `@yahoo.com`
  address, not just the visitor's own — reproduced the exact same 550 every time. Yahoo's relay
  silently rejects the whole send when `Reply-To` doesn't match the authenticated From/login
  address; this isn't specific to this app in any way, but it meant the "let the owner just hit
  reply" convenience (`worker/app/contact_handlers.py`'s original `_send_contact_email`) was
  actively breaking every single contact-form email in production. Fixed by dropping the
  `Reply-To` header entirely — the visitor's email/phone are already the first lines of the body,
  so replying is still a one-line copy-paste away, and reliable delivery matters far more than
  that one saved click. Re-verified after the fix: the same message resent `DONE` with no error,
  and a second, full round trip through the actual browser UI (`/contact`, phone-only submission,
  logged in — no CAPTCHA needed) landed `contact_messages.status=DONE` end to end via the real
  API → RabbitMQ → worker path, not just a direct handler call.
- The URL-in-manual-form guard was written in direct response to two real recipes it would have
  caught (`#13`, `#14` — both created by pasting a URL into `RecipeManager`'s title/ingredients,
  same failure mode as several times earlier in this project's history). Verified live: pasting
  `https://example.com/some-recipe` as a title in the running `RecipeManager` form now surfaces
  `That looks like a URL — use "Import from URL" instead of adding a recipe manually.` inline and
  blocks submission; both pre-existing junk recipes were then deleted.
- The stuck-job incident (see the Design Decisions bullet) was fixed and confirmed against the real
  job that triggered it, not just unit tests: the worker was restarted with the enum fix and picked
  up jobs cleanly afterward (no more crash), the stuck job was manually flipped to `failed` (the
  only way to make it retriable, since it had no valid transition from `queued` with the message
  already gone from RabbitMQ), and re-approving it through the normal `POST /imports/{id}/approve`
  flow completed successfully end to end — `robots.txt` checked, page fetched, Claude called, image
  downloaded, landed as a real `approved` recipe in both languages.
- Back office auth was verified end to end through the actual browser UI: an unauthenticated visit
  to `/backoffice` shows the login form (not the managers), submitting the wrong password surfaces
  the translated "Invalid username or password" error inline without clearing the username field,
  logging in with the real admin credentials unlocks `CategoryManager`/`ImportManager`/
  `RecipeManager` and swaps the nav's "Back office" link area for a "Log out" button, the token
  survives a full page reload (`localStorage`), and clicking **Log out** immediately re-locks the
  page back to the login form. Confirmed independently via `curl` against the API directly: wrong
  password → `401`, correct password → a real JWT, a mutating route (`POST /categories`) without a
  token → `401`, and `GET /recipes` without a token → `200` (front office must stay unauthenticated).
- The Settings page was verified end to end through the actual browser UI, not just the API tests:
  migration `0006` was applied against the real dev Postgres database and correctly seeded the
  `app_settings` row from the values already in `.env` (confirmed via `GET /settings`, including
  `anthropic_api_key_is_set: true` from the real key already configured there). Changing the import
  rate limit from the Settings form and clicking **Apply** persisted immediately (`GET /settings`
  reflected it right away, and it survived a full page reload) with no container restart of any
  kind — confirming the live-apply requirement this feature was built around.
- Ingredient nutrition was verified end to end against a real, already-imported recipe: clicking
  **Calculează valori nutriționale** ("Enrich nutrition") in the browser showed
  "Valori nutriționale: se calculează…" immediately, and settled to "Valori nutriționale:
  finalizat" a few seconds later via the same 3s poll used elsewhere — confirmed in the worker
  logs that the job was consumed off the new `nutrition_jobs` queue and made a real
  `POST https://api.anthropic.com/v1/messages` call, and in Postgres that it correctly created
  nine `ingredients` rows (one per ingredient line) and nine `recipe_ingredient_links` rows.
  Since this environment has no `USDA_API_KEY` configured, every ingredient correctly fell back to
  the zeroed-placeholder path (`usda_fdc_id IS NULL`, `grams_source='claude_estimate'`) rather
  than failing the job — Claude's own gram estimates (e.g. "1 small onion" → 50g) and servings
  estimate (2) still came through correctly. The front office recipe page then showed a per-
  ingredient gram annotation on every line and the full nutrition panel (icons, per-serving
  macros, "Serves ~2" badge); the backoffice Settings page showed the new "Cheie API USDA
  FoodData Central" field, correctly marked "Nesetat" (not set).
- The backoffice split and the "Reparse all ingredients" button were also verified live: the new
  Recipes/Settings sub-nav renders and switches correctly (`/backoffice` and
  `/backoffice/settings`, both gated behind the same login), and clicking **Reparsează toate
  ingredientele** with no USDA key configured correctly queued a job, was picked up by the worker
  off the third (`ingredient_refresh_jobs`) queue, and settled to "Eșuat." with the exact message
  `handle_ingredient_refresh_job` raises for a missing key — confirmed directly in Postgres
  (`ingredient_refresh_jobs` row: `status=FAILED`, matching `error` text) as well as in the UI.
- The USDA → CalorieNinjas swap was verified live with a real API key against the real
  `api.calorieninjas.com` service, not just mocked unit tests: `PATCH /settings` with a real
  CalorieNinjas key confirmed `calorie_ninjas_api_key_is_set: true`, and enriching a real recipe
  made real `GET api.calorieninjas.com/v1/nutrition` calls (visible in the worker logs, all
  `HTTP 200`). One recipe's totals initially came back all zero — traced to stale, already-zeroed
  `Ingredient` rows left over from earlier testing before the real key existed, reused correctly by
  the by-name caching design rather than a bug — and running **"Reparse all ingredients"** fixed
  them in one global job, confirming that feature does exactly what it was built for. Separately,
  live `curl` testing against CalorieNinjas surfaced the decimal-quantity parser bug described above
  (`"5.5 medium tomato"` → `serving_size_g: 6765`, i.e. `55 × 123g`, not `5.5 × 123g ≈ 676g`,
  reproduced with a second food too); after adding the rounding workaround and restarting the
  worker, re-enriching the same recipe resolved that line to `738g` (`6 × 123g`, matching the
  rounded quantity) instead.
- The HTML-cleaning + Haiku cost optimization was verified against a real recipe, not just unit
  tests: reparsing the same live recipe before and after the change dropped its Claude billing cost
  from ~26¢ to ~3¢ (visible in the Claude console). Extraction quality was then spot-checked across
  5 recipes — the original one plus 4 more spanning 4 different source sites and the Instagram
  text-extraction path — confirming correct ingredient/step counts, EN/RO translations, image
  downloads, and (for a recipe with sub-groups) correct `"### "` markers in both the extracted
  translations and the nutrition parser's skip logic, with no observed quality regression.
- The import limit was verified end to end against the real dev stack: `alembic upgrade head`
  applied migration `0025` cleanly against the real Postgres database (confirmed via `\d
  app_settings`/`\d users` and `SELECT max_imports_per_user FROM app_settings` returning the
  seeded default `30`, with every pre-existing user backfilled to `imported_recipes_count = 0` —
  the counter starts fresh from this feature's release, it doesn't retroactively count imports
  from before it existed), and `curl http://localhost:8000/settings/public` returned
  `max_imports_per_user` alongside the existing fields, unauthenticated, after the `api`/`worker`
  containers were rebuilt and restarted with the new code.
- Migration `0026` (`users.language`) was applied via `alembic upgrade head` against the real dev
  Postgres database and confirmed with `\d users` — `character varying(5) not null default 'ro'`,
  correctly backfilling every pre-existing row rather than leaving it null.
- The superadmin Users page was verified end to end against the real dev stack: migration `0027`
  (`users.last_login_at`) applied cleanly (`\d users` showing the new nullable
  `timestamp with time zone` column), then logging in as the real `danionescu` account through the
  actual browser UI immediately showed today's date in that row's "Last login" column on
  `/backoffice/users` — confirming the login endpoint's stamp reaches the page, not just the unit
  test. The table itself showed the three real accounts in this dev database with correct
  owned/shared/imported counts. Clicking **Show recipes** on the account with 17 owned recipes
  correctly showed pagination controls (`1`, `2`) and 10 recipes with correct status/shared/
  imported-from badges; clicking page 2 fetched and displayed the remaining 7, confirming the
  `owner`-by-username extension to `GET /recipes` and the reused `Pagination` component both work
  against real data, not just mocked ones.
- Owner-editable category was verified against a real recipe in the dev database: logged in as
  `danionescu` in the actual browser, found recipe id 34 ("Pâine cu Banane") on the Account page
  pre-selected to its real category ("Desserts"), changed it to "Peste" via the dropdown, confirmed
  `PATCH /recipes/34/category` returned `200` and Postgres actually showed `category_id = 3`
  afterward (`SELECT category_id FROM recipes WHERE id = 34`), then changed it back to restore the
  original value.
- The post-import review panel was verified end to end against the real dev stack: migration
  `0028` applied cleanly (`\d recipes`/`\d import_jobs` showing the three new nullable columns),
  and its backfill correctly marked all 20 pre-existing imports as already-reviewed
  (`import_reviewed_at = added_at`, confirmed via `SELECT count(*) FILTER (WHERE
  import_reviewed_at IS NOT NULL)`) so the panel didn't flood on first load. Two seed recipes
  (one Instagram-sourced, one not) and two seed failed jobs (one `disallowed`, one `technical`)
  were inserted directly for a real non-admin account, then driven through the actual browser UI:
  the "Recently imported" panel showed both cards, the play-button warning appeared only on the
  Instagram one, **Edit** opened `/recipes/{id}/edit` pre-filled with the recipe's real content and
  a save round-tripped through `PUT /recipes/{id}` and reflected immediately back on the account
  page, **OK, got it** removed a card without a full page refetch, and the "Import problems" cards
  showed the correct canned copy per `error_kind` with **OK** removing just that one. Logging in as
  an admin and opening `/backoffice/failed-imports` then showed **both** failed jobs — including
  the one already dismissed from the non-admin's own account view — with their full raw error text,
  confirming `dismissed_at` is correctly ignored there. (Caught and fixed along the way: raw `psql`
  inserts for `ImportJobType`/`ImportJobStatus`/`ImportErrorKind` need the enum member's *name*,
  e.g. `SINGLE`/`FAILED`/`DISALLOWED`, not its lowercase value — SQLAlchemy's `Enum(..., 
  native_enum=False)` stores by name unless `values_callable` overrides it, a mismatch that first
  surfaced as a `503` with a `LookupError` in the API logs before being traced to the seed data.)
- **Real bug reported live, right after shipping the panel above: a finished import needed a
  manual page refresh to appear.** A real Instagram/URL import
  (`gustoase.net/rulada-de-dovlecei-cu-crema-de-branza`) completed successfully, but its card
  never showed up in "Recently imported" until the page was manually reloaded. Root cause:
  `PendingImportsPanel` derives its "unreviewed import" list entirely from the `submissions` prop
  passed down by `AccountPage`, which only ever fetched `listMySubmissions()` once, on mount — the
  panel's own 3s poll only ever refetched *import jobs*, never recipes, so a job settling from
  `queued`/`processing` to `done` had nothing telling the parent a new recipe now existed. Fixed
  by adding an `onImportsPolled` callback, invoked on every poll tick while a job is still active
  (`frontend/src/account/PendingImportsPanel.tsx`), wired to a `reloadSubmissions` function in
  `AccountPage` — so a finished import now appears within one poll interval (≤3s) instead of
  needing a reload. Covered by a new fake-timer test asserting the callback fires on the tick where
  polling would occur, and confirmed live against the same real recipe (already imported, so no
  second paid import was triggered just to re-verify) — it appeared correctly in "Importate
  recent" in Romanian with its real photo.
- **Same symptom, reported again immediately after the fix above — this time from a genuinely new
  import, exposing a second, deeper gap in the same mechanism.** A real import of
  `gustoase.net/reteta-delicioasa-de-post-pate-de-ciuperci-si-caju` still needed a manual refresh.
  Root cause: the previous fix only ever refreshes submissions *while `PendingImportsPanel`'s own
  poll is already running* — and that poll only starts once its own `jobs` state already contains
  an active job. `PendingImportsPanel` fetches that state completely independently of
  `ImportManager` (the sibling component that actually owns the URL-submission form), so a job
  created *after* the account page had already loaded with nothing in flight left the panel with
  no active job to poll for, and therefore no poll, ever — not even after a delay; the only case
  the previous fix actually covered was an import that was already active by the time the panel
  first mounted. Fixed by adding an `onJobCreated` callback to `ImportManager`, fired right after
  `createImportJob`/`approveImportJob` succeed, and a `reloadTrigger` prop on
  `PendingImportsPanel` that both components are wired through in `AccountPage` — the instant a job
  is created (or an admin's own pending job is approved), the panel now force-refetches its own
  jobs list *and* submissions immediately, rather than waiting to notice on its own. Verified live,
  for real this time: logged in as the actual non-admin owner with a fresh token (the first
  verification attempt was accidentally run against a stale admin-flagged JWT left over from
  testing the failed-imports page, which surfaced its own tell — the job landed `pending` instead
  of auto-queuing, the admin-only behavior — and was itself a useful confirmation that JWT claims,
  not the DB, are what a request is actually authorized against), submitted a real new URL
  (`gustoase.net/chec-pufos-cu-suc-de-portocale`) via the account page's own form, and watched
  its card appear in "Importate recent" entirely on its own within a few seconds, no reload at any
  point. New coverage: `ImportManager.test.tsx` asserts `onJobCreated` fires after a successful
  create and after a successful approve; `AccountPage.test.tsx` drives the actual form submission
  end to end and asserts the new recipe renders, exercising the full `ImportManager` →
  `AccountPage` → `PendingImportsPanel` hand-off rather than any single component in isolation.
- Two follow-up gaps in the review panel above, both reported live by an actual admin using it —
  see the "Post-import review panel, part 2" Design Decisions entry for the full diagnosis: (1)
  the "Import problems" card was mixing every user's failures into whichever admin happened to be
  looking at their own Account page, confirmed by logging in as `danionescu` and seeing
  `testcook`'s failed job appear there — fixed, and reconfirmed live afterward that it no longer
  does; (2) there was no real way for an admin to mark a failure as handled — the only visible
  control (the Account page's "OK" button) actually set the *owner's* `dismissed_at`, which the
  dedicated Failed Imports page deliberately ignores, so it achieved nothing from the admin's own
  point of view. Verified the fix end to end with a real row: inserted a failed job for `testcook`,
  confirmed it showed on `testcook`'s own Account page but not on `danionescu`'s (logged in as
  each in turn), clicked **Marchează ca verificat** on the Failed Imports page and watched it
  disappear from that list's default view, then confirmed directly in Postgres that
  `admin_reviewed_at` was set while `dismissed_at` stayed `NULL` — the two columns really are
  independent, not just in the code.
- The `estimated_servings`/CalorieNinjas-unit fix was diagnosed and verified entirely against real
  data, not mocks: reproduced `extract_recipe` and `parse_ingredients_for_nutrition` directly
  against the real page HTML (`docker compose exec worker python`) to confirm Claude's own water
  estimate was already correct (`2.65 liters` → `2650g`) before touching any code, then reproduced
  `_resolve_grams`'s exact CalorieNinjas call to see the `711g` bug firsthand. After the fix, ran
  the real `handle_nutrition_job` against the real recipe (a fresh `nutrition_jobs` row, not a
  fixture), confirmed via `psql` that the water link now stores `2650g`/`claude_estimate` and
  `estimated_servings` became `8`, and loaded the actual recipe page in the browser to see "~8"
  portions at 128 kcal/serving where it previously read "4" at 256 kcal/serving.
- Username removal and the forgot/reset-password flow were verified end to end against the real
  dev stack, not just unit tests: migration `0033` applied cleanly against the real dev Postgres
  (`\d users` confirmed `username` gone and `email` `NOT NULL`, `\d password_reset_tokens` showed
  the new table), and logging in as the real admin account by email (`POST /auth/login` via
  `curl`, then again through the actual browser UI) succeeded with the real password. In the
  browser: the Account page shows only Email (no Username row); the Users page's table and
  per-user "Show recipes" expansion (now keyed by id, not username) both render against the three
  real accounts in this dev database; the admin Recipes list's "owned by {email}" badge renders
  correctly. Signing up with the already-registered admin email showed the inline "already
  registered" message with a working "Forgot your password?" link; following it to
  `/forgot-password`, solving the real Cloudflare Turnstile widget, and submitting produced the
  generic success response and a real `password_reset_tokens` row plus a `DONE` `email_jobs` row
  (confirmed via `psql`, using this environment's already-configured dev SMTP) — the real admin's
  password was deliberately **not** actually reset through this flow, to avoid changing a live
  credential as a side effect of verification; `/reset-password` with an invalid token was
  confirmed separately to show the correct inline error instead.
- Both the per-category portion weight and the `recipe_ingredient_links` uniqueness fix were
  diagnosed and verified against real recipes, not fixtures. For the servings bug: summed recipe
  61's actual `recipe_ingredient_links.estimated_grams` in Postgres (1170g total) to confirm the
  math behind its wrong "2 servings," then after the fix re-ran `handle_nutrition_job` for real
  (`docker compose exec worker python`) and confirmed both in `psql` (`estimated_servings = 11`)
  and in the browser (recipe page showing "Serves ~11 · ~1.2 kg total" at 154 kcal/serving). Then
  swept every existing Desserts-category recipe through the same re-run as a one-time backfill,
  which is what surfaced the second bug: recipe 21 ("Beetroot Hummus") failed with a real Postgres
  `UniqueViolation` on `(recipe_id, ingredient_index)`, traced to its "sare, piper negru" line
  correctly parsing into two separate nutrition items. Applied migration `0035` against the real
  dev Postgres (confirmed via `\d recipe_ingredient_links` that the unique constraint is gone and
  replaced by a plain index), then re-ran that recipe's nutrition job and confirmed via
  `GET /recipes/21/nutrition` that both `salt` and `black pepper` now appear as separate entries
  sharing `"index": 4`, with the job settling on `status: done` instead of failing.
- The Import/Account split and the Favorites filter were verified live against the real dev stack
  as a logged-in user (a temporary verified account created directly in Postgres, its bcrypt hash
  matching a real `POST /auth/login`, token injected into `localStorage` under the app's own
  `cookbook-auth-token` key — not a mock). Confirmed in the browser: the header nav shows both
  **Import** and **My account**; `/account` renders only the email + change-password section, no
  favorites or recipe list; `/import` renders the "Add or import recipes" heading, "Add a recipe"
  link, URL/bookmark import forms, and "My recipes" list; the recipes page shows an "Add or import
  recipes" button (linking to `/import`) and a rose-colored Favorites pill after the category
  pills, both absent when logged out. Favoriting a recipe via its card, then toggling Favorites on,
  replaced the My recipes/From the community split with a flat "Your favorites" list containing
  only that recipe; selecting a category (Mains) while Favorites stayed on correctly kept showing
  the same recipe (it's in Mains) — combinability confirmed, not just implemented. The temporary
  account and its favorite were deleted from Postgres afterward.

Conventions:
- Unit tests live next to the code they cover (`api/app/tests/test_*.py`, `worker/app/tests/test_*.py`,
  `frontend/src/tests/*.test.tsx`).
- External services (Claude API, target recipe sites, RabbitMQ, Postgres) are always mocked/stubbed
  in unit tests; only the future integration suite hits a real (test) RabbitMQ/PostgreSQL via Compose.
- CI should run unit tests on every push; the integration suite before merges to main (CI itself
  isn't set up yet).

## Design Decisions

Resolved answers to the earlier open questions, now reflected in the sections above:

- **Claude call strategy** — extraction, cleanup, and translation are done in a single Claude call
  per recipe page, not split into separate calls — expanded, not abandoned, by multi-language: the
  same call now returns one translation per configured language instead of splitting into N calls
  (one per language), keeping cost and latency roughly flat as languages are added.
- **Approval gate moved to the import request, not the imported result** — the
  [original spec](#original-spec) had imports land `unapproved` and get a second human review of
  Claude's cleaned output before publishing. That's gone for single-URL imports now: submitting a
  URL creates a `pending` `import_jobs` row that isn't published to RabbitMQ until an admin clicks
  **Approve**; a *successful* import then publishes the resulting recipe immediately
  (`status=approved`, `approved_at` set — see `worker/app/handlers.py`). The tradeoff: nothing
  independently checks what Claude actually produced before it goes live. Accepted for now because
  an admin is hand-picking every URL — they already decided "import this exact page" — so a second
  review of the same URL's output mostly adds friction without much new signal. Bookmark import
  (see "Bookmark import" below) turned out not to need revisiting this after all: the concern here
  was specifically about *AI-discovered* URLs landing unreviewed in bulk, but bookmark import never
  has Claude/DeepSeek pick which links to import — the user explicitly checks each one from a plain
  list of their own bookmarks, same trust level as typing a URL by hand, just several at once. An
  admin's own bookmark-derived jobs also still land `pending` one at a time, same as any other
  admin import, so nothing about this tradeoff actually changed.
  **Update:** the API-level gate itself is unchanged (an admin's job still lands `pending`, still
  isn't published until `POST /imports/{id}/approve`), but `ImportManager.handleSubmit` (the
  single-URL form on the account/back-office import page) now calls that approve endpoint itself,
  immediately, the moment `createImportJob` returns a `pending` job — so submitting a URL there
  starts the fetch/Claude/image pipeline right away instead of leaving a second **Approve** click
  sitting in front of it. The rationale above hasn't changed, it just used to stop one step short of
  it: an admin typing/pasting a URL into this form and clicking **Add** has already made the same
  call an **Approve** click used to confirm, so the extra click was friction, not an independent
  safety check. The manual **Run import** button stays in the UI for the case the auto-approve call
  itself fails (the job is left visibly `pending`, same as before this change) and for **Retry** on
  a `failed` job, which stays a deliberate manual action. Bookmark import's own admin jobs are
  intentionally **not** included here (`BookmarkImportPanel` still leaves them `pending`) — that
  path can create several jobs from one submission, and collapsing "select these links" with
  "and start fetching all of them" is a bigger jump than the single-URL case.
- **Duplicate URL prevention, scoped per owner** — `POST /imports` rejects (`409`) a `source` that
  already matches either an existing `Recipe.source_url` or an existing `ImportJob.source` in any
  status, **owned by the same user making the request** — shown inline in the `ImportManager` form
  the moment submission is attempted. Scoping by owner (not globally) was a deliberate consequence
  of making imports private-per-user (see "Per-user accounts and recipe privacy" below): a global
  check would mean the second user to ever import a popular public recipe gets a confusing "already
  imported" error for a recipe they can't even see. This is still exact string matching, against
  whatever `source`/`source_url` is actually stored — see "Instagram URL normalization" below for
  the one host where "exact string" turned out not to be good enough in practice. Deleting a job
  frees its URL up for resubmission for that user, same as if it never existed.
- **Instagram URL normalization.** A real prod report: a user (verified via `import_jobs`/`recipes`
  on the live database) had imported the same Instagram reel three separate times, each landing as
  its own recipe, with no rejection at any point — the opposite of the "duplicate" error he
  actually reported hitting elsewhere. Root cause: Instagram appends a per-share tracking token
  (`?igsi=...`) to a post's URL that's different every time the link is re-shared or re-copied from
  the app, and the duplicate check above is an exact string match — so re-importing "the same" link
  looked like a brand-new URL every time. (The three stored URLs for that user's case were
  literally the same token truncated by different amounts — `igsi=MTRtY2`, `igsi=MTRtY2x`,
  `igsi=MTRtY2xsZ3RhMTB2NA==` — pointing at a client-side paste/copy issue as the proximate trigger,
  but the real bug is that the app had no way to recognize any of the three as the same URL at
  all.) Fixed with `app/url_normalize.py`'s `normalize_source_url`: for `instagram.com`/
  `www.instagram.com`/`instagr.am` hosts only, the query string and fragment are dropped and a
  trailing slash enforced, before the URL is compared *or* stored — every other host is left
  untouched, since a query string can be genuinely content-identifying on an arbitrary recipe site
  (unlike Instagram, where the path segment alone is what's actually fetched). Applied at every
  entry point that creates or checks a `source`: `POST /imports`, `POST /imports/bookmark/parse`'s
  `already_imported` flag, and `POST /imports/bookmark` — the last of which also needed a second,
  normalized-value dedup pass *within* one bookmark batch, since two raw share-link variants of the
  same reel selected together would otherwise still create two jobs. Existing rows were backfilled
  by migration `0038` (row-by-row in Python, mirroring `url_normalize.py`'s logic rather than
  importing it, so a later change to that module can't retroactively change what an already-applied
  migration did) — a pure data cleanup, not a schema change, and deliberately *not* extended to
  merging/deleting any resulting duplicate recipes (that's a judgment call about which copy to keep,
  left to a human, not something to script blindly across every affected user).
- **Per-user accounts and recipe privacy** — the app was originally built around a single
  hard-coded admin account (see the old design below); real growth broke that immediately, since
  every recipe was one shared public catalog with no owner. A second real user logging in saw
  every recipe the first user had ever imported, with no way to keep any of it private. The fix:
  every `recipes` row now has an `owner_user_id`, and the default visibility rule is private —
  an admin sees everything (needed for moderation), the owner always sees their own regardless of
  status, and anyone else only sees it if `status=approved AND is_shared=true`
  (`routers/recipes.py`'s `_is_visible`/`_visibility_clause`). A manually-added recipe can opt into
  `is_shared`; an imported one (`source_url` set) never can — `PATCH /recipes/{id}/share` 400s if
  it's an import, and no UI offers the toggle for one either. Turning sharing on as a non-admin
  re-sets `status=unapproved`, reusing the exact moderation gate imports already had, so a
  non-admin's content never reaches the public landing page or another user's "from the community"
  section without a look first; an admin's own sharing (like their own imports) is immediate. This
  is enforced at the query level everywhere a recipe list is returned (`GET /recipes`, favorites,
  the landing page), not just at the single-recipe read, and `GET /recipes/{id}` 404s (not 403s) a
  recipe that's invisible to the caller, so a guessed ID can't even confirm a private recipe exists.
- **Back office authentication is per-user, not a single shared account** — JWT (`PyJWT`, HS256),
  not sessions/cookies, so the same `Authorization: Bearer <token>` pattern works identically
  whether the frontend is served from the same origin or not — that part is unchanged from the
  original design. What changed: credentials are now real per-user rows in a `users` table
  (bcrypt-hashed passwords) instead of one hard-coded admin account, since recipe ownership/privacy
  above needed a real identity to attach to, not just a yes/no "is this the admin." The token still
  carries `user_id`/`is_admin`/`is_super_admin`, but those claims are no longer trusted as-is — see
  "5-day login sessions" below for why `get_current_user` now re-reads the `User` row on every
  request instead of authorizing straight off the token's own claims. `get_optional_current_user`
  swallows an invalid/missing/stale token instead of raising, for the routes (recipe browsing) that
  must stay reachable by anonymous visitors but still need to know who's asking, if anyone, to
  apply the right visibility rule. React stores the token (plus the role flags, for gating UI) in
  `localStorage` (same pattern as the language preference) and a single `onUnauthorized` callback
  registered on `api/client.ts` logs the user out automatically the moment any protected call comes
  back `401` (expired/invalidated token, or `JWT_SECRET` rotated) instead of every form
  independently showing a stale error forever.
- **5-day login sessions, with a password change as the only revocation path** —
  `JWT_EXPIRES_MINUTES` moved from 1 day to 5 (`.env`/`.env.example`), trading convenience (far
  fewer forced re-logins) against a wider blast-radius window if a token ever leaks: this app has
  no session table and no per-token revocation, so previously the *only* thing that ever stopped a
  leaked/stale token from working was its own expiry. Accepted for this app specifically — low-value
  target, HTTPS-only, effectively one real admin — but paired with one mitigation that was worth
  adding regardless of the exact number of days chosen: `users.token_valid_after` (migration
  `0039`), bumped to "now" whenever a self-service password change or a forgot-password reset
  succeeds. `get_current_user` now looks the user up by `user_id` on every request (previously it
  authorized entirely off the token's own claims, no DB round-trip at all) and rejects any token
  whose `iat` predates `token_valid_after`, so "change your password" is real recourse against a
  suspected leak instead of only protecting future logins. A token from before this column existed
  has no `iat` at all (the claim was added in the same change) — treated as "issued at the dawn of
  time," so it's still caught by the very next password change rather than silently grandfathered
  in forever. The DB lookup needed for that check also fixes an unrelated staleness bug for free:
  `is_admin`/`is_super_admin` used to come from the token's claims at login time, so demoting an
  admin or deleting an account had no effect until the token naturally expired — now both take
  effect on the very next request. Deliberately NOT floored to whole-second precision despite a
  JWT's own `iat` being second-precision (`PyJWT` truncates on encode): flooring `token_valid_after`
  too would let the request's own (floored) `iat` tie against it instead of losing, which would
  break the one guarantee that must never flake — the token used to make a password change must
  come out invalidated. The accepted tradeoff is the reverse, narrower case: a brand new login
  landing within the same wall-clock second as a password change could, in principle, read as
  "before" `token_valid_after` and get spuriously rejected — not a realistic risk for a human
  re-logging in moments (not milliseconds) after a confirmed password change. What this still
  doesn't add: per-session revocation (logging out one device without changing your password), or
  any audit trail of active sessions — both would need actual server-side session state, a bigger
  change than this app's threat model currently justifies.
- **A stricter super-admin tier, separate from is_admin** — the back office Settings page holds
  live API keys (Anthropic, CalorieNinjas), SMTP credentials, and the Turnstile secret — a
  materially bigger blast radius than approving a recipe or moderating an import queue. Rather than
  a single `is_admin` flag covering both, `users.is_super_admin` gates just that page
  (`routers/settings.py`'s router-level `require_super_admin`), so an operator can grant recipe-
  moderation trust without also handing out every credential the app holds. The two flags are
  independent columns, not an enum/hierarchy, so granting or revoking either doesn't require
  migrating the other — though in practice every super admin is also a regular admin.
- **Email verification, gated by CAPTCHA** — self-service signup meant the app was suddenly
  reachable by anyone, not just an operator typing a psql command, so it needed both spam
  resistance and proof the signer-upper controls the email they gave. Cloudflare Turnstile
  (`captcha.py`'s `verify_turnstile`) gates `POST /auth/signup` and `/resend-verification`; a
  freshly created account starts `is_verified=False` and can't log in until it follows the link
  from a real email, sent by the worker over admin-configured SMTP. The resend flow exists because
  the two things most likely to go wrong (a lost email, or SMTP not configured yet at signup time)
  both leave a real person stuck with an account they can't get into and no obvious next step —
  confirmed by an actual signup during development that hit exactly this. Re-signing up with an
  already-registered-but-unverified email resends rather than erroring, for the same reason;
  proving you can solve a CAPTCHA a second time isn't proof you own the mailbox, so the original
  password is left untouched, only a fresh verification email goes out.
- **Instagram import via a headless browser, not `httpx`** — every other import source is a plain
  HTML `GET`, but Instagram serves mostly client-side-rendered content and blocks non-browser
  requests outright, so that path doesn't work for it. `_detect_job_type` in `routers/imports.py`
  recognizes an `instagram.com`/`instagr.am` host by string match (no separate form field — the
  same "Import from URL" input routes automatically) and tags the job `ImportJobType.INSTAGRAM`;
  the worker's `instagram_client.py` drives Playwright to load the real page and read the post's
  caption, top comments, and preview image, then feeds that into the same Claude extraction and
  image pipeline every other import already uses. Feasibility (a real public post rendering and
  being readable this way) was verified live before any of this was built, given how brittle
  scraping a platform that actively tries to block it can be.
- **Editing keeps translations and nutrition in sync, always** — found via a live bug report
  (a recipe's calories not changing after an ingredient-quantity edit): `PUT /recipes/{id}`
  originally touched only the language being edited, silently leaving every other language's
  translation stale, and never recomputed nutrition at all. Rather than trying to detect exactly
  which edits matter (a title fix doesn't need retranslation of ingredients, but where's the line?),
  any translation-field change triggers the full pipeline: a `translation_sync_jobs` row propagates
  the edited language into every other `SUPPORTED_LANGUAGES` entry via a new Claude tool call
  (mirroring how a fresh import already produces all languages from one call), and completion
  re-enqueues the existing nutrition job — reusing that pipeline rather than building a second one.
  A recipe's `processing_status` (`translating` \| `recalculating_nutrition` \| `null`) is computed
  from whichever job is currently active, not stored, so the back office can show a badge and poll
  until it clears without a separate "last edited, not yet reprocessed" flag to keep in sync itself.
- **Admin-editable settings** — `SUPPORTED_LANGUAGES`, `DEFAULT_LANGUAGE`, `ANTHROPIC_API_KEY`,
  `CALORIE_NINJAS_API_KEY`, SMTP host/port/credentials, the Turnstile site/secret key pair, the
  public site URL, and the import pipeline's rate limit/timeout/HTML-size/image-size knobs live in
  a single-row `app_settings` Postgres table (`id=1`), not `.env`, and are editable from a back
  office **Settings** page gated to `is_super_admin` (`SettingsManager` → `GET`/`PATCH /settings`).
  `admin_password` — the one field that used to live here — was removed once auth became per-user;
  a login password is now `users.password_hash`, changed via `PATCH /users/me/password`, not a
  site-wide setting. Two other approaches to live-editable config were considered and rejected:
  rewriting `.env` and restarting the affected containers would need the API container to hold the
  Docker socket to restart itself/`worker` — giving a back-office web form host-level control over
  the Docker daemon, a real privilege escalation for what's meant to be a small self-hosted tool;
  rewriting `.env` without a restart wouldn't actually apply anything, since `pydantic-settings`
  reads the file once at process startup. Storing the editable subset in Postgres instead sidesteps
  both: `api` reads it fresh per request (it already opens a DB session per request via
  `Depends(get_db)`, so this is free), and `worker` reads it once per job (not per HTTP call within
  a job) via `worker/app/settings_service.py` — no cache, no Docker socket, no restart, and a change
  reaches the very next request or job. `.env` still seeds the row's *initial* values, applied once
  by migrations `0006`/`0007`/`0017`, so upgrading an existing deployment changes nothing until an
  admin actually edits something. Secrets (`anthropic_api_key`, `smtp_password`,
  `turnstile_secret_key`, ...) are write-only over the API — `GET /settings` returns `*_is_set:
  bool`, never the value — and the `SettingsManager` form leaves those fields blank with a "leave
  blank to keep the current value" placeholder rather than ever trying to redisplay them.
  `JWT_SECRET`, `JWT_EXPIRES_MINUTES`, `DATABASE_URL`, `RABBITMQ_URL`, and `VITE_API_BASE_URL` stay
  `.env`-only — either infra-level (DB/queue connection strings), security-sensitive in a way that
  shouldn't be editable from the same login it protects (`JWT_SECRET`), or, for
  `VITE_API_BASE_URL`, physically impossible to hot-apply since Vite bakes it into the frontend's
  JS bundle at build time, not something a runtime settings row could ever change.
- **Ingredient nutrition** — recipes rarely give exact weights ("1 onion," "a pinch of salt"), and
  there's no scrapeable public source for "how many grams is 1 onion." The original choice was USDA
  FoodData Central (free, official, both a nutrient panel and portion-weight data in one place), but
  its public API turned out to be effectively unreachable in practice — the signup page 502'd, and
  the API itself failed with what looked like bot protection across multiple browsers/networks — so
  it was replaced with the **CalorieNinjas API**, a free-tier nutrition API that takes a single
  natural-language query (e.g. `"1 medium onion"` or `"100g onion"`) and returns both a nutrient
  panel and a `serving_size_g` figure for that exact phrase, no separate search-then-lookup dance
  required. Claude is used only to *parse* the messy, multi-language ingredient text into structured
  `(food_name, quantity, unit)` — a text-understanding task it's good at — never to invent the
  nutrition numbers themselves, since fabricated-but-confident nutrition figures are a worse failure
  mode than an admittedly-approximate lookup. When CalorieNinjas has no match for a line, the worker
  falls back to Claude's own gram guess rather than dropping the ingredient, and records which
  source won (`grams_source: api_lookup | claude_estimate`) so that distinction isn't hidden.
  Resolution runs once per recipe, not once per language translation — ingredient lines across
  languages are assumed to stay in the same order/count (a Claude-emits-parallel-arrays assumption
  already made by recipe extraction itself), so the same `ingredient_index` values work for
  whichever translation the front office happens to be displaying.
  <br><br>
  This also simplified the design compared to the original USDA plan: instead of a
  search-for-a-food-id call followed by a separate portion-matching step (fuzzy-matching a parsed
  unit like "medium" against a list of USDA portion descriptions), it's **one CalorieNinjas call per
  lookup** — the per-100g cache call (`"100g <name>"`) and the per-line gram call (the exact
  quantity+unit+food phrase) are each a single query that returns a directly usable answer, with no
  separate matching logic to maintain. The one wrinkle: CalorieNinjas' own query parser has a
  confirmed bug where a decimal quantity like `5.5` gets its decimal point stripped and is
  misread as `55`, throwing the returned `serving_size_g` off by roughly 10x (`"5.5 medium tomato"`
  came back as if it were `"55 medium tomato"`). The worker works around this by rounding the
  quantity to the nearest whole number before building the query string
  (`nutrition_handlers._quantity_for_query`) — a small precision trade-off against an order-of-
  magnitude error.
  <br><br>
  What's stored vs. computed is the other half of this decision: the ingredient-line → canonical-
  ingredient + gram-estimate *mapping* (`recipe_ingredient_links`) is expensive to produce (a
  Claude call plus CalorieNinjas lookups) and doesn't change on its own, so it's persisted. A
  recipe's actual calories/protein/carbs/sugars/fat *totals* are cheap to produce from that mapping
  (one join + sum), so they're **never** stored — `GET /recipes/{id}/nutrition` computes them fresh
  on every request, which means editing an `Ingredient` row (e.g. correcting a bad match) instantly
  corrects every recipe that uses it, with nothing to invalidate or re-run.
  <br><br>
  The enrichment job runs in the **same worker container** as recipe import, on a second RabbitMQ
  queue (`nutrition_jobs`) consumed on the same connection — not a separate service, since it's
  the same kind of work (an async job triggered by the import pipeline) and splitting it would only
  add another container, queue, and deploy step for no real isolation benefit at this scale.
  `ingredients` rows are also reused across recipes (matched by normalized name — CalorieNinjas has
  no stable per-food id the way a USDA `fdc_id` did) so a common ingredient like "onion" only costs
  a real lookup once, not once per recipe.
  <br><br>
  Triggering was originally a **per-recipe button** in `RecipeManager` (`POST
  /recipes/{id}/nutrition`) that an admin had to remember to click after every import. That's an
  unnecessary manual step for something that should always happen — every imported recipe needs
  nutrition data, there's no case where an admin would deliberately skip it — so it was replaced
  with an automatic trigger: `handlers.handle_import_job` creates the `NutritionJob` row and
  publishes it itself, right after a successful import commits (see `_enqueue_nutrition_job` in
  `worker/app/handlers.py`), the same way the old button's `POST` endpoint used to. That endpoint
  and the button were removed rather than kept around as an unused manual-retry path — if
  enrichment fails for one recipe (e.g. a transient CalorieNinjas error), there's currently no way
  to retry just that recipe short of re-importing it; this was a deliberate simplicity trade-off,
  revisit if that turns out to matter in practice — though a hand-edit that changes ingredients now
  gets a second, indirect trigger: a completed `translation_sync_jobs` run re-enqueues nutrition
  automatically, so correcting a bad ingredient line is possible without a full re-import (see
  "Editing keeps translations and nutrition in sync, always," above). A one-time backfill (the same
  `_enqueue_nutrition_job` helper, run manually once for every pre-existing recipe with no
  `recipe_ingredient_links` yet) caught every recipe that predated this change.
  <br><br>
  A real recipe (id 21, "Beetroot Hummus") surfaced a second bug: `recipe_ingredient_links` used to
  be unique on `(recipe_id, ingredient_index)`, on the assumption that one source line maps to
  exactly one food. A line like "sare, piper negru" ("salt, black pepper") breaks that assumption —
  Claude's `parse_ingredients_for_nutrition` correctly returns two separate items (salt and black
  pepper have very different nutrient profiles) both pointing at the same `line_index`, since they
  really do share one source line. The second insert then violated the unique constraint, failing
  the whole nutrition job for that recipe with no partial data saved. Fixed by dropping the
  uniqueness (migration `0035`) down to a plain, non-unique index — `ingredient_index` still ties a
  link back to its source line and still drives `ORDER BY` in `GET /recipes/{id}/nutrition`, it just
  no longer has to be one row per line. The alternative (teaching Claude to merge multi-food lines
  into a single item) was rejected: it would have thrown away real per-food nutrition precision to
  satisfy a constraint that didn't need to exist.
- **Portions stepper scales the ingredient's own text too — reversed after shipping the
  numbers-only version first and seeing it look actively wrong.** The ask was "let a reader scale
  the recipe up or down, and have the ingredients and nutrition both reflect it immediately." The
  nutrition half was easy from the start: `per_ingredient[].estimated_grams`, `total_grams`, and
  `totals` are already structured numbers coming back from `GET /recipes/{id}/nutrition`, so
  multiplying each by `portions / estimated_servings` and re-rendering is exact, instant, and
  needs no API round trip. The ingredient half looked harder, because a recipe's `ingredients` are
  stored as plain strings (real examples from the dev DB: `"500 g frozen mussels"`, `"2-3
  tablespoons honey"`, `"sare"` with no quantity at all), not structured `(amount, unit, food)`
  triples — so the first version shipped scaled only the already-structured per-ingredient gram
  annotation and left each line's own free-text quantity untouched, on the reasoning that reliably
  rewriting every phrasing needed a real data-model change. In practice this read as
  broken rather than merely incomplete: the written quantity and the separately-scaled annotation
  now visibly disagreed after moving the stepper, worst when both happened to already be in grams
  — a real user-reported example was `"400 g linte verde (1200g)"`, flatly contradicting itself.
  <br><br>
  Fixed with `scaleIngredientQuantity` (`frontend/src/frontoffice/ingredientScaling.ts`): a
  frontend regex pass over just the *leading* quantity of each ingredient line, tried against a
  sequence of patterns (a `low-high` range, a mixed number as either `1 1/2` or `1½`, a bare
  unicode vulgar fraction, a bare ascii fraction, then a plain integer/decimal) and formatted back
  to a single decimal place. This is deliberately still pattern-matching
  on text, not a real amount/unit/name model — a line with no recognizable leading quantity (no
  number at all, or one buried mid-sentence, e.g. a Claude-extraction artifact like `"Pentru 10
  portii: 2 kg de burtă de vacă"`) is left exactly as written rather than guessed at, same as
  before this fix. What changed is that *when* it can scale a line, the written quantity and the
  gram annotation now agree (both derived from the same ratio), instead of the annotation being
  the only thing that moved. A genuine structured-ingredients model (storing the parsed quantity,
  not pattern-matching the display string on every render) remains future work if phrasings this
  misses turn out to matter in practice.
  <br><br>
  The nutrition panel's per-serving tiles (calories/protein/carbs/sugars/fat) are deliberately
  **not** rescaled by the stepper either, but for a different reason: one serving's nutritional
  content doesn't change just because the batch makes more or fewer of them — that would be
  nutritionally wrong, not just an implementation shortcut. What does change is the batch-level
  numbers: the servings badge, the total-weight badge, and a new "Total for N portions" row of
  batch totals that only appears once the reader has actually moved the stepper away from the
  recipe's original serving count (so it doesn't just repeat the per-serving tiles already shown).
  The portions count itself defaults to and resets to `estimated_servings` whenever that becomes
  known or changes (nutrition loads asynchronously, after the page's first render, and a
  recalculation can land a new estimate later) — `RecipeDetailView` owns this state via a
  `useEffect` keyed on `[recipe.id, baseServings]`, not a lazy `useState` initializer alone, since
  the base figure isn't known at mount time. The "(Xg)" shown next to the portions count itself is
  `total_grams / estimated_servings` — the weight of *one* portion, which stays constant as the
  stepper moves, since scaling up just means making more same-size portions, not bigger ones.
- **Printable recipe: `window.print()` over a PDF library, print-aware CSS on one tree instead of
  a duplicated print-only tree.** The ask was a print/PDF button that drops photos and keeps only
  text and nutrition facts, scaled to whatever the recipe actually needs (not a fixed template).
  `window.print()` plus a `@media print` stylesheet was the obvious choice over pulling in a PDF
  library or adding a server-side render endpoint: every browser's print dialog already offers
  "Save as PDF" as a destination, so "print" and "export as PDF" are the same feature for free,
  with zero new backend surface and zero new runtime dependency for the PDF part itself.
  <br><br>
  The first implementation built a second, parallel block of JSX specifically for print (`hidden
  print:block`, duplicating the title/ingredients/steps/tips/nutrition facts in a plain-text
  layout) and wrapped the existing screen content in `print:hidden`. This looked right in the
  browser but broke on the first test run: Vitest's component tests render without the compiled
  Tailwind stylesheet loaded (no `import "./index.css"` in any test or `setup.ts`), so `hidden`/
  `print:hidden` are just class-name strings with no actual `display: none` behind them in
  jsdom — both the screen tree *and* the print tree were simultaneously present and queryable,
  and `screen.getByText("Cake")`/`getByText("Portions: 4 (150g)")`/etc. started throwing "found
  multiple elements" across ten tests. Reverted to a single tree: the print-only additions are
  `print:hidden` on the existing photo slider, the favorite/send/print buttons, and the stepper's
  +/- controls (so the title, description, ingredients-at-current-portions, steps, tips, and
  `NutritionPanel` print exactly as rendered on screen), plus one genuinely new, purely-additive
  block (the QR/URL footer, see below) that has no screen-side duplicate to collide with. This
  also means "use only the space it needs" came for free — there was never a fixed page template
  to begin with, just the same flowing layout the screen already uses.
  <br><br>
  The QR code (`QrCode.tsx`) renders a `qrcode-generator` module matrix as inline SVG `<rect>`
  elements rather than an `<img>`/`dangerouslySetInnerHTML`'d string — keeps it a normal,
  testable part of the React tree and lets it scale crisply at both screen DPI (not that it's
  shown on screen) and print resolution. `qrcode-generator` (kazuhikoarase's library, zero runtime
  dependencies) was chosen over a third-party QR image API specifically to avoid sending every
  recipe's URL to an external service on every print — it's generated fully client-side from data
  already in hand. The QR/URL block only renders for a public (`approved` + `is_shared`) recipe —
  same `isPublic` check already used for the JSON-LD/canonical tag — since there's no canonical
  URL to encode for a private one, and pointing a QR code at a URL that 404s for anyone else would
  be actively unhelpful. A printed page has no address bar, which is the actual reason this needs
  to exist at all: it's the only way a reader holding a printout finds their way back to the live,
  rescalable version.
- **Estimated servings: computed from total weight, not a separate Claude guess — found by a user
  questioning a real number.** A user debugging recipe 45 (a *ciorbă* using 2.5–2.8 liters of
  water) noticed its 4-portion estimate implied an implausible ~1kg bowl per person. Tracing it
  down: `estimated_servings` used to be its own field in the `parse_ingredients_for_nutrition`
  tool call, a servings guess Claude made from reading the ingredient text — **entirely
  disconnected from the actual resolved gram weights** computed a moment later in the same job.
  For a recipe whose bulk comes overwhelmingly from a large, precisely-stated liquid volume,
  Claude's guess didn't track it. Replaced with a real computation: sum every ingredient's
  resolved `estimated_grams` (the same numbers already driving the calorie/macro totals) and
  divide by a single reference portion weight, `STANDARD_PORTION_GRAMS = 475` in
  `nutrition_handlers.py` — the midpoint of the ~400–550g a full one-adult main-course portion
  weighs per real portion-size guidance, cross-checked against a second source's ~450–900g (1–2 lb)
  whole-meal figure (both cited at the constant's definition). Deliberately **one constant for
  every recipe**, not a per-category table (e.g. the FDA's specific 245g soup RACC, which would
  have fit this exact recipe better): this app's categories are free-text strings an admin can
  create at will (`CategoryManager`), not a fixed enum that could be reliably mapped to a
  food-labeling category — a per-category table would either silently misfire on a category name
  it doesn't recognize, or need constant upkeep as new categories get added. `estimated_servings`
  is now set once, after the per-ingredient loop in `handle_nutrition_job`, floored at 1 so a
  minimal recipe (e.g. a single spice blend) never divides by zero servings.
  <br><br>
  The same investigation also surfaced a real, independent bug: the water line's `estimated_grams`
  was `711` instead of the correct `~2650`. Claude's own parse was right (`2.65 liters` → `2650g`,
  confirmed by calling `extract_recipe`/`parse_ingredients_for_nutrition` directly against the real
  page); the bug was CalorieNinjas silently mis-scoring the refinement query `"3 liters water"` as
  `711g` — it doesn't recognize `"liters"` as a unit and substitutes its default per-"cup" serving
  instead of erroring (`711 ÷ 3 ≈ 237g`, almost exactly one cup) — the same failure class already
  known for `"ml"`/`"gr"`, just not yet on the denylist. It wasn't caught by the existing
  `_IMPLAUSIBLE_GRAMS_RATIO` safety net because the resulting divergence (~3.7x) fell under that
  net's 8x threshold, which was calibrated to catch the larger `"ml"`/`"gr"` divergences, not this
  smaller one. Fixed by adding `"l"`/`"liter(s)"`/`"litre(s)"` to `_UNRELIABLE_UNITS` (alongside
  `"ml"`/`"gr"`, now made explicit as a real denylist rather than relying solely on the ratio
  check) — for a confirmed-bad unit, the CalorieNinjas refinement call is skipped entirely and
  Claude's own estimate is trusted directly, rather than hoping the ratio check happens to catch
  every future divergence. Verified live end to end: re-ran nutrition enrichment for the actual
  recipe (`docker compose exec worker python`, not a script against fake data) and confirmed water
  resolved to `2650g`/`claude_estimate`, `estimated_servings` became `8`, and the front office
  recipe page showed "~8" portions at 128 kcal/serving instead of the original "4" at 256 kcal.
  <br><br>
  Once `estimated_servings` was computed from a real total weight rather than guessed, that total
  became worth showing directly rather than leaving it implicit — a reader can now see *both*
  numbers (`GET /recipes/{id}/nutrition`'s new `total_grams`, next to the existing
  `estimated_servings` badge on the recipe page) and sanity-check the servings estimate against the
  dish's actual weight themselves, the same way debugging recipe 45 was actually done. Displayed as
  grams under 1kg and kilograms above it (`NutritionPanel.formatWeight`) — the same threshold a
  kitchen scale's own display switches at — rather than always showing grams, which stops being
  readable at a multi-kilogram pot of soup.
  <br><br>
  The "one constant for every recipe" call above didn't hold up: a user debugging a pumpkin-muffin
  recipe (id 61) found its 1170g of batter-plus-frosting came back as "2 servings" at ~585g each —
  `STANDARD_PORTION_GRAMS` is a *main-course* portion, and a dessert's real portion (one muffin, one
  cake slice) is a fraction of that. `_PORTION_GRAMS_BY_CATEGORY` in `nutrition_handlers.py` now
  overrides the default for specific categories (Desserts: 110g, Supe: 350g — between the FDA's
  245g soup RACC and a full main course), matched case-insensitively against the recipe's actual
  category name the same way `handlers._resolve_category_id` matches Claude's suggested import
  category. This *is* the per-category table the original decision explicitly rejected — revisited
  because "categories are free-text, so no table could be reliable" turned out to be less costly in
  practice than "every dessert's serving count is wrong": any category name not in the table (a
  typo, an admin-renamed category, one of the free-text categories the original reasoning worried
  about) just falls back to `STANDARD_PORTION_GRAMS`, so an unrecognized name degrades to the old
  behavior rather than erroring or silently misfiring. Verified live: recipe 61 went from "2
  servings" (~650 kcal each) to "~11" (154 kcal each) after re-running its nutrition job, matching
  the visible size of a batch of muffins; a one-time backfill (re-running the nutrition job for
  every existing Desserts-category recipe) then corrected the same under-counting on 17 more
  pre-existing recipes.
- **AI-suggested import category, replacing manual pre-selection.** The "Import from URL" form
  used to require picking a category *before* submitting — awkward, since the requester hasn't
  seen the recipe's content yet and has to guess. Replaced with: Claude picks one from the app's
  real, current category list as part of the same extraction call that already returns
  translations/images, and the worker resolves that free-text answer to a `category_id` after the
  fact (`_resolve_category_id` in `handlers.py`). The key constraint shaping the design: categories
  are free-text, admin-created rows (`CategoryManager`), not a fixed enum — so there's no static
  schema Claude could be trained against. Instead the current list is sent as literal text in the
  prompt each call (`_category_instruction` in `claude_client.py`), and Claude is told to return
  one of those exact names verbatim. Nothing stops a returned name from being a near-miss (typo,
  case difference) or stale (a category deleted mid-flight) — `_resolve_category_id` matches
  case-insensitively and, on no match at all, falls back to the first category by id rather than
  failing the whole import: a wrong category is a one-click fix on the owner's own Edit page, not
  worth losing an otherwise-successful import over. `import_jobs.category_id` had to become
  nullable (migration `0030`) to represent "not resolved yet" for a job still mid-flight or one
  that failed before reaching that point — which is also why `FailedImportsManager` has to guard
  against a null `category_id` for display: most failures never get that far, since category
  resolution happens near the end of the worker's try block, after fetch/extraction already
  succeeded. `reparse_handlers.py` shares the same extraction functions and so still has to build a
  category list for the prompt, but deliberately ignores the returned suggestion — a reparse
  re-scrapes an *existing* recipe whose category the owner may have already corrected, and silently
  overwriting it on every content refresh would be a surprising side effect of what's meant to be a
  text-quality fix, not a recategorization pass.
- **Contact page: async job like everything else, optional-auth CAPTCHA gate, and a
  Reply-To header that turned out to actively break delivery.** Three real decisions bundled into
  one feature:
  <br><br>
  *Async, not synchronous.* Every other outbound-email flow in this app (`email_jobs` for account
  verification) goes through the RabbitMQ → worker path rather than calling SMTP inline from the
  API request, so the contact form does too — a new `contact_messages` table/`contact_message_jobs`
  queue, not a special-cased synchronous `smtplib` call bolted onto `routers/contact.py`. This
  keeps a slow/flaky SMTP server from ever blocking the form's response, and means a broken queue
  publish degrades the same way it does everywhere else (recorded on the row as `failed`, not
  surfaced as an error to the visitor — see `_queue_and_publish`'s equivalent in `routers/imports.py`
  for the established pattern this mirrors).
  <br><br>
  *Optional auth, not two separate endpoints.* The brief called for the form to work both logged in
  and out, with a CAPTCHA only for the logged-out case. Rather than a second route or a query-param
  branch, `routers/contact.py` takes `current_user: AuthUser | None = Depends(get_optional_current_user)`
  (already used elsewhere for public recipe browsing) and only requires/verifies a Turnstile token
  when `current_user is None`. The frontend mirrors this: `ContactPage` only fetches the Turnstile
  site key and renders the widget when `!isAuthenticated`, so a logged-in visitor's form has one
  fewer network call and no CAPTCHA to solve at all, not just a hidden-but-still-required one.
  <br><br>
  *Email-or-phone, enforced once, not twice.* "At least one of email/phone" is a cross-field rule
  that doesn't fit a single `Field(...)` constraint — implemented as a Pydantic `model_validator`
  on `ContactMessageCreate` (the real, authoritative check) and mirrored client-side in `ContactPage`
  purely for a faster inline error; the server-side version is what actually matters; a corner case
  is `submitted_by_user_id`, which needed a nullable FK with `ON DELETE SET NULL` (not `CASCADE`,
  unlike most of this app's other user-owned rows) — a contact message is a record of an event, not
  user-owned content, so deleting the account later shouldn't delete the message, just anonymize it.
  <br><br>
  *The Reply-To bug, found only by testing against the real SMTP provider.* The first version set
  `Reply-To` to the visitor's own email, so the site owner could just hit reply. Live-tested against
  this deployment's actual Yahoo Mail SMTP account and every single send failed — `550, b'Request
  failed; Mailbox unavailable'` — with no obvious cause from the error text alone. Isolated by hand
  (`docker compose exec worker python`, building the message directly, one header at a time): a bare
  message sent fine; adding *any* `Reply-To` that didn't match the authenticated From/login address
  (tested with both the visitor's address and an unrelated `@yahoo.com` one) reproduced the exact
  550 every time — an anti-spoofing policy on Yahoo's relay, not a mistake in this app's code, but
  one that would have silently broken every contact-form email in production if the "convenience"
  header had shipped unverified. Fixed by dropping `Reply-To` entirely; the visitor's email/phone
  are already the first lines of the body, so replying is still one copy-paste away — reliable
  delivery is worth more than the one click saved. See Testing's "Notes on the current setup" for
  the full verification trail (`test_handle_contact_message_job_...` in `test_contact_handlers.py`
  now asserts `Reply-To` is *never* set, which is itself a record of the bug this fix avoids
  reintroducing).
- **Ingredient data refresh is global, not per-recipe** — the natural first instinct for "the
  numbers are wrong/missing, fix them" would be to re-enrich the affected recipe, but that wouldn't
  actually help even if a per-recipe retry existed: `_get_or_create_ingredient` reuses an existing
  `Ingredient` row by name without re-querying CalorieNinjas, so reparsing a recipe never refreshes
  an ingredient it's already seen. This matters concretely for the most common case — an admin adds
  a CalorieNinjas API key *after* some recipes were already imported (and auto-enriched) without
  one, leaving their ingredients at zeroed placeholder values — re-importing those recipes wouldn't
  fix a thing, and they can't be re-imported anyway without duplicating them.
  **"Reparse all ingredients"** (`POST /ingredients/refresh`, own `ingredient_refresh_jobs` queue,
  same worker container) instead operates directly on the `ingredients` table: for each row, a
  fresh `"100g <name>"` lookup. It never touches Claude or any recipe's ingredient list — only the
  shared nutrition-reference data — and one ingredient's CalorieNinjas failure doesn't stop the
  rest, same "skip, don't fail the batch" pattern used throughout this worker.
- **Backoffice split into Recipes/Settings pages** — `SettingsManager` kept growing (languages,
  three secrets, five pipeline-tuning numbers, now the ingredient-refresh panel) at the bottom of
  the same single `/backoffice` page as categories, import, and the recipe list, pushing genuinely
  different concerns — "manage content" vs. "configure the system" — into one long scroll. Nested
  React Router routes (`/backoffice` → Recipes, `/backoffice/settings` → Settings) behind a small
  `BackofficeLayout` sub-nav split them without touching the top-level nav, auth gate, or any
  existing manager component — `CategoryManager`/`ImportManager`/`RecipeManager` moved into a
  `RecipesPage` wrapper, `SettingsManager` + the new `IngredientRefreshPanel` into a `SettingsPage`
  wrapper, neither manager itself was touched.
- **Guard against pasting a URL into the manual "Add recipe" form** — a real, repeated failure
  mode in practice: the back office has two separate forms (`ImportManager` for real URL imports,
  `RecipeManager` for hand-authoring), and a URL pasted into the latter's title or an ingredient
  line silently "succeeds" — it creates a real, `approved` recipe whose only content is that literal
  URL string, with `source_url` left `null` (so it doesn't even trip the duplicate-URL check above,
  which only looks at real imports). `POST /recipes` now rejects the whole request (`400`) if the
  title, description, or any ingredient/step/tip line is *entirely* a `http://`/`https://` URL,
  pointing the admin at "Import from URL" instead. Deliberately narrow: a URL embedded partway
  through a longer line still goes through untouched, since that's very unlikely to be this mistake.
- **Multi-language content model** — `recipes` (language-independent: category, images, status,
  timestamps) is split from `recipe_translations` (language, title, description, ingredients, steps,
  tips), one-to-many, unique on (recipe_id, language). The alternative — N language-specific columns
  directly on `recipes`, or a single JSON blob keyed by language — would need a schema change (new
  columns) or lose relational query-ability (filter/join by language) every time a language is
  added; the translations-table split needs neither. `language` is a plain string column validated
  against `SUPPORTED_LANGUAGES` at the application layer, not a Postgres/SQLAlchemy enum, so adding
  a language is a config change, never a migration.
- **Language configuration** — `SUPPORTED_LANGUAGES` (default `ro,en`) and `DEFAULT_LANGUAGE`
  (default `ro`) live in `app_settings` (see "Admin-editable settings" above), read by both `api`
  and `worker`, and exposed to the frontend via `GET /languages` so the two never drift out of sync.
  Recipe-read endpoints
  (`GET /recipes`, `GET /recipes/{id}`) accept `?language=`; if that translation doesn't exist for a
  given recipe (partial translation, or Claude failed on one language), the response falls back to
  `DEFAULT_LANGUAGE`'s translation rather than 404ing or returning empty fields, and reports which
  language it actually resolved to (`language` field) plus `available_languages`, so the frontend can
  tell a real translation from a fallback if it ever wants to show that.
- **UI language vs. content language** — one site-wide switcher controls both: it swaps the
  frontend's own UI string dictionary (`src/i18n/`, hand-rolled, no i18n library — a handful of
  static strings didn't justify one) and is passed as `?language=` on every recipe fetch, so picking
  "English" in the header changes button labels and which recipe translation loads in the same
  action. Adding a *content* language is a config change (`SUPPORTED_LANGUAGES`); adding a *UI*
  language still requires a code change (a new `src/i18n/translations/<lang>.ts` dictionary) since
  UI strings obviously can't translate themselves — the config-driven promise applies to recipe
  content, not the UI chrome.
- **Categories aren't translated (yet)** — a category's `name` is a single string shown regardless
  of site language (e.g. "Desserts" stays "Desserts" even in the Romanian UI). Out of scope for this
  slice since it wasn't asked for; would follow the same recipes/recipe_translations split pattern
  if/when it is.
- **Manual recipe authoring stays single-language for now** — the back office "Add recipe" form
  creates one `RecipeTranslation` in `DEFAULT_LANGUAGE`; there's no UI yet to add/edit a recipe's
  other-language translations by hand (only Claude imports populate every language). A translation
  can currently be missing because "the worker imports produce fewer languages than
  `SUPPORTED_LANGUAGES` (e.g. Claude errors on one)" or "the recipe was authored manually" — both
  are handled by the same fallback-to-default behavior above, so neither breaks the front office.
- **Frontoffice visual design** — Tailwind v4's CSS-first `@theme` (in `src/index.css`) defines a
  small warm/rustic palette (cream background, terracotta/olive accents, serif headings) rather
  than a component library — keeps the bundle small and every color/spacing choice explicit.
  Mobile-first throughout: single-column recipe grid up to `sm:`, wrapping (not horizontally
  scrolling) category pills instead of a dropdown — an earlier version made this row
  `overflow-x-auto` so pills scrolled within their own strip, but that turned out to be a real
  mobile usability bug in practice: on a narrow phone (verified on Chrome/Android, Galaxy S23
  Ultra) the un-scrolled pills' full-row min-content width leaked out through a flexbox sizing
  quirk (`<main>`'s `mx-auto` disables cross-axis stretch, so it fell back to shrink-to-fit and
  floored at the pill row's unwrapped width) and forced the *entire page* into horizontal scroll,
  not just the pill strip — see [Design Decisions](#design-decisions), "Category pills wrap
  instead of scrolling horizontally". `CategoryNav` now just wraps (`flex flex-wrap gap-2`) onto
  as many lines as needed instead, and a fixed `aspect-*` on every recipe image so the layout
  doesn't jump while images load. `RecipeDetail` intentionally
  re-checks `status === "approved"` client-side even though nothing links to an unapproved recipe
  from the grid — the API itself doesn't restrict `GET /recipes/{id}` by status (see the Moderation
  workflow, where that's used as the admin preview), so a guessed/typed URL shouldn't leak
  unapproved content.
- **Scraper politeness** — if the source domain publishes a `robots.txt`, it's respected as-is
  (`can_fetch` + `Crawl-delay` if given); if none is present or it's unreachable, a default rate
  limit (`DEFAULT_RATE_LIMIT_REQUESTS_PER_MINUTE`, currently an env var, see below) is used instead.
- **User-Agent** — `SCRAPE_USER_AGENT` is a browser-like string by default, not an identifying bot
  name (e.g. not `cookbook-import-bot/...`). This is a personal-use tool importing individually
  chosen recipe pages, not a mass crawler, and `robots.txt` is still checked and honored either way
  — the browser-like UA just avoids naive bot-string blocking on sites that don't otherwise object.
  It won't get past stronger anti-bot systems (Cloudflare-style challenges, browser fingerprinting)
  — AllRecipes' `403` during testing looked like exactly that. Since there's no longer an
  identifying string for a site to rate-limit us by name, `DEFAULT_RATE_LIMIT_REQUESTS_PER_MINUTE`
  defaults lower (6/min) to stay obviously polite on cadence instead.
- **Import visibility** — the back office shows each request's status, backed by `import_jobs.status`,
  polling every 3s while any job is `queued`/`fetching`/`processing`. Bookmark import follows the
  exact same `import_jobs`-per-source pattern as a single URL, one row per selected link, so this
  same status/polling machinery covers it for free — see "Bookmark import" below. A pasted list of
  several URLs in the single-URL form itself is still the one gap left.
- **Image storage** — imported images are compressed and downscaled to a default max
  dimension/size on import (`worker/app/images.py`), always re-encoded as JPEG regardless of the
  source format (simplest path to a predictable, always-compressed output — no per-format tuning).
  Downscaling only ever shrinks (`Image.thumbnail`, never upscales a smaller source image). Size
  budget is enforced by stepping JPEG quality down from 85 in increments of 10 until it fits or
  quality hits a floor of 40 — a floor exists so a genuinely high-entropy image (e.g. a busy photo)
  can't force runaway quality loss chasing an unreachable byte budget; it's saved as the best effort
  at the floor instead. A single image failing to download or not being a valid image is skipped,
  not fatal to the import — a recipe with 3 of its 4 images beats no recipe at all.
- **Image serving** — a Docker named volume (`images_data`) is mounted read/write into `worker` and
  read/write into `api` (FastAPI doesn't need write access, but the simpler compose config mounts it
  the same in both); the API serves it read-only over HTTP via `StaticFiles` at `/images`. Recipe
  rows store the relative path (`/images/<uuid>.jpg`), not a full origin — same pattern the frontend
  already uses for the API itself (`VITE_API_BASE_URL` prefix), so whichever base URL the API is
  reachable at (dev, behind the future reverse proxy) works without touching stored data.
- **Rate limit/scraping/image config, for now** — `DEFAULT_RATE_LIMIT_REQUESTS_PER_MINUTE`,
  `SCRAPE_USER_AGENT`, `SUPPORTED_LANGUAGES`, `DEFAULT_LANGUAGE`, `IMAGE_MAX_DIMENSION`,
  `IMAGE_MAX_SIZE_KB`, etc. are `.env` variables read once at worker startup, not the
  admin-configurable `settings` table described above. The rate limiter itself is also in-memory and per-process (`worker/app/rate_limiter.py`) —
  fine for the single worker replica this runs today, but wouldn't coordinate across multiple worker
  instances. Move both to the `settings` table (and a shared store, if scaled out) once there's a
  back office UI to edit them.
- **Worker/API code sharing** — the worker doesn't import from `api`; it keeps its own copy of the
  `ImportJob` model (same table, defined twice) so the two remain independently buildable/deployable
  images with no shared package to version. Revisit with a shared internal package if duplication
  grows painful as more tables/models are added. **This drifted for real once already**: adding
  `PENDING` to `api/app/models/import_job.py`'s `ImportJobStatus` didn't get mirrored into
  `worker/app/models.py`, so the worker crashed (`LookupError`) the moment it tried to load any
  `import_jobs` row it could observe as `pending` — see the incident bullet below. Each enum now
  carries a comment pointing at its counterpart; still manual, still the real risk this design
  decision accepted.
- **Incident: a stuck-forever import job, caused by two compounding bugs** — a real job
  (`https://www.e-retete.ro/tehnici/...`) got stuck at `queued` indefinitely with no error, no
  progress, and no way to retry it from the UI. Root causes, both now fixed:
  1. `POST /imports/{id}/approve` called `publish_import_job()` *before* committing the job's
     `status=queued` to Postgres. A worker fast enough to consume the RabbitMQ message before that
     commit landed would read the row's *prior* status instead — normally harmless, except:
  2. the worker's mirrored `ImportJobStatus` enum was missing `PENDING` (see above), so reading that
     prior status crashed `db.get()` with a raw `LookupError`, before `handle_import_job`'s own
     try/except block even started — so nothing caught it, no `job.error` got set, and the message
     was still acked (lost) regardless, leaving the job stuck at `queued` forever with zero trace of
     what happened. **Fixes:** the enum drift (above); reordered `approve_import_job` to commit
     `queued` *before* publishing, so a consumer can no longer possibly observe a stale status; and
     — the actual transparency fix — `worker/app/consumer.py`'s `_on_message` now wraps the entire
     call to `handle_import_job` (not just the parts it already handled) and marks the job `failed`
     with the exception message on *any* escaping error, so a bug like this can never again leave a
     job silently stuck — worst case, it now shows up as `failed` with a real error message,
     retriable via the same **Approve** button. The stuck job itself was manually marked `failed`
     and re-approved through the normal flow to confirm the fix; it completed successfully.
- **Ingredient/step sub-groups via a plain string prefix, not a schema change** — some recipes
  split their ingredients or steps into labeled sub-groups (e.g. "For the cake:" / "For the
  frosting:"). Modeling that properly would mean a new table (or a nested/JSON structure) for
  ingredient/step groups, which would also break the flat-array `ingredient_index` that
  `recipe_ingredient_links` relies on for nutrition linking. Instead, a sub-group label is just
  another entry in the `ingredients`/`steps` array, prefixed `"### "`
  (`SECTION_HEADER_PREFIX`, defined identically in `api/app/recipe_sections.py`,
  `worker/app/recipe_sections.py`, and `frontend/src/frontoffice/recipeSections.ts` — kept in sync
  by hand, the same cross-service duplication pattern already used for the mirrored SQLAlchemy
  models). Every prompt that produces or preserves these arrays (extraction, translation, reparse)
  is told the convention and asked to keep the label as its own array entry, never folded into a
  neighboring line. The nutrition parser (`nutrition_handlers.handle_nutrition_job`) is told to
  skip these lines too, and — since prompt compliance isn't guaranteed — also checks
  `is_section_header` defensively on every `line_index` it gets back from Claude before creating an
  `Ingredient`/`RecipeIngredientLink` for it, so a label can never accidentally get a nutrition
  estimate even if the model slips up. The frontend renders a matching line as a sub-heading
  instead of a bullet/numbered list item.
- **Reparse: update in place, don't re-import** — `RecipeManager`'s existing "Reparse all
  ingredients" button (see above) only ever refreshes shared nutrition *reference* data; it can't
  fix a recipe whose *extraction* itself was wrong or outdated (e.g. imported before the sub-group
  convention existed, or before some other prompt fix). The obvious alternative — delete and
  re-import — throws away the recipe's id, slug, images, favorites, and sharing status, which is a
  real cost for a recipe someone's already bookmarked or shared with the community. Reparse instead
  re-runs the same fetch → Claude-extract pipeline as a fresh import, but writes the result into
  the *existing* `RecipeTranslation` rows (and re-triggers nutrition enrichment) rather than
  inserting a new `Recipe` — same job-pipeline shape (own `recipe_reparse_jobs` table/queue,
  `processing_status` reports `reparsing`) as every other async operation in this app, so it slots
  into the existing polling UI for free. Slug and images are deliberately left untouched even
  though the title/content can change, since those are the two things most likely to already be
  linked/embedded elsewhere (a slug change would break any existing bookmark to the recipe's URL).
- **Claude cost optimization: clean the HTML, and use a cheaper model for extraction** — a single
  recipe reparse was measured costing ~26¢, and tracing it back showed why: `fetch_page` sent the
  *entire raw page HTML* (up to `max_html_chars`, default 200,000 characters — scripts, styles,
  nav, ads, tracking pixels, and all) to Claude for every extraction, with the model itself
  (`claude-sonnet-5`) used uniformly for every call regardless of how mechanical the task was. Two
  independent fixes, both applied together: (1) `fetch_page` now strips
  `<script>`/`<style>`/`<nav>`/`<footer>`/`<header>`/`<aside>`/`<form>`/`<iframe>`/`<svg>`, HTML
  comments, and noisy attributes (`class`, `style`, `data-*`, `on*`, `aria-*`) via BeautifulSoup
  *before* truncating to `max_html_chars` — cleaning happens first so the character budget is
  spent on recipe content instead of page chrome, and a large `<script>` block can no longer crowd
  out the actual recipe text the way it could before; `<img src>` is preserved since
  `extract_recipe` needs it for photo URLs. (2) The three mechanical, forced-tool-call extraction/
  parsing functions (`extract_recipe`, `parse_recipe_from_text`, `parse_ingredients_for_nutrition`)
  moved from Sonnet to `claude-haiku-4-5` — a much cheaper model well-suited to "extract this into
  the given schema" tasks that don't need open-ended reasoning. `translate_recipe` deliberately
  stays on Sonnet: its input is already small (structured content, not raw HTML) so cost isn't the
  driver there, and pure-translation quality was judged more sensitive to model choice than
  extraction-into-a-fixed-schema is. Verified live: the same recipe reparse that cost ~26¢ before
  this change cost ~3¢ after, and a 5-recipe spot check (4 different source sites plus the
  Instagram text-extraction path, including one recipe with sub-groups) showed no observed
  extraction-quality regression from either change.
- **DeepSeek as an alternate AI provider** — motivated purely by cost: DeepSeek's list pricing
  (`deepseek-v4-flash`/`deepseek-v4-pro`) runs roughly 7-18x cheaper per token than the
  Haiku/Sonnet pair this app already uses, and the ask was to have both available in parallel with
  an admin toggle, not a wholesale replacement — accuracy on this app's actual messy recipe-page
  HTML hadn't been verified yet, so keeping Claude as the default and DeepSeek as an opt-in was the
  only responsible way to ship it. The integration turned out unusually cheap to build: DeepSeek
  publishes its own Anthropic-API-compatible endpoint
  (`https://api.deepseek.com/anthropic`) that speaks the same Messages API wire format as
  `api.anthropic.com`, including forced `tool_choice` (`{"type": "tool", "name": ...}`), which is
  exactly what all four `claude_client.py` functions depend on for structured, schema-shaped
  output. That meant no second SDK, no parallel request-building code path, and no changes at all
  to the four tool-schema dicts — `claude_client._client(provider, api_key)` just constructs the
  same `anthropic.Anthropic` client with a different `base_url` when `provider == "deepseek"`, and
  a small `_PROVIDER_MODELS` table maps each provider onto its own cheap/quality-tier pair
  (`deepseek-v4-flash` for the three extraction-style calls, `deepseek-v4-pro` for
  `translate_recipe` — mirroring the existing Haiku/Sonnet split, see "Claude cost optimization"
  above). The provider lives on `app_settings.preferred_ai_provider`, following the exact same
  admin-settings extension pattern as every other setting (model → schema → router →
  `settings_service` on the API side, mirrored into the worker's copies) — an admin flips it and
  the very next job picks it up, no restart, same as any other setting (see "Admin-editable
  settings" above). `SettingsSnapshot.ai_api_key` resolves which literal key
  (`anthropic_api_key` vs `deepseek_api_key`) a call should use from that one flag, so every
  handler call site passes `(app_settings.preferred_ai_provider, app_settings.ai_api_key)` without
  re-deriving the mapping itself. Two things this design deliberately does *not* do: it never
  relies on DeepSeek's own Claude-model-name auto-mapping (sending `model="claude-opus-5"` and
  letting DeepSeek's endpoint silently substitute its own model) — explicit DeepSeek model IDs are
  used instead, so the model actually in use is never implicit; and it doesn't touch
  `extract_recipe`'s image handling, since the app only ever sends plain text/HTML to the model,
  never image content blocks — one of the compat endpoint's real limitations (no vision/document
  content types) that turned out not to matter here. Not yet done: a real accuracy comparison
  against a handful of live recipe imports — the toggle exists so that can happen without a code
  change, not because DeepSeek's extraction quality on this app's specific messy-HTML input has
  been validated. The first live test against DeepSeek immediately surfaced a real bug: importing
  [chefi.ro's dark-chocolate recipe](https://chefi.ro/reteta-de-ciocolata-neagra-de-casa-fara-zahar-de-ce-ingrediente-ai-nevoie-pentru-un-desert-perfect-80158.html)
  failed with `400 Thinking mode does not support this tool_choice`. DeepSeek's compat endpoint
  runs `deepseek-v4-flash`/`-pro` in thinking mode by default, and unlike real Anthropic (where the
  same forced-`tool_choice` calls have always worked without ever setting a `thinking` param at
  all), DeepSeek's implementation rejects forced tool_choice outright whenever thinking is active —
  every function in `claude_client.py` needs forced tool_choice for guaranteed structured output,
  so the two are fundamentally incompatible for this app's usage. Fixed by a small
  `_thinking_kwargs(provider)` helper that adds `thinking={"type": "disabled"}` to the request only
  when `provider == "deepseek"` — deliberately *not* applied to Claude calls, since they've never
  needed it and there was no reason to risk changing working behavior to fix a DeepSeek-only issue.
  With that fixed, the accuracy comparison actually happened: reparsing 4 of an existing user's
  real imported recipes (lauraadamache.ro, savoriurbane.com, jurnalderetete.md,
  lauralaurentiu.ro) through DeepSeek and checking each result against its live source page in a
  browser, not just diffing against the old Claude version. Two findings, one good and one bad.
  The good one: DeepSeek's factual accuracy held up — on one recipe (savoriurbane.com's basic
  pancake recipe) it was actually *more* accurate than Claude's original extraction, which turned
  out to have silently hallucinated a generic sugar-and-oil batter with no relationship to the real
  page's butter-and-mineral-water recipe, a pre-existing Claude bug nobody had noticed until this
  comparison surfaced it. The bad one: DeepSeek was measurably worse than Claude at following
  `_SECTION_HEADER_INSTRUCTION` — on 2 of 4 recipes it turned a source page's own generic
  "Ingredients"/"Method" heading (labeling the *entire* list, not a real sub-recipe) into a
  `SECTION_HEADER_PREFIX`-marked array entry, and it copied the source page's own literal step
  numbers ("1. ...", "2. ...") straight into step text — a real, visible bug, since the frontend
  numbers steps itself, so a recipe would render "1. 1. Scurgeți...". Fixed by tightening
  `_SECTION_HEADER_INSTRUCTION` with two explicit prohibitions (never mistake a whole-list label
  for a sub-group marker; never carry over the source's own step numbers) rather than adding
  DeepSeek-specific prompt branching — the instruction is shared with Claude's extraction calls,
  and there's no reason Claude couldn't make the same mistake on a differently-formatted page.
  Re-running the same 4 reparses against the tightened prompt: the step-double-numbering bug was
  completely gone, and 3 of 4 recipes came back with no spurious headers at all — including one
  recipe where the fix additionally *restored* an itemized ingredient sub-list (croutons on the
  soup recipe) that DeepSeek had dropped on the first pass, now correctly split under its own
  `### Crutoane` marker on both ingredients and steps. One recipe (the hummus one) still added a
  single residual whole-list-style header on its steps array despite the tightened wording — a
  minor, cosmetic-only imperfection (no content loss, no double-numbering) rather than the
  double-numbering bug the fix specifically targeted, and not yet worth a second prompt-tuning
  pass given the size of the improvement already measured.
- **Bookmark import: parse-then-select, not parse-then-auto-queue** — the ask was specifically a
  two-step flow (see the request that shaped this: upload a bookmark file, see the candidate
  links, pick which ones, *then* import), which is also what made the quota interaction sane:
  `POST /imports/bookmark/parse` is read-only (no `ImportJob` rows, nothing written) and just
  returns candidate links plus the caller's `remaining_quota`, so a user can look before committing
  any of their limited quota to links they don't actually want. Selection is capped client-side at
  `remaining_quota`, but the server re-enforces the same cap on `POST /imports/bookmark` rather
  than trusting the frontend — the real limit-check authority is the same
  `max_imports_per_user`/`imported_recipes_count` pair the single-URL path already uses (see
  "Lifetime import limit" below), just applied to a batch: `_remaining_quota` is
  `_ensure_import_limit_not_reached`'s counterpart, returning `None` for an admin (still exempt)
  instead of raising. A link already imported or already queued is filtered out **before** the
  quota check, not after — otherwise reselecting something you already have would needlessly cost
  a slot of a limit you're not actually about to exceed — and reported back as `skipped_duplicate`
  rather than failing the whole batch over one stale entry (parse-time and confirm-time can drift
  if the user takes a while to pick). Deliberately not built: any AI involvement in bookmark
  parsing itself — `bookmark_parser.py` is a plain BeautifulSoup `<a href>` scan, no Claude/DeepSeek
  call, because the value here is exposing the user's *own* bookmarks for them to choose from, not
  a model guessing which ones are "really" recipes (and see the "Approval gate" entry above for why
  that distinction also mattered for the admin-approval tradeoff). Each selected link becomes an
  ordinary `import_jobs` row (`type=bookmark`, otherwise identical to `type=single`) that runs
  through the exact same worker pipeline — `worker/app/handlers.py`'s only type branch is
  `INSTAGRAM` vs. everything else, so `bookmark` needed zero worker changes to "just work." The one
  real gap this surfaced: `ImportManager`'s own "in progress" list only ever reloaded from its own
  actions (submit/approve/delete) or its own poll loop, and that poll loop only starts once it
  already has an active job in state — so jobs created entirely through `BookmarkImportPanel`
  wouldn't have appeared there until some unrelated click happened to trigger a reload. Fixed by
  giving `ImportManager` the same `reloadTrigger` prop `PendingImportsPanel` already had for the
  identical reason, both now fed from `AccountPage`'s one shared `importTrigger` counter — bumped
  by either component's own `onJobCreated`.
- **Lifetime import limit is a dedicated counter, not a live count of imported recipes** — the
  requirement was specifically that deleting a recipe (or its import request) must never free up a
  user's import quota, so counting current `Recipe` rows (or even current `ImportJob` rows with
  `status=done`) wasn't good enough: both are mutable after the fact — a recipe can be deleted, and
  an `ImportJob` row can be deleted via the existing `DELETE /imports/{id}` (used today to clear a
  failed/pending request). `users.imported_recipes_count` is instead a plain counter, incremented
  exactly once by the worker (`handlers.py::_finish_import`, in the same transaction as the recipe
  insert) on every *successful* import, and never decremented anywhere in the codebase — so no
  delete path, present or future, can accidentally erode it. This is also the one field the worker
  writes on its otherwise strictly-read-only mirror of the `users` table (see "Worker/API code
  sharing" above) — a deliberate, commented exception, since only the worker knows the moment an
  import actually succeeds. The limit itself (`app_settings.max_imports_per_user`, default 30)
  follows the existing admin-editable-settings pattern, and is exposed on the unauthenticated
  `GET /settings/public` endpoint (not secret, same as `backoffice_recipes_page_size`) so the
  Account page can show usage before the visitor even has a token to call anything else with.
  Admins are exempt from the check entirely (`routers/imports.py::_ensure_import_limit_not_reached`
  returns immediately for `is_admin`) — this is meant as a lever on end users, not a constraint on
  the people actually curating the site's content, and the README's future-facing note ("refilling
  this will be a paid upgrade") only makes sense for a cap that applies to customers, not operators.
- **Fixing a real mobile horizontal-scroll bug, reported live on Chrome/Android (Galaxy S23
  Ultra)** — the whole site scrolled sideways on a phone; two independent causes, both in the
  top-level layout (`App.tsx`), so every page was affected:
  1. The header row (brand + nav links + language switcher) was a single `flex` row with no
     wrapping — once the logged-in nav (Recipes/Back office/My account/Log out) plus the language
     switcher didn't fit a phone-width screen, it overflowed past the edge instead of dropping to a
     second line. Fixed with `flex-wrap` on the header row and its nested nav/switcher group.
  2. `<main>`'s `mx-auto` turned out to silently defeat its own responsiveness: per the CSS
     Flexbox spec, auto margins on an item's cross axis opt it *out* of `align-items: stretch`, so
     `<main>` (a flex item of the page's outer `flex-col` container) fell back to shrink-to-fit
     sizing instead of filling the viewport — and shrink-to-fit is floored at the widest
     descendant's min-content width. That descendant was the category-pill nav (see the next
     bullet), whose full unwrapped-row width silently dragged `<main>`, and the entire page, wider
     than the screen. Fixed with an explicit `w-full` on `<main>`, which forces a definite width
     that isn't subject to a descendant's content size. This is a nasty bug precisely because nothing
     about it shows up at typical desktop-testing widths — the shrink-to-fit floor only bites once a
     descendant's min-content genuinely exceeds the viewport, which didn't happen until a real phone
     was used to look at the site.
  <br><br>
  Diagnosis note: the actual dev browser window in this environment wouldn't reliably narrow below
  ~500px (a remote-display constraint, not a app bug), so both issues were confirmed and re-verified
  by rendering the site inside a same-origin `<iframe>` at 320px/390px widths and measuring
  `scrollWidth` vs. the iframe's own width — a same-origin iframe's layout is governed purely by its
  own `width`, independent of the outer browser window, making it a reliable stand-in for real
  device-width testing when the browser chrome itself can't be resized.
- **Category pills wrap instead of scrolling horizontally** — reverses an earlier, deliberate
  choice (see "Frontoffice visual design" above): `CategoryNav` used to be `overflow-x-auto`
  specifically so the pill row would scroll horizontally within its own strip on a narrow screen,
  reasoned at the time to be easier to tap one-handed while cooking. In practice, on a real phone
  this read as a page-layout bug, not a feature — a lone horizontal scrollbar under the page title,
  easy to miss, and (per the bug above) its own min-content width was what dragged the *entire
  page* into unwanted horizontal scroll in the first place, not just the pill strip. Since a
  scrolling row and a page that itself shouldn't scroll horizontally turned out to conflict more
  than the original design anticipated, `CategoryNav` now simply wraps (`flex flex-wrap gap-2`)
  onto as many lines as the category list needs, and the scroll-specific classes (the `-mx-4`/`px-4`
  edge-bleed trick that gave the scrollable strip room to reach the screen edges) were removed
  along with it, since a wrapping row has no need for edge-to-edge scroll room.
- **Incident: the HTML-cleaning cost fix silently deleted lazy-loaded images** — reported live: a
  real import (`simplyrecipes.com/recipes/banana_bread/`) landed with every photo *except* the
  hero image. Root cause: the "Claude cost optimization" HTML cleaning (see above) blanket-strips
  every `data-*` attribute and drops `<noscript>` entirely as page chrome — reasonable defaults for
  cutting tracking/analytics noise, but many recipe sites (this one included) lazy-load images via
  a library like lazysizes.js, where the real photo URL lives in `data-src`/`data-srcset` (or a
  `<noscript><img src="...">` fallback for when JS is disabled) while the actual `src` is empty or
  a tiny placeholder until JS runs — so cleaning was deleting the *only* copy of the URL Claude
  could ever see, silently, with no error anywhere in the pipeline (the import still "succeeded,"
  just with an incomplete `images` list). **Fix:** `_promote_lazy_image_sources` now runs before
  attribute stripping — for any `<img>` with no real `src` (missing or a `data:` placeholder), it
  copies the first URL out of `data-src`/`data-lazy-src`/`data-original`/`data-srcset` (in that
  order) into `src`, without touching an `<img>` that already has a working one; `<noscript>` was
  also removed from the stripped tag list as a second, independent safety net for sites that use
  that pattern instead. Caught by re-cleaning the actual downloaded page in a one-off script, which
  is how the fix was verified before it was ever tested live — not by re-importing and eyeballing
  the result.
- **A real import that turned out to be three separate bugs, found in three passes.** Reported
  live, twice: first, `mancaregatita.ro/blogs/blog/supa-de-rosii` failed with `not_a_recipe` even
  though the page opens and shows a full recipe in a browser; then, after that got fixed, the
  re-imported recipe had no photo. Same underlying `fetch_page`/`_clean_html` code, three distinct
  root causes.
  1. *First theory (wrong, but the fix stuck anyway): JS-rendered content.* Re-running `_clean_html`
     against the real downloaded page showed `<main>` as an essentially empty shell (~1.5KB of
     nav/header chrome, none of it the recipe) — read at the time as "the theme renders the article
     via JavaScript after load, so a plain `httpx` fetch never sees it." Real or not, the page's SEO
     plugin ("AVADA SEO Suite") had already embedded the complete article text — ingredients, numbered
     steps, tips — in a JSON-LD `Article` block's `articleBody`, written for search engines rather
     than a browser DOM. `_extract_json_ld_article_bodies` recovers that text (checked against
     `Article`/`BlogPosting`/`NewsArticle`, the common types such a plugin emits) *before* `<script>`
     tags are stripped as noise, picking the longest match when a page embeds more than one
     near-duplicate block. This fixed the immediate `not_a_recipe` failure and is real, useful
     defense-in-depth for pages that genuinely are JS-only — but it turned out not to be *this*
     page's actual problem.
  2. *Real root cause, found while chasing the missing photo: a stdlib `html.parser` corruption
     bug, not JS rendering at all.* The photo was in the raw HTML the whole time. Parsing the same
     downloaded page with `lxml` instead of `html.parser` recovered the real article body directly
     from the DOM — 5,969 characters of real content where `html.parser` had produced ~1.5KB of
     shell. Traced to a single malformed `<link rel="stylesheet" media="print" onload="...">` deep
     in the page's `<head>` (no `data-*`/noise-attribute issue, no self-closing-slash issue — a
     narrower repro with just that tag in isolation didn't even reproduce it, only the full,
     real 320KB document did) that desynced `html.parser`'s open-tag stack badly enough that
     everything parsed after it — the entire real article, image included — nested inside spurious
     tags that `_clean_html`'s own noise-stripping then `decompose()`'d, along with the corrupted
     wrapper. `html.parser` is stdlib's own documented weak point against real-world malformed
     markup; `lxml` (libxml2-backed) is what BeautifulSoup's own docs recommend for exactly this.
     Switched `BeautifulSoup(html, "html.parser")` to `BeautifulSoup(html, "lxml")` — the one
     other place `_clean_html`'s output shape actually depends on the parser (bare content with no
     explicit `<body>` now gets one synthesized, since lxml follows the HTML5 spec here and
     `html.parser` didn't) needed three test assertions updated to match, not a behavior fix.
  3. *A third, independent bug, only visible once the image tag was reachable at all: a
     "download succeeded" image that's actually a 1×1 placeholder pixel.* The recovered `<img>`'s
     `data-src` wasn't the real photo URL — it was a *template*, pre-filled with a tiny placeholder
     width (`...webp?v=...&width=1`, a "load almost nothing yet" lazy-load trick), with the real
     candidate widths listed in a sibling `data-widths="[100,200,...,1600]"` attribute that the
     page's own JS reads from to pick a size at render time. `_promote_lazy_image_sources` was
     promoting that placeholder URL as-is — a technically successful download (real HTTP 200, real
     JPEG bytes) that `images.process_images`'s failed-download skip could never catch, since
     nothing about it looked like a failure. `_widen_templated_lazy_url` now detects a `width=`
     query param alongside a `data-widths` list and substitutes in the largest available width
     before promotion — the same value the real page would have settled on. A normal (non-
     templated) lazy `src` is left untouched.
  All three verified against the real page and the real pipeline, not synthetic fixtures, across
  both passes: re-cleaned the actual downloaded HTML each time to confirm the fix before touching
  the pipeline, then re-ran the real `handle_import_job` against the real recipe end to end —
  landed with a correct, fully-populated recipe (10 ingredients, 14 steps, 3 tips, both languages)
  and, after fix 3, a real 600×600 JPEG instead of a 286-byte placeholder — confirmed live in the
  browser both times.
- **Sites that 403 the VPS but not local dev: accepted as a known limitation** — same
  `simplyrecipes.com` import, tried twice from production, failed both times with an HTTP `403`
  from the target site — while fetching the identical URL, with the identical `SCRAPE_USER_AGENT`,
  from a dev machine succeeded immediately. That rules out anything about the request shape itself
  and points at the target site's bot-management scoring the *source IP* — production runs from a
  hosting-provider/datacenter IP range, which sites like this commonly flag as suspicious
  regardless of headers, the same class of block already documented above for `allrecipes.com`.
  Considered and explicitly rejected: routing blocked fetches through the existing Playwright path
  (already used for Instagram) as a real-browser fallback — it might pass a *weaker* check, but
  offers no real guarantee against IP-reputation-based blocking specifically (a headless Chromium
  process from the same datacenter IP looks just as suspicious to that layer), while adding
  meaningful latency/complexity to every import that hits it. Decided to leave this as a known,
  accepted limitation instead — some sites will just never be importable from this VPS — rather
  than chase an evasion arms race with uncertain payoff.
- **SPA fallback for direct navigation/refresh in production** — reported live:
  `https://easy2cook.app/account` 404'd on a browser refresh, and the same turned out to be true
  for every client-side route (`/backoffice`, `/login`, `/en/recipes/26-...`, ...), not just that
  one — a route only ever "worked" when reached by clicking a link *inside* the already-loaded
  app (client-side navigation via React Router), never on a direct hit. Root cause: the production
  `frontend` image's final stage is stock `nginx:1.27-alpine` with no custom config, so nginx
  looks for a literal file/directory at the requested path (e.g. `/usr/share/nginx/html/account`)
  and 404s when it isn't there — every route this app has is virtual, resolved client-side by
  React Router after `index.html` loads, so nginx needs to be told to serve `index.html` for
  anything that isn't a real static file. Local dev never showed this: Vite's dev server defaults
  to `appType: "spa"`, which already does this fallback automatically, so the gap only existed in
  the production nginx stage specifically. **Fix:** `frontend/nginx.conf`
  (`try_files $uri $uri/ /index.html;`), copied into the image at
  `/etc/nginx/conf.d/default.conf` in the Dockerfile's `production` stage. Verified by building
  just that stage and curling it directly (bypassing Caddy/Compose entirely): `/account`,
  `/backoffice/settings`, and a made-up recipe path all returned `200` serving `index.html`
  post-fix, while a real static asset (`/assets/index-*.js`) still resolved to the actual file
  with the correct content type — confirming `try_files` matches real files first and only falls
  through to `index.html` when nothing else matches.
- **Manual hack: promoting an imported recipe to public** and **securely accessing the prod
  database from a local GUI client** — both moved to [Debug](#debug), which now collects
  operational/troubleshooting procedures separately from the "why" this section is for.
- **Local backup strategy: Postgres + images only, oldest-survivor-in-range retention, and no
  offsite destination baked in.** Scoped deliberately narrow rather than reaching for a generic
  backup tool: the only durable state this app owns lives in two places — Postgres (everything
  structured: recipes, users, jobs, settings, ...) and the `images_data` volume (recipe photos).
  `rabbitmq_data` was explicitly left out — it only ever holds in-flight job messages, which are
  either already reflected in Postgres (a job's own `status`/`error` row) or safely re-enqueueable;
  backing it up would just be backing up noise. The script deliberately does **not** push anywhere
  off the VPS — the operator already has (or will set up) their own pull mechanism on their own
  schedule, and baking in a specific offsite target (S3 bucket, rclone remote, ...) would mean a
  credential this repo has to manage for a destination that's really the operator's choice, not
  this app's concern.
  <br><br>
  Two real bugs surfaced from testing the script against the actual dev stack rather than just
  reading it — both only found because the deployed version was actually exercised, not just
  code-reviewed. First: the initial draft did `source .env` on the host to get
  `POSTGRES_USER`/`POSTGRES_DB`, which broke immediately — `.env` has unquoted values containing
  spaces and parentheses (`SCRAPE_USER_AGENT=Mozilla/5.0 (X11; Linux x86_64) ...`), which isn't
  valid shell syntax to `source` directly, only to load via `docker compose`'s own `env_file:`
  parser (far more lenient). Fixed by not touching `.env` on the host at all — `docker compose
  exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"'` reads those two vars from the
  `db` container's own environment instead, already populated from `.env` by docker-compose.yml
  when the stack started. The images side follows the same "reuse what's already running"
  approach: `docker compose exec -T api tar czf - -C /data/images .` streams the archive straight
  out of the `api` container, which already has the volume mounted at that exact path — no
  throwaway container, and no need to know the volume's actual Docker-assigned name.
  <br><br>
  Second, and more fundamental: the original retention rule deleted any backup whose age (in
  days) wasn't *exactly* 0, 1, 4, or 8, re-evaluated fresh on every run. That rule was unit-tested
  against a synthetic set of files pre-created at every age from 0 to 10 and looked correct — but
  that test only proves the rule picks the right files out of a *complete* history handed to it
  all at once. It doesn't reflect how the script actually runs: once a day, incrementally, on
  whatever survived the *previous* day's prune. Simulating 10 consecutive daily runs (create
  today's backup, then prune, repeat) showed the real behavior: a file that's 1 day old is kept,
  but the moment it turns 2 days old — the very next run — it's deleted, because 2 isn't in
  `{0,1,4,8}`. Nothing ever gets the chance to survive from 2 days old up to 4, so the "~4 day"
  and "~8 day" backups the retention was supposed to produce never actually existed; only the
  last 2 daily backups ever did. This surfaced not from a code review but from a user asking "how
  does this work" after the script had already been running in production for a day — a question
  worth taking literally enough to trace through, rather than just re-describing the intent.
  <br><br>
  Fixed by keeping the single **oldest** survivor within each target range (age 2–5 for the
  "~4 days ago" slot, age 6–9 for "~8 days ago") instead of matching an exact age. This is what
  makes a backup able to *persist* through the gap ages: once a file claims a range by being the
  oldest thing in it, it keeps winning against younger challengers (which get deleted immediately,
  since they lose the "oldest in range" comparison) every day until it ages out of the range
  entirely — at which point the range goes briefly empty and gets re-seeded by whatever next
  reaches its lower bound. Picking the *newest* survivor, or the one *closest* to the target age,
  were both considered and rejected: newest-in-range reduces to the same "instant eviction" bug
  the exact-match rule had, and closest-to-target has its own failure mode — once a backup becomes
  the incumbent, every younger challenger is by definition *further* from the target age than an
  aging incumbent that already passed through it, so the incumbent would win forever and just keep
  drifting older with no eventual rotation. Verified by simulating 25 consecutive daily runs
  against the actual functions extracted from the deployed script (not a hand-copied
  approximation): the kept set stabilizes at 3–4 files, both older slots rotate to a fresh backup
  every few days instead of freezing on one, and nothing is ever kept past 9 days old.
- **Verification email personalized in the signup language, not live-synced afterward** — the
  original verification email was generic English boilerplate with just a link; a user reported
  receiving a working link with no indication of what the site even was or which account it was
  for. Fix: `users.language` snapshots whichever language the signup form was showing at the
  moment of signup (falling back to `default_language` if that value is missing or not in
  `supported_languages`), and the worker sends the email in that language, with a short "what this
  site is" paragraph. Deliberately **not** kept in sync with the user's browsing language
  afterward (switching the site language in the header doesn't rewrite `users.language`) — there's
  no ongoing relationship between "current UI language" and "language of an email" worth
  maintaining, since an account's emails are all one-off transactional messages (verification,
  password reset), not an inbox someone reads over time. Email copy itself only exists for
  `"en"`/`"ro"` in `worker/app/email_handlers.py`, hardcoded independently of `supported_languages`
  — a third configured language would silently fall back to English until someone adds real copy
  for it, the same tradeoff already made for `LANGUAGE_LABELS` and the frontend's own translation
  dictionaries. The email used to greet the user by username ("Hi, {username}"); the prediction
  above ("that would change if a second account email were added") did come true once
  password-reset emails were added — rather than resolve a name for two different email kinds, the
  greeting was simplified to "Hi," / "Salut!" with no name at all, once username stopped existing
  as something to greet anyone by (see "Removing usernames" below).
- **Removing usernames** — the account model originally had both a `username` (used for login and
  as the JWT subject) and an `email` (used only for verification mail), because the login+password
  pattern was built before self-service signup existed. In practice this meant every returning
  visitor had to remember which of two strings to log in with, and the UI never explained the
  distinction — a real point of confusion, not a hypothetical one. Fix: `email` is now the only
  account identifier — `users.username` was dropped entirely (migration `0033`), the JWT `sub`
  claim is the email, and every place that used to look a user up or display them by username
  (recipe ownership self-checks, the admin Users/Recipes/Failed-Imports pages, `GET /recipes`'s
  admin `owner` filter) now uses the numeric `id` for logic and, where a human-readable label is
  actually needed for an admin's own eyes, the email. Two things had to be handled carefully:
  1. *One pre-existing account had no email.* The admin account seeded directly into the database
     by migration `0018` (before self-service signup existed) predates the requirement that every
     signup collect an email, so it had neither. Backfilled by hand (`UPDATE users SET email = ...
     WHERE username = 'danionescu'`) in both dev and prod *before* deploying migration `0033`,
     which also carries a defensive `UPDATE ... WHERE email IS NULL` safety net (synthesizing a
     `username-id@invalid.local` placeholder) so the same situation on some other environment fails
     loudly with an obviously-fake address instead of blocking the migration outright.
  2. *A recipe/import job's owner is shown to more than just its owner* — the admin Recipes list
     shows "submitted by X" for every recipe, and the admin Failed Imports page shows who ran a
     failed import. Exposing a real email address to *every* API caller (including anonymous
     visitors hitting the public `GET /recipes` feed) the way `owner_username` used to be exposed
     would have been a real privacy regression, not a like-for-like rename. Fix: `RecipeRead`/
     `ImportJobRead` now carry both an always-present `owner_user_id`/`created_by_user_id` (just a
     number, harmless to expose, used for the client-side self/ownership checks that
     `owner_username`/`created_by_username` used to power) and an `owner_email`/`created_by_email`
     that the API nulls out unless the *caller* is an admin — reusing the exact nulling pattern
     `ImportJobRead.error` already established for hiding a raw technical string from a non-admin.
     Notably this also nulls a non-admin's own email back to them on their own job — deliberately
     consistent with the `error` precedent rather than carving out a "but it's mine" exception,
     since the point is "only an admin needs to see an email here," not "only strangers shouldn't."
- **Forgot password: same generic response whether or not the email exists** —
  `POST /auth/forgot-password` never distinguishes "sent a reset link" from "no account with that
  email" in its response; both return the identical detail string, and only a real match actually
  gets a token + email. Telling a caller outright that an email isn't registered would turn the
  endpoint into an account-enumeration oracle — trivial to script against a list of candidate
  addresses. The real distinction (did an email actually go out) is something only the account
  owner can observe, by checking their own inbox, which is exactly where it belongs.
- **Sign in with Google: three scoped design choices, made explicitly before building it.**
  1. *A random, unusable `password_hash` instead of a nullable column.* A Google-only account has
     no password to check, but making `users.password_hash` nullable would have meant threading a
     "does this account even have a password?" check through login, `PATCH /users/me/password`,
     and anywhere else that assumes one exists. Instead, account creation (and claiming an
     unverified row) sets `password_hash` to a real bcrypt hash of an unguessable random value —
     every existing password code path stays untouched, since checking a password against it
     simply always fails, exactly like a wrong password would. It also has a nice emergent
     property for free: a Google-only user who later runs "forgot password" gets a real, usable
     password bolted onto their account, with zero extra code — that flow already just overwrites
     `password_hash` unconditionally.
  2. *Proven Google ownership claims an unverified password account.* If someone already started
     (but never confirmed) a password signup with the same email — possibly not even the same
     person — a matching Google sign-in verifies it, links it, and invalidates whatever password
     was on it. This was a deliberate call, not the only reasonable one (the alternative was
     blocking the Google sign-in as a conflict) — but an unconfirmed password account is, by
     definition, unproven; Google having just verified that same mailbox is stronger evidence of
     ownership than a password nobody ever confirmed, and nothing of value could have been stored
     under an account that was never usable in the first place.
  3. *Terms acceptance is deferred to a second request, not blocked up front.* The Google button
     itself stays a genuine one-click action for a *returning* user — the common case — rather
     than gating every click behind an overlay regardless of whether an account already exists.
     Only when `POST /auth/google` determines it's actually about to create a brand-new account
     does it 400 asking for `terms_accepted`; the frontend shows the same `TermsOverlay` component
     manual signup already uses, then resubmits the identical ID token (valid for about an hour,
     comfortably longer than reading the terms takes) with `terms_accepted: true`. Nothing is
     written to the database on the first, terms-less call.
  No client secret is stored anywhere — `google_client_id` (admin-editable, not secret, same
  `GET /settings/public` exposure as `turnstile_site_key`) is all either side needs, since the ID
  token's signature is verified against Google's own published public keys
  (`google.oauth2.id_token.verify_oauth2_token`) rather than a server-to-server code exchange.
- **Blank recipes from a dead source URL.** A real bug report: a stale import URL now 302-redirects
  to an unrelated page (its original post was gone, and the site bounced visitors to the owner's
  bare Instagram profile instead), and the import pipeline dutifully scraped that unrelated page,
  called it a recipe, and saved an empty-but-`APPROVED` recipe with no title, ingredients, or steps.
  Root cause: `claude_client.extract_recipe` calls the Anthropic API with a *forced* `tool_choice`
  (`{"type": "tool", "name": "extracted_recipe"}`) so the response is always a parseable tool call —
  but that also means Claude has no way to say "there's no recipe on this page," so a page with no
  recipe content just comes back as a tool call with every field blank, and nothing downstream had
  ever checked for that. The fix is a content check, not a smarter prompt: both
  `handlers._finish_import` (fresh imports) and `reparse_handlers._update_translations_in_place`
  (workflow #7's re-scrape-in-place) now reject the extraction — via a shared
  `NotARecipeError`/`_is_blank_translation` helper in `worker/app/handlers.py` — when *every*
  returned translation has no title and no ingredients and no steps, rather than trusting a
  structurally-valid-but-empty response. Import failure gets its own `error_kind = not_a_recipe`
  (a new value alongside `disallowed`/`technical`, see [Data Model](#data-model-sketch)) so the
  account and admin UIs can show "this page doesn't seem to contain a recipe" instead of the
  generic "an admin will take a look" message, which would have been actively misleading here since
  no admin action can fix a dead source URL. Reparse has no `error_kind` column to set — it fails
  the job and, more importantly, leaves the existing recipe's translations completely untouched,
  which is arguably the more important half of the fix: without this guard, reparsing a live,
  correct recipe against a since-broken source URL would have silently wiped out real, already-
  published content. A translation with only *some* blank fields (e.g. no tips, or a thin
  ingredient list) is left alone in both paths — that's a legitimately sparse recipe, not a dead
  page, and forced-tool-use still returns real content for whatever the page actually had.
- **Superadmin Users page: three scoped design choices, made explicitly before building it.**
  1. *"Last used" is login-stamp-only, not a full activity log.* `get_current_user` does read the
     `User` row on every authenticated request now (see "5-day login sessions" above), but that's a
     read, not a write — there's still no session row to update on every call. Stamping
     `last_login_at` on every authenticated request would mean a DB *write* per request just to
     power one admin-facing column; stamping it once per `POST /auth/login` is a proxy for "last
     used," not a precise one, but costs one write at one call site. Revisit only if "last used"
     needs to mean "used the app recently," not "logged in recently."
  2. *The per-user recipe list reuses `GET /recipes`'s existing `owner` filter* (extended to accept
     an explicit user id for an admin, not just `"me"`) *instead of a new endpoint.* The
     pagination/`X-Total-Count`/serialization machinery already existed and already had a working
     frontend `Pagination` component (extracted from `RecipeManager` for this, see [Project
     Structure](#project-structure)) — a parallel `GET /users/{id}/recipes` endpoint would have
     duplicated all of that for no real benefit.
  3. *The expanded list is read-only by design*, not just by omission — approve/delete/share stay
     exclusively in `RecipeManager`. Two surfaces that can both mutate recipe state would mean two
     places to keep in sync (and two places a bug could diverge). If this page later needs
     moderation actions, the honest fix is teaching `RecipeManager` an owner filter of its own, not
     duplicating action buttons here.
  Two owned/shared recipe counts per user are computed via correlated scalar subqueries rather than
  a `JOIN` + `GROUP BY` with a `FILTER`-clause aggregate — `FILTER` support depends on the SQLite
  version bundled with whatever Python runs the test suite, while `Postgres` (production) always
  supports it; scalar subqueries work identically on both without a version-dependent surprise.
- **Owner-editable category: a new narrow endpoint, not opening up the existing full edit.**
  `PUT /recipes/{id}` (title/description/ingredients/steps/tips/images/category) has been
  route-level `require_admin`-only since it was built — a non-admin owner has never been able to
  edit any field of their own recipe through it, category included, despite the
  [Core Workflows](#core-workflows) text once implying otherwise (fixed alongside this change).
  Rather than relaxing that endpoint's admin check to "owner or admin" wholesale — which would also
  hand a non-admin translation-sync-triggering title/description/ingredient edits, a materially
  bigger surface than what was asked for — a new `PATCH /recipes/{id}/category` was added instead,
  mirroring the existing `PATCH /recipes/{id}/share`'s owner-or-admin check exactly. Deliberately
  **not** restricted to imported recipes only, even though that was the motivating case (an
  import's category is picked before the page is even fetched, so it's often wrong): a
  manually-added recipe's owner already picks its category at creation time, and there was no
  found reason to let them fix an import's category but not their own hand-authored one. If a
  broader self-service edit surface is wanted later, the honest fix is auditing `PUT`'s owner case
  deliberately (a translation-sync job triggered by a non-admin edit needs the same review-on-share
  care already applied elsewhere), not quietly bolting more fields onto this endpoint.
- **Post-import review panel: two independent flags instead of one, a real user reported the
  underlying gap first.** The trigger was a plain product complaint: after a successful import the
  recipe just disappeared into the "My recipes" grid with no confirmation, and (for an Instagram
  import specifically) no chance to notice that the preview photo can still have Instagram's own
  play-button icon baked directly into the pixels — already investigated and deliberately deferred
  as a real-frame-extraction/inpainting problem in `TODO.MD`, so the fix here is a warning plus an
  Edit link, not automatic image repair. Two separate nullable timestamp columns were used rather
  than one shared "acknowledged" concept, because they track genuinely different things owned by
  different tables: `recipes.import_reviewed_at` is the owner's acknowledgment of a *result*
  (something now exists in their library), while `import_jobs.dismissed_at` is the owner's
  acknowledgment of a *problem* (nothing was created). Collapsing them would have meant inventing a
  fake recipe row for every failure just to have somewhere to hang a flag. `import_jobs.dismissed_at`
  is deliberately **never** consulted by the new admin `/backoffice/failed-imports` page — the
  requirement was explicit ("he needs to be ensured that an admin will take a look"), so an owner
  clearing their own notification must not be able to make the admin's copy of the failure vanish
  too; the two views are backed by the same rows but filtered independently.
  `import_jobs.error_kind` exists for the same reason `RecipeRead`/`ImportJobRead` already gate
  other fields by caller: the raw `error` string (`"unexpected error: <repr of some exception>"`)
  is a debugging aid written for an admin, not customer-facing copy, so a non-admin — including the
  job's own owner — now only ever receives the categorized kind and never the raw text, with the
  frontend picking one of exactly two canned messages. This closes the gap the "Owner-editable
  category" decision above deliberately left open: `PUT /recipes/{id}` is now owner-or-admin (with
  a `status`-change guard, since status is what actually gates public visibility, not something a
  private edit should touch), because it was audited deliberately this time — a non-admin's edit to
  their own already-private recipe re-triggers the same `translation_sync_jobs`/nutrition
  re-enrichment pipeline an admin's edit already does, and neither changes who can see the recipe,
  so the review-on-share concern that blocked the wholesale relax back then doesn't apply here.
  The migration backfills `import_reviewed_at = added_at` for every pre-existing import specifically
  so shipping this doesn't retroactively flood every account's review panel with years of old
  imports; `error_kind` is left `NULL` on old failed rows rather than reconstructed by
  pattern-matching their stored `error` text, since a wrong guess there is worse than an honest
  `NULL` (which the frontend already treats as the safe `technical` default).
- **Extraction `max_tokens` was too low for a long, multi-language recipe — diagnosed from a real
  `error_kind=technical` failure the new review panel above made visible for the first time.** A
  real import (`savoriurbane.com/mancare-de-vinete-cu-pui-rosii-usturoi-ardei-si-naut-reteta-turceasca`)
  failed with the generic `"Claude returned no translations"` message. Reproduced the exact call
  directly against the real Anthropic API (same cleaned HTML, same tool schema) rather than
  guessing: `response.stop_reason` was `"max_tokens"`, `usage.output_tokens` was exactly `4096` —
  the old ceiling — and the returned tool-use `input` had only an `images` key; `translations` was
  missing entirely, not just short. The schema's declared property order (`images` before
  `translations`) meant Claude finished the image list first and then ran out of output budget
  before writing a single translation, for a recipe long enough (24 images, ~26 steps once
  extracted) that both a `ro` and an `en` translation didn't fit in 4096 output tokens. Re-running
  the identical call with `max_tokens=8192` completed cleanly (`stop_reason: "tool_use"`) using
  only 4563 of that budget — real headroom, not a coincidence — so this wasn't a pathological page,
  just an underestimated ceiling. The fix applies the same higher `max_tokens` to
  `extract_recipe`, `parse_recipe_from_text`, and `translate_recipe` — the three calls that share
  this exact `translations`-array-per-language output shape — via one named constant
  (`_TRANSLATIONS_MAX_TOKENS` in `claude_client.py`) rather than three independent magic numbers;
  `parse_ingredients_for_nutrition` was deliberately left alone, since its output is bounded by
  ingredient-line count rather than full recipe prose and has a structurally different (and much
  smaller) risk profile. Retried the real failed job through the actual UI after the fix (not just
  a script) and watched it succeed and appear in the review panel on its own — no reload, per the
  hand-off fixed just above this decision.
- **Post-import review panel, part 2: an admin's own Account page was leaking every user's
  failures, and admin had no real way to mark one handled.** Both gaps were found the same way as
  everything else in this feature so far: an admin actually using the page, not a spec review.
  `GET /imports` returns every job for an admin caller by design — that's exactly what backoffice
  moderation (`ImportManager`'s "In progress" list, and the dedicated Failed Imports page) needs.
  But `PendingImportsPanel`'s failed-jobs card reuses that same unfiltered fetch on the *Account*
  page, which is a personal review widget, not a moderation surface — so an admin looking at their
  own account saw every other user's failures mixed into "Import problems," alongside their own
  private "Recently imported" cards. Fixed by deriving a `myJobs` list scoped to
  `created_by_user_id === user?.id` before rendering (and before deciding whether to poll)
  — cross-user visibility now only ever happens on the Failed Imports page, where it belongs. The
  second gap was subtler: an admin technically *could* already click "OK" on someone else's failed
  job from their own Account page (the dismiss endpoint has always been owner-or-admin), and it
  wouldn't error — but that sets `dismissed_at`, the *owner's* signal, and the dedicated Failed
  Imports page deliberately ignores that column so an owner's dismissal can never erase the admin's
  record (see the original decision above). So the one control an admin could reach did nothing
  useful for them, silently. Rather than repurpose `dismissed_at` for a second meaning, added a
  fully independent `admin_reviewed_at` column and a `POST /imports/{id}/mark-reviewed` endpoint
  (admin-only, 400 unless the job is `failed`) — same reasoning as keeping `import_reviewed_at` and
  `dismissed_at` separate in the original design: two different actors tracking "have I dealt with
  this" must never be able to silently clear it for each other. The Failed Imports page's default
  list now excludes reviewed jobs (`GET /imports?admin_reviewed=false`) rather than showing an
  ever-growing history with no way to file anything away.
- **Splitting Import out of the account page.** A user request, not a bug: the account page had
  grown into three unrelated things stacked in one place — profile/password, a favorites list, and
  the actual work surface (manual add, URL/bookmark import, "my recipes"). Import got its own page
  at `/import`, reached via a header nav link (symmetric with `/account`) and a new "Add or import
  recipes" button on the recipes page itself — the button matters more than the nav link in
  practice, since it puts the entry point where someone already is (browsing) rather than requiring
  a detour through account settings first. `AccountPage` shrank to just profile + password; the
  moved section (`RecipeList`, previously a private helper inside `AccountPage.tsx`) became its own
  component so both the new `ImportPage` and any future consumer can reuse it. Every internal
  "back to account" link that actually meant "back to my recipes" (`RecipeEditPage`'s error/cancel/
  save-redirect, `RecipeSubmitForm`'s post-submit link) now points at `/import` instead — these
  were found by grepping for `"/account"` after the move, not by guessing, since a stale link here
  fails silently (navigates somewhere that still exists, just not where the user came from).
  <br><br>
  Favorites didn't just move — it changed shape, and that took a real design decision, not just a
  cut-and-paste: a list buried in account settings only reflects a moment already decided (you
  favorited it, now here it sits), while the same data as a **filter on the recipes page** stays
  useful while you're actually still browsing — narrow to favorites, then narrow further by
  category, without leaving the page you're already on. That's why it's a toggle pill next to the
  category pills (`CategoryNav`, given its own rose color family so it reads as a different *kind*
  of filter at a glance, not just another category) rather than a page of its own, and why it's
  combinable with a category rather than a third mutually-exclusive option — "favorited desserts"
  is a real, useful question a purely either/or filter couldn't answer. The API grew a matching
  `GET /recipes?favorites_only=true`, reusing every bit of existing pagination/visibility plumbing
  (`_visibility_clause`, the same exclusion applied to `GET /users/me/favorites`) rather than
  inventing a parallel endpoint — `GET /users/me/favorites` itself is unchanged and still exists,
  just unused by the frontend now, kept rather than removed since nothing forces the choice and a
  future admin/API consumer might still want the simple unpaginated form. One real UX consequence
  of turning favorites into a *filter*: it necessarily flattens the recipes page's usual My
  recipes/From-the-community split into one plain list while active, since a favorite can be either
  kind of recipe — reusing that split would have meant showing (often empty) section headers for a
  view that's already been narrowed down by the user's own choice.
- **Recipe structured data: filling in what was free, leaving out what would mean fabricating
  data.** Google Search Console flagged 5 optional fields missing from the `Recipe` JSON-LD
  (`RecipeDetailView.tsx`): `nutrition`, `recipeCuisine`, `cookTime`, `aggregateRating`, `video` —
  all listed as non-critical, meaning the rich-result eligibility itself wasn't at stake, just
  richer search snippets. They split into two very different categories once actually checked
  against what data the app has:
  1. *`nutrition` (and `recipeYield`, not even asked for) needed no new data at all.* Both public
     recipe-detail routes already fetch `GET /recipes/{id}/nutrition` unconditionally for the
     on-page `NutritionPanel`, so `per_serving`/`estimated_servings` were sitting unused right next
     to the JSON-LD `<script>` the whole time. Added as `NutritionInformation` (calories/protein/
     carbohydrate/sugar/fat, matching schema.org's expected `"270 calories"`/`"9 g"` string format)
     and `recipeYield`, both gated on nutrition enrichment actually being `done` — nothing invented
     for a recipe still mid-enrichment or one CalorieNinjas/Claude never resolved.
  2. *`recipeCuisine` and `cookTime`/`prepTime` have no backing data anywhere* — not on the
     `Recipe` model, not in the import-extraction prompt, not on the manual-add form. Adding them
     for real would mean a schema migration, a Claude extraction-prompt change (and every existing
     recipe re-parsed or left blank), and new form fields — a real feature, not a JSON-LD tweak, so
     deliberately left out of this pass rather than guessed at (a category name like "Desserts" is
     a course, not a cuisine — mapping one onto the other would just be a second wrong field).
  3. *`aggregateRating` and `video` were left out on purpose, not as an oversight.* Neither a
     ratings/reviews feature nor recipe video exists anywhere in the app — fabricating either
     (a made-up rating, a non-existent video URL) is exactly the kind of manipulative structured
     data Google's own guidelines penalize, up to losing rich-result eligibility entirely for the
     whole site. These stay absent until the underlying feature (real user ratings, real hosted
     video) actually exists to back them.
  Verified live against a real enriched recipe (`docker compose`'s dev stack, not a fixture):
  loaded `/en/recipes/31-sweet-potato-cakes` in the browser and read the rendered `<script
  type="application/ld+json">` back out via `document.querySelector`, confirming `recipeYield: "4"`
  and a full `NutritionInformation` block matching `GET /recipes/31/nutrition`'s real
  `per_serving` figures.
- **Letting a regular user delete their own recipe.** `DELETE /recipes/{id}` was the one recipe
  mutation still gated `require_admin` outright, rather than the owner-or-admin pattern every other
  one already follows (`PATCH .../category`, `PATCH .../share`, `PUT /recipes/{id}`, `POST
  .../acknowledge-import`) — not a deliberate restriction, just the one endpoint nobody had gotten
  around to relaxing once recipe ownership became a real per-user concept. A user asked for it
  directly: a delete button next to Edit on the Import page's "My recipes" list, behind the same
  confirmation flow the backoffice already uses. Reused rather than rebuilt: `useConfirm`'s
  `ConfirmDialog` (already an "OK, this is destructive" pattern shared by RecipeManager's own
  delete and reparse buttons) and the existing `t.recipeManager.delete`/`confirmDelete` translation
  strings — the message ("Delete this recipe? This can't be undone.") reads exactly the same
  whether the button is reached from the backoffice or from a regular user's own Import page,
  because it's the literal same component and copy, not a lookalike. `RecipeList` (shared between
  the Import page's submissions grid and, structurally, wherever else it's reused) gained an
  optional `onDelete` prop following the same "presence of the callback controls whether the
  control renders" convention `onToggleShare` already used, rather than a separate boolean flag.
  <br><br>
  Reported live almost immediately after: importing a URL, deleting the resulting recipe, then
  trying to import the exact same URL again permanently 409'd with "This URL is already in the
  import queue" — false; nothing was queued or imported any more, the recipe was gone. Root cause:
  `POST /imports`'s duplicate-URL guard (`_ensure_not_duplicate`) checks for *any* `ImportJob` row
  matching the URL and creator, with no awareness of whether the recipe that job produced still
  exists — deleting the recipe was never taught to clean up the job record that led to it, so the
  guard kept tripping forever on a job whose only trace left in the system was itself. Regular
  users deleting their own imports made this newly reachable, but the same gap existed for an
  admin doing the same thing — this was latent before, not introduced by the delete feature. Fixed
  in `delete_recipe` itself: when the recipe being deleted has a `source_url`, every `ImportJob`
  row matching that exact `source` **and** the recipe's own `owner_user_id` (not necessarily the
  caller's id — an admin deleting someone else's import must free up *that owner's* URL, not their
  own) is deleted in the same transaction, before the recipe itself. Verified the test actually
  catches the regression, not just documents the fix: reverted the `recipes.py` change with the new
  test still in place and confirmed it fails with the exact same 409 the user hit, then restored
  the fix and confirmed it passes — and separately confirmed live via `curl` against the running
  dev API with a real JWT: 409 while the recipe exists, a real `204` delete, then a clean `201` on
  the identical URL resubmitted right after.
- **Importing a Google AMP-viewer link.** A user-reported URL
  (`google.com/amp/s/www.gustos.ro/amp/...`) failed to import. Not JS rendering, not a dead page —
  Google's own AMP-viewer, when the target no longer has a live AMP page, doesn't 3xx-redirect all
  the way to the real article; it lands on a Google-served "click through to continue" interstitial
  instead (`google.com/url?q=<real-url>&...`), a genuine `200 OK` with real HTML, so `httpx`'s
  `follow_redirects=True` has nothing left to follow — `fetch_page` was handing Claude that notice
  page instead of the recipe. Fixed by recognizing the landed-on notice page
  (`_resolve_google_redirect_notice`) and reading the real destination straight out of its own
  URL's `q=` param — deliberately *not* parsed out of the interstitial's HTML text, which is
  locale-dependent ("Notă de redirecționare" in Romanian, "Redirect Notice" in English, etc.); the
  URL shape is the one part of this that's stable across locales. `fetch_page` recurses into itself
  once resolved (capped at 3 hops, defensively — not a scenario expected in practice), which gets a
  fresh robots.txt + rate-limit check for the real target's domain for free, the same as any other
  fetch — and changed its return type from `str` to `(final_url, html)` so callers needing to
  resolve a relative URL (image `src` in particular) join against the page actually fetched, not
  whatever the requester originally pasted; `handlers.py` also now stores that resolved URL as the
  recipe's own `source_url`, so "View original recipe" points at the real article instead of
  back at Google's dead-end notice page.
  <br><br>
  A second, unrelated bug surfaced while fixing the first: the very first request (to
  `google.com/amp/s/...` itself) came back `disallowed`, tracing to a genuine limitation in
  Python's stdlib `urllib.robotparser` — confirmed live, it mis-parses Google's real robots.txt
  badly enough to disallow even a path Google's own file explicitly `Allow`s (`/search/about`),
  apparently from not correctly grouping multiple `User-agent:` lines that share one rule block
  (a real pattern in Google's file). Rather than swap robots.txt parsers for every site over one
  domain's quirk — a much larger, riskier change with no evidence any other scraped site is
  affected — this is sidestepped narrowly: an AMP-viewer or `/url` redirect link isn't a page to
  scrape in the first place, it's a redirect mechanism, the same as an ordinary HTTP 3xx, which
  this codebase already doesn't apply a fresh robots.txt check to per hop. `_is_google_redirect_url`
  recognizes that narrow shape (Google host **and** `/url` or `/amp/*` path) and skips the
  robots.txt permission check for just that one hop — still rate-limited, and the real target's own
  domain still gets a full, fresh robots.txt + rate-limit check once resolved, so nothing about
  real content-scraping ethics is bypassed, only the mechanical hop through Google's own redirect
  page. Verified against the real URL end to end, not a synthetic fixture: `docker compose exec
  worker python`, confirmed the resolved `source_url` pointed at the real, live `gustos.ro` article
  (not Google), a real photo downloaded (not a broken link), and both language translations landed
  correctly — then confirmed in the browser that the recipe rendered with a working "View original
  recipe" link.
- **Internal links must agree with the declared canonical, or Google overrides it.** Google Search
  Console flagged `https://easy2cook.app/ro` as "Duplicate, Google chose different canonical than
  user": the page's own `useSeoMeta` call already declared a correct, self-referencing canonical
  (`/ro`), so the mismatch wasn't a missing tag — it was the site's own internal link graph voting
  against it. This app has no SSR, so every route's raw `index.html` is byte-identical (no
  route-specific canonical exists until client JS runs); Google leans more heavily on other signals
  — chiefly internal links — when a site's raw HTML can't distinguish pages, and the header logo
  (`<Link to="/">`, rendered on literally every page) plus the "Recipes" nav link and several
  in-page CTAs (`<Link to="/recipes">`) were all pointing at the bare, unprefixed routes instead of
  the language-prefixed ones actually listed in `sitemap.xml` — the single largest internal-linking
  signal on the whole site was reinforcing exactly the URL we didn't want indexed. Fixed by pointing
  every one of those links at `/${language}` / `/${language}/recipes` instead (same target content,
  since `/` and `/{lang}` both render through `HomeRoute`), and by giving `RecipeBrowser` (rendered
  at both `/recipes` and `/{lang}/recipes`) the self-referencing canonical + hreflang alternates it
  was missing entirely — it had no `canonical` in its `useSeoMeta` call before this, so navigating
  there after visiting another page didn't just fail to help, it actively stripped any previously
  set canonical tag from the DOM. `LandingPage` also gained `hreflangAlternates` matching what
  `sitemap.xml` already declares for the home entries, so the language variants are unambiguously
  signaled as alternates rather than left for Google to infer from content similarity alone. The
  unprefixed routes themselves are deliberately kept working (see `RecipeDetail`'s own comment) —
  only which URL the site *points at itself* changed, not what still resolves.
- **Recipe search: `pg_trgm` over `tsvector`, title-only, AND-substring, diacritic-insensitive,
  client-side on the Import page.** Chose Postgres trigram similarity (`pg_trgm`, migration `0036`)
  over native full-text search (`tsvector`/`to_tsquery`) because `recipe_translations.language`
  varies row-to-row (`ro` or `en`) and `tsvector` needs a dictionary/config choice per row for
  stemming to work correctly — trigram substring matching (`ILIKE '%word%'` against a GIN index)
  needs none of that, and "type a few letters, see the list narrow" reads as a plain substring
  filter, not a ranked search engine, so prefix-only `tsquery` matching would actually have been a
  worse fit (it wouldn't match "choc" inside "Hot**choc**olate"). Scoped to title only, not
  description/ingredients — ingredients are a JSON array, not indexable the same simple way, and
  title covers the common case; extending scope later is an additive migration, not a rework.
  Multi-word queries AND every word as its own substring check (any order) rather than requiring an
  exact phrase, so "chicken soup" also matches "Soup with Chicken" — the more forgiving choice for
  a filter box, at the cost of being slightly less precise than an exact-phrase match. Both the
  title and the query are also normalized through `f_unaccent` (migration `0036`'s `IMMUTABLE`
  wrapper around the Postgres `unaccent` extension) before comparing, so a search is
  diacritic-insensitive in both directions — "briose" matches "Brioșe", and a query typed *with*
  diacritics still matches a title that has none — since real recipe titles in this app are
  inconsistent about diacritics depending on the source site, and requiring an exact accent match
  would silently miss recipes a user can plainly see the word in. `unaccent()` itself is only
  `STABLE`, not `IMMUTABLE` (it resolves its dictionary via `search_path` at call time), so it
  can't be used directly in an index expression — the wrapper pins it to the `unaccent` dictionary
  by name, making it deterministic and safe to index on; the same wrapper is called again at query
  time (`routers/recipes.py`'s `_unaccent_lower`) so both sides of the comparison are normalized
  identically. Postgres tests run against SQLite, which has no `unaccent()`, so `conftest.py`
  registers a Python equivalent (`unicodedata.normalize("NFKD", ...)`, stripping combining marks)
  as a custom SQLite function of the same name, keeping the fast unit-test suite exercising the
  same behavior without a real Postgres dependency. The Import page's "My recipes" list
  (`GET /users/me/submissions`) was already unpaginated — it loads everything up front — so its
  search filters client-side (`ui/searchMatch.ts`, the same AND-substring logic re-implemented in
  TypeScript, including its own diacritic fold via `String.prototype.normalize("NFKD")` + stripping
  the Unicode combining-marks block, no library needed) rather than adding a `search` param to an
  endpoint that has never taken any query params at all; the front office and back office both
  already go through the paginated `GET /recipes`, so they search server-side via the new `search`
  param there instead, composing with whatever other filter (category, Favorites) is already
  active exactly like those filters already compose with each other.
- **Recipe sharing: open/multi-use link, images physically duplicated, no forced copy-or-view
  choice, and a StrictMode bug the redirect flow surfaced.** `recipe_shares` links are open (anyone
  who has the token can use it) and multi-use (any number of different people can each
  independently view or copy it) rather than tied to one recipient's email or consumed on first
  use — simpler to build (no claim-locking, no email collection up front), and matches how link
  sharing already works everywhere else (Google Docs, Notion). The trade-off: a forwarded link
  works for whoever it's forwarded to, same as any other link-sharing model. Once authenticated,
  the recipient sees the full recipe *and* a "Copy to my recipes" button together, not a forced
  one-time fork between "view" or "copy" — a forced choice made before they've even seen what
  they're getting is the less friendly option, and nothing is lost by letting them decide anytime
  before the link expires. Copying **physically duplicates the recipe's image files**
  (`images.py`'s `copy_images`, new filenames) rather than pointing the copy at the original's same
  URLs — every other part of this codebase assumes one recipe owns its image files outright
  (`delete_recipe` unconditionally deletes every file in `recipe.images`), and a copy sharing the
  original's files would silently break the recipient's photos the moment the sender deleted their
  own recipe. Translations and `RecipeIngredientLink` rows are duplicated too, so the recipient's
  copy has full nutrition data immediately, no re-enrichment wait. The trickiest part wasn't the
  data model, it was getting a not-yet-authenticated visitor back to the exact share page after
  finishing auth: manual signup requires an email-verify hop through two other pages
  (signup → verify → login) before the visitor is actually logged in, so a query param can't
  survive the chain — a `cookbook-pending-share` localStorage key does instead (`sharing/
  pendingShare.ts`), read back once auth state flips true. The first version of that redirect lived
  in a separate `App()`-level `useEffect` and raced the `/login` route's own `<Navigate to="/">`;
  it was live-verified working, then broke on the very next live run, which is what exposed a real
  bug: under React's `<StrictMode>` (dev-only, `main.tsx`), effects run mount→cleanup→mount, and
  that effect wasn't idempotent — its second invocation re-read the pending token from localStorage
  *after* the first invocation had already cleared it, saw nothing, and silently redirected home,
  undoing the first (correct) navigation. Fixed by moving the decision into the route itself
  (`PostAuthRedirect`, App.tsx) and computing the redirect target exactly once via a lazy
  `useState` initializer (a pure read, safe to call twice) instead of re-deriving it inside the
  effect on every invocation — see `App.test.tsx`, which renders under `<StrictMode>` specifically
  to keep this class of bug caught. Sender's email is withheld from the pre-auth teaser (shown only
  once the visitor is authenticated) since the link is open — an unintended holder of a forwarded
  link shouldn't learn who sent it before they've even signed in.

  A follow-up request unified this with community sharing (`Recipe.is_shared` +
  `status=approved`) in the same dialog, rather than keeping them as two separately-triggered
  features: a recipe that's already public already has a permanent URL nobody needs an account to
  view, so generating a *second*, expiring, sign-up-walled link for it would be strictly worse —
  `ShareRecipeDialog` checks `recipe.status === "approved" && recipe.is_shared` (the frontend
  mirror of `_is_public`) and, when true, shows/copies that existing URL directly instead of
  calling `POST /recipes/{id}/shares` at all. No backend change was needed for that branch — it's
  pure UI, reusing the same URL `PublicRecipeDetail`/the sitemap already serve. This also settled
  where the entry point belongs: since a public recipe's "send" is just copying a URL (no
  privileged action), the icon shows unconditionally on every recipe card and detail page,
  including to a logged-out visitor viewing a public recipe — there's nothing to gate.

## License

Cookbook is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0).

Because this is self-hosted, network-facing software, AGPL was chosen over MIT/Apache-2.0/GPL
specifically to close the "SaaS loophole" plain GPL leaves open: under GPL, someone could take a
modified copy of Cookbook, run it as a paid hosted service, and never publish their changes, since
GPL's copyleft only triggers on *distributing* the software, not on running it as a network
service. AGPL adds that trigger — anyone who runs a modified version of Cookbook and lets others
use it over a network must also make that version's source available to those users.

Copyright (C) 2026 Dan Ionescu.

## Original Spec

The paragraphs below are the original project brief this README was generated from, kept verbatim
for reference:

> I want to build a recipie cookbook website.
>
> This site should contain a one page app frontoffice / backoffice in a popular javascript
> framework.
>
> The It should have a menu with categories: deserts, main courses etc, a recipie page.
> The recipie page should look smth like:
> https://www.allrecipes.com/shredded-zucchini-casserole-recipe-11747790
>
> The backoffice should have a simple user/password login. The recipies shoud be in a SQL
> database. One should be able to do CRUD for the categories, and recipies.
> One feature should be the scraping of another recipies pages. One by one or by a page list.
> When dooing in the scraping mode, the system should parse the desired page/pages one by one
> using a system with something like python workers under rabbit MQ and should fill translate the
> recipies into the site language, clean the recipie of commercials and useless information about
> anything other then usefull images, descriptions, ingredients and tips.
> Also the system should be able to parse a html conaining a bookmark list, identify the recipies
> and get them through processing.
> The part of the html bookmark parsing and also the summarising the recipie/ translation
> accomodation it should be done with Claude api
> The recipie should be inserted into the database into the site language, along with the adding
> date and the images that should be copied locally. After the import the recipie should be
> available in the administration area (backoffice page) as unapproved and wait for the admin
> approval. After the admin approval it should be visible on the website.
>
> The whole system should run in docker containers orchestrated with docker-compose. I want to run
> them locally on my fedora laptop and then on a raspberry pi.
>
> The frotent is javascript one page app has a frontoffice / backoffice
> It has a SQL database (separate container)
> It has a backend that responds to api calls
> It has a backend that imports websites
> It has a message queue
