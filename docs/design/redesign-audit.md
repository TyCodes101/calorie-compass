# MacroMesh redesign audit

## Ranked findings

| Rank | Evidence | Change |
| --- | --- | --- |
| 1 | `DashboardView.swift` opens with “Today's nutrition” and coaching above the calorie target. | Lead with Today, the date, and calories remaining. |
| 2 | `DashboardView.swift` gives four tools equal weight before the meals list, in addition to Log in the tab bar. | Give Log a meal the primary position and keep the four tools secondary. |
| 3 | `LogChatView.swift` puts the tool grid, reusable meals, examples, and conversation in competition. | Make the pinned composer the default path and keep repeat meals close. |
| 4 | `MealReviewCard.swift` has 28 pt serving and delete controls. | Give editing controls 44 pt targets and room to reflow. |
| 5 | `MealReviewCard.swift` lays out review rows and save in the same long scroll, with editable rows keyed by index. | Pin Save when reviewing, retain one save transaction, and associate rows with stable identities. |
| 6 | `LogChatView.swift` keeps a saved confirmation in the conversation. | Show a short confirmation and return to Today after the existing save succeeds. |
| 7 | `MacroMeshDesign.swift` and `DesignSystem.swift` define overlapping spacing, surfaces, and typography. | Centralize roles and alias existing call sites during the foundation. |
| 8 | `MacroMeshDesign.swift` computes the ring font from a fixed frame. The previous simulator captures show largest-size content filling entire viewports. | Give the ring scalable typography and a large-text layout that can grow vertically. |
| 9 | `ContentView.swift` assigns an opaque UIKit tab-bar appearance globally. No app content applies Liquid Glass and no compatibility opt-out was found. | Let the system own iOS 26 tab chrome. Gate glass to controls and use materials on older versions. |
| 10 | `ProfileDashboard.swift` layers action cards around settings rows and snapshot tiles. | Group account, body, goals, and reminders into system-style sections. |
| 11 | `Onboarding.swift` pins CTAs beside a largest-text form that needs a long scroll. | Keep the pinned actions but expose progress and use adaptive field rows without changing setup identifiers. |
| 12 | `PremiumHistoryView.swift` and `HistoryMealCard.swift` use separate summary and meal styles from Today. | Align headers and meal rows while preserving paging, edit, and delete. |
| 13 | `ProgressView.swift` offers a chart label, but meaning still depends on the marks, interactivity, and axis labels. | Provide a readable trend summary and adapt chart labels at large text sizes. Preserve chart data. |
| 14 | Web `app/page.tsx` has competing Log links and promotional tiles above the daily progress. Impeccable measured the primary white CTA at 3.0:1 and stat labels at 2.4:1 in the 390 px viewport. | Lead with the daily numbers and one CTA, with AA contrast for text. |
| 15 | `app/globals.css` and the /logger, /history, /insights, /profile, and /onboarding routes use overlapping card radii, tinted interiors, and light-only colors. | Port the semantic surface and text roles and check narrow, wide, light, and dark layouts. |

## Current path from launch to a saved meal

1. Open MacroMesh. A new guest with no goals sees Welcome. Get started opens About you, Continue opens Goal, and Continue opens Reminders. Start logging or Not now goes to Log. Set up later goes to Today with a way back to setup.
2. On Today, pass the introductory banner to see the target. Select Log in the tab bar, or use the Search, Barcode, Quick add, or Label tile. The tiles also navigate to Log and open their sheets. The tools appear again in Log.
3. In Log, tap the composer, enter a meal, and send. At first AI use, answer consent. If declined, the structured tools are still available. Alternatively, open Food Search, enter a query, then select a result. Scan, quick add, label entry, and reusable meals also arrive at review.
4. Scroll through Review, inspect source and assumptions, and change or remove items if needed. Tap Save meal. On a recoverable error, tap Retry on the same review. After a successful save, a confirmation is appended to Log.
5. Tap Today to see the updated total, or History to edit a saved meal. Empty searches need a different query or a different tool. Existing network failure and retry states keep the in-progress meal available.

## Proposed path from launch to a saved meal

1. Open MacroMesh. New guests can complete or skip the same setup. Today opens on calories remaining, macro progress, and a dated timeline.
2. Tap Log a meal. Focus the composer for a description, or use one of the existing search and scan tools. Consent remains on the first AI send.
3. Review the total and the source and serving for each item. Use the same editing controls, then tap the pinned Save meal once. Errors retain the active draft and Retry.
4. On success, acknowledge the save briefly and return to Today with the new meal and updated total. Tapping a timeline meal opens the existing saved-meal editor.

## Audit methods and limits

| Skill | Pass | Evidence |
| --- | --- | --- |
| Axiom | HIG, accessibility, Dynamic Type, and Liquid Glass | 27 installed modules inventoried. Design and accessibility audit procedures applied inline to source with read-only search. Glass is pre-adoption. The main chrome candidate is the forced opaque tab bar. Small serving controls and fixed ring typography need attention. No flagged module scripts or hooks ran. |
| SwiftUI Expert | State, navigation, lists, Charts and animation | Source review flagged index identity in review, large invalidation boundaries in Log and Profile, and chart and animation accessibility checks. The move-only split can use type boundaries without changing state ownership or data contracts. |
| Impeccable | Web technical audit and critique | Single-context critique under the hands-off brief. Reviewed the six route sources and ran the detector on local browser-rendered pages at 390 px. The source-only detector returned no findings, while browser measurements identified contrast and wrapping issues. Questions skipped per brief. |

This is a source audit plus browser evidence for web. Native rendering, VoiceOver, and largest-text checks continue in simulator CI and device QA.
