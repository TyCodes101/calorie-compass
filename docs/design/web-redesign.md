# Web redesign: before and after

Direction: **Clean Apple Health**, matching the iOS redesign on PR #81 (which has its own before/after doc). White cards on a light gray grouped background, big rounded tabular numbers, one solid accent for the primary action, and macro colors shared between iOS and web (protein blue, carbs purple, fat amber). Dark mode follows the system setting.

Screenshots use the local demo user with no database, so lists show their empty states. Insights was rendered with its database reads stubbed to empty for the capture only.

| Screen | Before (375 px) | After (375 px) |
| --- | --- | --- |
| Today | ![](screenshots/web-today-before-375.png) | ![](screenshots/web-today-after-375.png) |
| History | ![](screenshots/web-history-before-375.png) | ![](screenshots/web-history-after-375.png) |
| Insights | ![](screenshots/web-insights-before-375.png) | ![](screenshots/web-insights-after-375.png) |
| Profile | ![](screenshots/web-profile-before-375.png) | ![](screenshots/web-profile-after-375.png) |
| Logger | ![](screenshots/web-logger-before-375.png) | ![](screenshots/web-logger-after-375.png) |

Also: [Today at 1280 px](screenshots/web-today-after-1280.png), [Today in dark mode](screenshots/web-today-after-375-dark.png), [Insights in dark mode](screenshots/web-insights-after-375-dark.png), [Onboarding](screenshots/web-onboarding-after-375.png).

## What changed and why

- **Tokens (all routes):** gray `#f2f2f7` background, white cards with a hairline border, a solid accent button instead of the teal gradient, the same accent in the tab bar and chat. Fewer competing colors, so the numbers lead.
- **Today:** calories remaining as the hero number, a calorie bar and macro bars, then meals as a divided list with the same Log again and Edit links, a This week card and the trend chart. The marketing "Product strengths" cards and the duplicate "Open logger" button are gone; they explained the product to someone already using it.
- **History:** a plain "History" title with counts, favorites as a compact list, and each day as one card with a day total and divided meal rows. Delete is a quiet red text button, still behind the same confirmation.
- **Insights:** title and one-line subtitle, today's numbers as tiles without all-caps labels, the weekly summary as a label/value list, and highlight cards below.
- **Profile:** daily targets in big numbers (protein in its macro color), then a Settings-style list with icon tiles. The three explanatory preview cards are gone.
- **Onboarding:** the brand moment lives here (brand mark, "Let’s set your daily targets"), with the medical disclaimer kept in a quiet note. The form itself is untouched because PR #84 changes it.
- **Dark mode:** gray roles flip to the iOS dark grouped palette, Tailwind's slate and status tints are remapped, and the logger's custom chat classes get dark surfaces.

## Not changed

`lib/`, API calls, trust badge logic, offline status behavior, analytics, all copy that tests depend on, and `components/onboarding-form.tsx`.

## Next

The logger got tokens and dark mode but not a layout pass; `components/meal-logger-client.tsx` is 2,000+ lines and should be split (move-only) before it is redesigned.
