# Enjaz end-to-end tests (Maestro)

These flows drive the real app on an Android phone, the way a user would.

## Safety

- Every flow targets the **preview** build only: `com.enjaz.habittracker.preview`.
  The Play Store app (`com.enjaz.habittracker`) is never touched.
- No flow uses `clearState`. Tests create habits named `MaestroA`, `MaestroT`,
  `MaestroE` and `MaestroR`, and delete only those (`00-precleanup`,
  `99-cleanup`). Lookups and cleanup search by name, so long lists are fine.
- An unsaved new-habit draft is discarded only if a test left it (its name
  starts with `Maestro`); otherwise the flow stops and the draft is kept.
- Settings that a test changes (theme, haptics) are put back to what they were
  before the run.
- Nothing is shared, exported, sent or imported. The contact screen and the
  onboarding guide are opened and closed without submitting anything.

## Run

Install the preview build on the phone (built on EAS), connect it with `adb`,
then from the project root:

```bash
maestro test --config .maestro/config.yaml --test-output-dir .maestro/output .maestro/
```

Run one flow:

```bash
maestro test .maestro/02-habit-lifecycle.yaml
```

Screenshots and logs land in `.maestro/output/<timestamp>/<flow>/`.

During a run, keep the phone unlocked and don't use it: another app in the
foreground fails the current flow. Run one Maestro suite per phone at a time.
A USB connection is much faster than wireless `adb`.

## Flows

| Flow | What it checks |
|------|----------------|
| `00-precleanup` | Removes the suite's habits left by an interrupted run |
| `01-smoke-navigation` | App launches; Home, Statistics and Settings tabs render |
| `02-habit-lifecycle` | Create a habit; completing it moves the "X من Y مكتملة" counter; state survives an app restart; uncomplete |
| `03-template-quantity-edit` | Create from the water template (8 cups); +1 by tapping; quantity sheet +1 and "set to goal"; rename keeps today's quantity |
| `04-details-notes` | Details screen stats and Arabic count wording ("٠ مرة", "(٣ أيام)"); write a note, it persists, delete it; weekly chart renders |
| `05-retroactive-dates` | Recreates `MaestroR` so it is created today; future day refuses check-ins; it is listed yesterday but only counts in yesterday's "X من Y" once logged; today is unaffected; the check-in survives a restart; week navigation |
| `06-search-filters` | Search match and no-match; completed/remaining tabs; category chips; reorder sheet |
| `07-archive-restore` | Archive from quick actions, find it in the archive, restore it |
| `08-statistics` | Statistics cards; month and week navigation |
| `09-settings` | Dark/light theme; haptics toggle; onboarding guide slides (left with "إغلاق", no starter habits added); contact screen; footer shows the real app version |
| `10-note-input-visible` | The note field and its save button open above the keyboard on the details screen (regression check) |
| `99-cleanup` | Deletes the suite's habits (`MaestroA/T/E/R`), active or archived |

## Not covered yet

Reminders and the time picker, the test notification, backup/restore, CSV
export, Loop import, sharing, duplicate/pause/pin, weekly and monthly target
habits, the icon and color pickers, sort options, and first-run onboarding
with starter habits. Most of these send data out of the app or are destructive,
so they need a safe way to test before they are added.

## Selectors

The app has no `testID`s. Flows use the Arabic `accessibilityLabel`s and visible
text, so they expect the phone language to be Arabic. Maestro text selectors are
regular expressions: escape `(`, `)` and `.`.

The phone's system navigation bar also has a "الرئيسية" button, so tabs are
tapped through `flows/go-tab.yaml`, which only matches elements above it.
