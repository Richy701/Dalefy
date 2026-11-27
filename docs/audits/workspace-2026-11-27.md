# Dalefy workspace usability and functionality audit

27 November 2026. Scope: web trip workspace and its editing, publication, navigation and accessibility paths.

**Main finding:** improve confidence in saved/published content first, then reduce the work required to reach and edit the itinerary. The existing event-row layout and professional density are worth preserving.

## Evidence and limits

- Reviewed WorkspacePage, event/day/dock components, trip context, persistence and publication comparison logic; independent code review cross-checked findings.
- Inspected the local demo in Chrome at desktop size and 390 × 844. Live production opened at login; no production trips were changed.
- Browser-confirmed day-number mismatch: Swiss Alps Winter FAM is described as an eight-day trip, 15–22 January, but 22 January is labelled Day 7. January 21 has no events and disappears.
- Ran the actual `publishedChanges` function through TypeScript transpilation with isolated synthetic data. Changing only description, endTime, image, assignedTo or status returned `[]` in each case.
- Deterministic Impeccable CLI scan returned `[]` for the workspace targets. This is a narrow pattern scan, not a clean bill of usability or accessibility.
- Demo mode blocks event editing behind its account prompt. Editing/persistence findings below are code-confirmed, not claimed as authenticated end-to-end tests. No invitations, messages, uploads, deletions or publications were performed.
- No measured network-performance budget, exhaustive contrast audit, screen-reader session, or complete light/dim/dark comparison. Scores are provisional review judgments, not compliance certification. Browser script overlays were not installed because the supported evaluation surface is read-only.

## Visual verdict

Pass on obvious generic AI styling in the inspected workspace. Photography has a legitimate travel purpose; restrained teal matches the recorded brand direction. The problem is the amount of space dedicated to presentation before the working itinerary. At the inspected desktop viewport (1512 × 828), the first event is below the initial screen. The 400px cover, information block and photo warning dominate the opening view.

## Scores

| Technical dimension | Score /4 | Evidence |
|---|---:|---|
| Accessibility | 2 | Unconnected form labels; offscreen export content remains in the accessibility snapshot |
| Performance | 2 | PDF builder lazy-loads, but map module eagerly imports and duplicate export markup remains mounted; timing unmeasured |
| Responsive design | 2 | Rows adapt well; small day actions and 8px dock labels make narrow-screen use harder |
| Theming | 3 | Shared tokens used broadly, with hard-coded editor surfaces; all themes not visually verified |
| Visual anti-patterns | 3 | Cohesive travel identity, oversized presentation area within an editing task |
| **Total** | **12/20** | **Acceptable; significant improvements needed** |

| Usability heuristic | Score /4 | Main issue |
|---|---:|---|
| Visibility of status | 2 | False up-to-date indication |
| Real-world language and structure | 3 | Day numbers do not match elapsed trip days |
| User control | 2 | Uneven discard protection, deletion lacks immediate Undo |
| Consistency | 2 | Two paths to Published behave differently |
| Error prevention | 2 | Missing trip name/date validation |
| Recognition over recall | 2 | Actions spread across dock, header and menus |
| Efficiency | 3 | Day navigation, keyboard reorder and bulk tools exist |
| Minimalist presentation | 2 | Cover delays access to itinerary |
| Error recovery | 2 | Good event handling is not shared by all editors |
| Contextual help | 2 | Some tooltips, but ambiguous empty information state |
| **Total** | **22/40** | **Acceptable; significant improvements needed** |

## Prioritized findings

12 grouped findings: **0 P0, 6 P1, 6 P2, 0 P3**. P1 means substantial user difficulty; P2 means a workaround exists.

### 1. P1 — “Up to date” does not mean travellers have every saved change

**Evidence:** `src/pages/WorkspacePage.tsx:208`, `:230`, `:1637`; `src/lib/tripChanges.ts:91`. The notification summary is also used to determine publication state. It ignores event descriptions, photos, end times, assignments and status; additional comparisons do not cover all snapshot fields either. The focused function probe confirmed five examples.

**Impact:** an organiser can cancel an event or change meeting instructions, save, and see “Up to date” while travellers retain the older published content.

**Fix:** compare every traveller-visible snapshot field for dirty state. Keep notification wording separate, since quiet updates still need publishing. Show “Saved draft · Unpublished changes” independently from notification counts. Test each traveller-visible field and a no-op save. Category: functionality/status. Command: `/harden`, then `/clarify`.

### 2. P1 — Edit details has a second, inconsistent publication path

**Evidence:** `WorkspacePage.tsx:3993` exposes Draft/In Progress/Published; `:1357` saves the status through ordinary changes. The actual publication operation at `:728` additionally creates the snapshot and notifications.

**Impact:** selecting Published in details can create a publication state that does not correspond to the normal traveller release flow.

**Fix:** make publication exclusively use the existing review-and-publish flow. Separate internal planning status from traveller publication state; make unpublishing explicit. Category: functionality/error prevention. Command: `/harden`, `/clarify`.

### 3. P1 — Several editors silently discard unsaved work

**Evidence:** raw dialog close setters at `WorkspacePage.tsx:3733`, `:4017`, `:4084`, unlike the event dirty-state guard at `:915`.

**Impact:** closing Trip details, Organiser or Trip information can lose typed work without a discard prompt. Long information pages are particularly exposed.

**Fix:** share dirty-state handling across editors, including Escape, backdrop dismissal and Cancel; retain long-form local drafts where appropriate. Category: functionality/recovery. Command: `/harden`.

### 4. P1 — Deleting an event offers no immediate recovery

**Evidence:** `WorkspacePage.tsx:1040` deletes directly and shows a success toast. Reorder already has Undo at `:547`.

**Impact:** one mistaken menu selection removes a detailed booking event without an immediate way to reverse it. This is about missing immediate recovery, not a claim that history can never help.

**Fix:** retain the deleted event and offer Undo; ensure attached details and linked hotel rows restore consistently. Category: functionality/recovery. Command: `/harden`.

### 5. P1 — Empty days disappear and later days are renumbered

**Evidence:** `WorkspacePage.tsx:590` groups only existing events after traveller filtering; `:2026` passes index + 1 as the day number. Browser reproduction: January 22 is Day 7 in an eight-day trip.

**Impact:** dates and day labels disagree; View as can shift numbering again. An intentionally free day is indistinguishable from a missing day.

**Fix:** build the full trip date range, derive numbers from the start date and preserve “No events planned” days. Keep numbers stable when filtering. Review the export preview too: its demo snapshot also reported seven days. Category: functionality/information architecture. Command: `/harden`, `/clarify`.

### 6. P1 — Form labels are not consistently associated with their inputs

**Evidence:** `WorkspacePage.tsx:2887` start time, `:3233` supplier, `:3771` trip fields, `:3597` description. `src/components/ui/label.tsx` does not automatically associate siblings. Event title at `WorkspacePage.tsx:2846` provides a correctly linked example.

**Impact:** assistive technology cannot reliably identify fields from the visible label; example placeholders do not replace names.

**Fix:** matching htmlFor/id, useful accessible names on date triggers, and error associations through aria-describedby. Verify with keyboard and screen reader. Category: accessibility; relevant WCAG 1.3.1 and 4.1.2. Command: `/harden`.

### 7. P2 — The cover delays the main editing task

**Evidence:** `WorkspacePage.tsx:1712` uses a 400px desktop banner. Desktop screenshot shows no first-day event in the initial viewport.

**Impact:** daily users repeatedly scroll past identity information already present in the header.

**Fix:** use a compact trip summary by default, with expandable cover/overview. Start the itinerary near the top and collapse empty information sections. Aim for the first day's events visible at a normal laptop height. Category: layout. Command: `/layout`, `/distill`.

### 8. P2 — Trip details accept incomplete or contradictory basics

**Evidence:** `WorkspacePage.tsx:1357` lacks name/date validation; name at `:3772` is not required; start/end pickers at `:3795` and `:3809` have no mutual bound.

**Impact:** empty trip names and end-before-start ranges create confusing navigation and schedules.

**Fix:** trim and require the title, constrain date ranges, and warn if existing events fall outside a changed range. Category: functionality/error prevention. Command: `/harden`.

### 9. P2 — Viewer controls imply editing is available

**Evidence:** Publish at `WorkspacePage.tsx:1633`, Edit details at `:1533`, and editable/draggable event rows at `:2023` are not all gated. `handleEditEvent` returns early for viewers at `:790`.

**Impact:** a viewer encounters controls that do nothing or fail later. This is not a demonstrated server authorization bypass.

**Fix:** use consistent capability gates and offer a read-only event details view. Category: functionality/discoverability. Command: `/harden`, `/clarify`.

### 10. P2 — Narrow-screen controls are small and actions are hard to scan

**Evidence:** `components/workspace/DaySection.tsx:39` uses a 28px-high Add button; `DockBar.tsx:9` uses 8px mobile labels. Header publication text is hidden below sm (`WorkspacePage.tsx:1644`); mobile actions form a long overflow list at `:1571`.

**Impact:** the mobile view fits the screen, but recognising and tapping actions takes more effort. A paper-plane icon is less clear than “Publish changes.”

**Fix:** increase practical hit areas toward 44px, keep legible labels, expose publication state in text, and group the overflow menu by task. Do not remove expert functionality just to reduce menu length. Category: responsive/discoverability. The 44px recommendation is a usability target, not an asserted blanket WCAG AA failure. Command: `/adapt`, `/clarify`.

### 11. P2 — Hidden export content is still present in the accessibility snapshot

**Evidence:** `WorkspacePage.tsx:4359` positions a duplicate itinerary offscreen at left -9999px. The browser's accessibility-oriented DOM snapshot includes the entire export after the workspace, even without opening Preview.

**Impact:** assistive navigation may encounter duplicated trip content and misleading heading order; duplicate rendering also adds work.

**Fix:** exclude export-only markup from the accessibility tree and interaction, or mount it only during export. Verify the resulting reading order. Category: accessibility/performance; relevant WCAG 1.3.2. Command: `/harden`, `/optimize`.

### 12. P2 — An empty Trip information section points mainly to file upload

**Evidence:** local demo shows “Trip information 0,” a small Edit button and a prominent upload area. Rendering starts at `WorkspacePage.tsx:1790`.

**Impact:** a new coordinator may infer that information must come from attachments rather than pages of meeting points, guidance or emergency contacts.

**Fix:** offer “Add information page” with a short example; place “Attach documents” alongside it as a secondary action. Category: discoverability/copy. Command: `/clarify`, `/distill`.

## What to preserve

- Date navigation and compact event rows support professional scanning. Container-aware rows adapt to the space beside the preview panel.
- Keyboard reorder and its Undo already exist. Extend these patterns rather than replacing them.
- Event editing has useful validation, discard protection and save feedback. Persistence failure retains input.
- The publication review and traveller preview provide a sound foundation once state detection is complete.

## Cognitive load and representative users

Provisional checklist: 3/8 failures, moderate load — single focus, chunking of action choices and minimal competing choices. Related content is generally grouped, and event details use progressive disclosure. Five desktop side-panel choices and the long mobile overflow deserve grouping, but their counts alone do not establish unusability for expert users.

- Experienced coordinator: false publication state is the largest trust problem; cover height and missing delete Undo slow repeat work.
- New team member: Published in details appears equivalent to Publish; empty information content suggests upload rather than writing.
- Keyboard/screen-reader user: unassociated field labels and duplicate export content complicate navigation.

## Recommended implementation order

1. `/harden`: publication comparison and the single publication path; editor protection; deletion Undo; stable date numbering; labels and validation.
2. `/clarify`: consistent “saved draft / unpublished changes / published” language, role-aware controls and useful empty information state.
3. `/layout` and `/distill`: compact overview, itinerary-first working area, task-grouped actions.
4. `/adapt`: legible narrow-screen actions and publication text.
5. `/optimize`: export-only markup and optional heavy panels; measure before deeper performance changes.
6. `/polish`: final spacing, focus, typography and consistency pass.

Re-run `/audit` and `/critique` after implementation, with authenticated staging accounts for editor/viewer roles. No application code was changed during this audit.

## Implementation follow-up

Implemented after approval in the same session; changes remain local and are not deployed.

- Full snapshot comparison drives unpublished state, independently of notification wording. Publication uses the same content projection. The ordinary details editor cannot set Published; draft planning status remains available and Unpublish is a separate confirmed action.
- Trip details, organiser and information editors protect unsaved changes. Information uploads resolve their target page by ID and block page deletion/closing during upload.
- Event deletion saves before confirming success, offers Undo, and includes linked hotel check-out rows. Restoration preserves unrelated later edits.
- All trip dates remain visible, including empty and traveller-filtered days. Workspace and HTML preview use consistent date-based numbering.
- Associated form labels, connected validation errors, title/date checks, and warnings for events outside edited trip dates improve form use.
- Compact expandable cover, collapsed populated information sections, clearer empty-state actions, grouped mobile menus, legible dock labels and larger day actions improve navigation.
- Viewer event rows open read-only details with working navigation. Edit/reorder/publication controls and task editing are restricted; unavailable menu actions are removed or disabled.
- Removed unused duplicate export markup from the workspace and deferred the optional map component.

Validation: 46 workspace tests pass, including seven new regression tests covering snapshot changes, date grouping, validation and restoration. Production build, TypeScript and targeted ESLint pass; `git diff --check` is clean. Browser checks used isolated mock editor/viewer fixtures: information-page discard/save, blank-title validation, trip-details discard, publication followed by a description-only edit, Delete/Undo, viewer event navigation and read-only tasks. No production saves, invitations, notifications or publications were performed. Live authenticated staging and actual device/screen-reader testing remain outside this local verification.
