# Web redesign: before and after

Direction: **Clean Apple Health**, matching the iOS redesign on PR #81 (which has its own before/after doc). White cards on a light gray grouped background, big rounded tabular numbers, one solid accent for the primary action, and macro colors shared between iOS and web (protein blue, carbs purple, fat amber).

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
