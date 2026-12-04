# Redesign: before and after

Direction: **Clean Apple Health**. White cards on a light gray grouped background, big rounded tabular numbers, one solid accent for the primary action, and macro colors shared between iOS and web (protein blue, carbs purple, fat amber).

## iOS

The iOS **after** screenshots come from the `ios-design-tour` CI job (5 configurations: small and large phones, light and dark, and the largest text size on the small phone). They are uploaded as workflow artifacts on PR #87. This cloud session cannot download artifacts (the network policy blocks the artifact host), so the pairs still need to be copied into `docs/design/screenshots/` from the artifact zip.

| Screen | What changed | Why |
| --- | --- | --- |
| Today | Calories remaining as the hero number, macro bars, meals timeline, retry under the error at large sizes | Dashboard-first, contrast fix measured 6.97:1 light and 9.27:1 dark |
| Log | Food tools and composer pinned, stronger field prompts, sodium label kept visible | Faster logging with nothing hidden at large text sizes |
| Review | Save pinned, Cancel moves to the toolbar at the largest text size, saving returns to Today | One clear commit action |
| History | Week strip, meal details shared with Today | One meal card design across the app |
| Progress | Trusted weigh-ins and the calorie goal charted, tap to inspect points | Chart no longer blocks scrolling |
| Profile | One summary card with daily targets, Settings-style groups (Body and progress, Logging, Privacy, Account), destructive actions red and last | Reads like iOS Settings, every row a 44 pt target with a clear label |
| First-run setup | Brand mark welcome, "Step N of 3" progress, big rounded calorie target | The brand moment lives here, one question group per screen |

## Web

| Screen | Before | After (375 px) | After (1280 px) |
| --- | --- | --- | --- |
| Today | ![before](screenshots/web-today-before-375.png) | ![after](screenshots/web-today-after-375.png) | ![after desktop](screenshots/web-today-after-1280.png) |

**Today (web), what changed:**
- A "Today" title with the date, and one primary "Log a meal" button. The duplicate "Open logger" button is gone.
- The hero card leads with calories remaining as a big rounded tabular number, a calorie bar, and three macro bars in the iOS macro colors.
- The marketing "Product strengths" cards are removed. They explained the product to someone already using it.
- Meals are a divided list with time, trust badge, colored macro line, and the same "Log again" and "Edit" links.
- Streak and weekly insights are one "This week" card with four tiles.
- Global tokens are calmer: gray `#f2f2f7` background, white cards with a hairline border and soft shadow, a solid accent button instead of the teal gradient. The bottom tab bar and chat bubbles use the same accent.

**Not done yet on web:** dark mode (pages hard-code slate colors, so it needs a pass per route), and dedicated layouts for `/logger`, `/history`, `/insights`, `/profile` and `/onboarding`. Those routes already pick up the calmer tokens.
