# iOS steps bridge

Most wearable developer APIs don't expose steps (WHOOP's doesn't, for example),
but your phone already counts them. This bridge posts the day's count to a private
ntfy topic a few times a day; `ntfyNumberSensor` polls the topic and takes the max.

Total setup time: ~2 minutes. Works for any numeric Health sample, not just steps.

## The Shortcut

1. **Shortcuts** app → new shortcut.
2. Add **Find Health Samples Where**:
   - Type **is Steps**
   - Start Date **is today**
   - Unit: **count**
   - **Group by: Day** ← this collapses raw samples into a single summed total
   - Sort by: None, Limit: off
3. Add **Get Contents of URL**:
   - URL: `https://ntfy.sh/YOUR-STEPS-TOPIC` (unguessable name — the topic is the auth)
   - Expand → **Method: POST**
   - **Request Body: File** → choose the **Health Samples** magic variable
   - Headers: leave empty (ntfy wants a raw body, not JSON)
4. Tap ▶ once to test, then verify server-side:

   ```sh
   curl -s "https://ntfy.sh/YOUR-STEPS-TOPIC/json?poll=1&since=1h"
   # → {"event":"message", "message":"7232", ...}
   ```

## The automation — trigger on app-open, not a clock

Shortcuts → **Automations** → New. The obvious choice is a **Time of Day**
trigger — **don't use it** (see below). Use an **App** trigger instead: *When
any frequently-opened app is opened* (your messenger works well) → run the
shortcut → **Run Immediately** (so it never asks). One automation, firing many
times a day; the sensor takes the day's max, so a single successful post suffices.

### Why not a clock (a full day of silence taught this)

A Time-of-Day automation fired on schedule for days and posted **nothing** — the
topic stayed empty. The cause is subtle: **HealthKit data is sealed while the
phone is locked** (iOS *Complete Protection* data class). A scheduled 13:45 run
with the phone in your pocket reads an **empty** sample set → posts an empty body
→ ntfy drops it silently. The identical shortcut returns a real number the instant
the phone is unlocked. Verified with a controlled test: the same automation posted
`11049` while awake and nothing while locked-and-untouched.

Opening an app means the phone is unlocked *by definition*, so Health is readable
— that's the whole trick. If you genuinely need posts while the phone is locked,
an app with a HealthKit **background-delivery** entitlement (e.g. Health Auto
Export) can read steps in the background — but it posts JSON, so you'd parse the
count out of the payload instead of sending a bare number.

## Notes

- **Sync lag is tolerated by design**: the sensor takes the day's max, so a stale
  count can only make a flag slightly conservative — it never misses a
  celebration, since the next post catches up.
- Number formats like `8,432.000 count` are parsed safely (integer part of the
  first number).
- Android: Tasker or MacroDroid + an HTTP-POST action achieves the same in one rule.
