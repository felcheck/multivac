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

## The automations

Shortcuts → **Automations** → New → **Time of Day** → repeat **Daily** →
run your shortcut → **Run Immediately** (so it never asks).

Create one per checkpoint — e.g. 10:45, 13:45, 16:45, 21:15. Post a few minutes
*before* your sentinel's flag times so the count is fresh when it's judged, and
keep the last one just before your scorecard.

## Notes

- **Sync lag is tolerated by design**: the sensor takes the day's max, so a stale
  count can only make a flag slightly conservative — it never misses a
  celebration, since the next post catches up.
- Number formats like `8,432.000 count` are parsed safely (integer part of the
  first number).
- Android: Tasker or MacroDroid + an HTTP-POST action achieves the same in one rule.
