# StorePro homepage typography and motion

> This design record describes the typography and motion revision and the verification available at that time.
> The current homepage uses Inter and Book Max blue. See the [website context](CONTEXT.md#palette-direction).

Updated 12 November 2026. Applies to `homepage-modern.html` and the shared brand assets. The production router and legacy customer pages are outside this refinement.

## Design decision

Keep the emerald identity and the existing Manrope/DM Sans pairing. Refine the S into a wider, geometric continuous shape. The typography needed less cramped tracking and more consistent sizing. The page needed restrained movement that guides attention and confirms interaction.

The logo stays static. Content entrances play once. The dashboard is explicitly sample data, so financial values remain fixed. Feature articles remain reading surfaces; hover movement belongs to actual controls and links.

See the [brand guide](STOREPRO_BRAND_GUIDE.md) for colors, logo geometry, variants, and the new [asset proof](../images/storepro-logo-refinement.png).

## Type specification

| Role | Family / weight | Size and spacing |
| --- | --- | --- |
| Wordmark | Manrope 800 | 23 px normally, `-.035em` tracking, line height 1 |
| Hero headline | Manrope 700 | Fluid 32–59 px, `-.04em` tracking, line height 1.12; mobile 32–43 px |
| Section headline | Manrope 700 | Fluid 32–45 px, `-.035em` tracking, line height 1.2 |
| Feature title | Manrope 700 | 17 px, `-.02em` tracking, line height 1.4 |
| Introduction | DM Sans 400 | 17 px, line height 1.75 |
| Main body | DM Sans 400 | 15 px, line height 1.75 |
| Buttons and navigation | DM Sans 600/700 | 13–14 px; controls retain their touch target sizes |
| Financial figures and seat counts | DM Sans 700 | Tabular lining numerals; final values are always available |

Sizes in the table assume a 16 px root. Headline sizes use rem-based limits, so browser text sizing can increase them. Headings use `text-wrap: balance` as an enhancement. Existing manual headline line breaks are retained. Older browsers retain normal wrapping.

Font family stacks live in `assets/brand/tokens.css`. The Google Fonts request includes DM Sans 400/500/600/700 and Manrope 600/700/800 with `display=swap`. System fallbacks keep content readable if fonts cannot load. Fonts still require an external request; the marketing page does not yet self-host them. [Google Fonts CSS API](https://developers.google.com/fonts/docs/css2)

## Motion specification

| Interaction | Default | Behavior |
| --- | --- | --- |
| Content entrance | 560 ms | Fade from 0.4 opacity and rise 16 px; one time when entering the viewport |
| Related items | 60 ms stagger | Limited to 180 ms total delay across a group |
| Sample chart | 700 ms | Bars scale from 0.2 to 1 from their base; 35 ms stagger after a 120 ms lead-in |
| Button/link feedback | 180 ms | Up to 2 px lift, 3 px arrow movement, and a small shadow on fine-pointer hover |
| Button press | 180 ms | 1 px press movement on interactive controls |
| Theme colors | 200 ms | Explicit background, border, and text-color transitions |
| Section links | Native smooth scroll | Enabled only when motion is enabled and the device permits it |

Entrance easing is `cubic-bezier(.22, 1, .36, 1)`. There is no perpetual animation, scroll tracking, animated revenue counting, or animation library. Static base styles always show content. `IntersectionObserver` and the browser's Web Animations API add entrances progressively. Animate opacity and transforms for entrances rather than layout dimensions.

Hover lift applies only to actionable elements. Keyboard focus retains a visible outline and receives arrow feedback. The theme toggle has a fixed minimum width to avoid shifting the header when its label changes.

## Configuration and ownership

Edit `motion` in [homepage-modern.config.js](../../assets/site/homepage-modern.config.js).

```js
motion: {
  enabled: true,
  entranceDuration: 560,
  stagger: 60,
  distance: 16,
  chartDuration: 700,
  interactionDuration: 180,
  themeDuration: 200
}
```

Durations and stagger are milliseconds; distance is CSS pixels. Set `enabled: false` for a static experience. The device's reduced-motion setting always takes priority over configuration, including changes while the page is open. [Reduced-motion preference](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion)

Invalid numeric values use defaults. Values are bounded to keep the page responsive: entrances/chart 150–900 ms, stagger 0–100 ms, distance 0–24 px, interaction 80–300 ms, and theme 80–350 ms.

| File | Responsibility |
| --- | --- |
| `assets/brand/tokens.css` | Shared colors, font stacks, and default interaction timing |
| `assets/site/homepage/homepage-modern.css` | Layout, responsive rules, typography, static component states |
| `assets/site/homepage/homepage-motion.css` | Optional transitions, pointer feedback, reduced-motion and print styles |
| `assets/site/homepage/homepage-motion.js` | One-shot entrances, chart motion, configuration, and cancellation |
| `assets/site/homepage/homepage-modern.js` | Content configuration and mobile navigation |
| `assets/site/homepage-theme.js` | Early theme application and saved theme preference |

Keep the motion script after the content script, both deferred, so configured solution rows exist before observation begins. Changing timing does not require editing the animation logic.

## Fallback and accessibility behavior

- With JavaScript unavailable, content and fallback links remain visible. The navigation uses the existing no-JavaScript layout.
- With reduced motion enabled, entrances, transitions, and smooth scrolling are disabled. Active Web Animations are cancelled immediately when the preference changes.
- Keyboard focus cancels a containing entrance, keeping the focused control in its stable position. Fragment navigation cancels animations already running; later viewport entries may still receive their normal one-shot entrance.
- Hidden tabs and printing cancel active animation. Print styles restore full opacity and untransformed content.
- Missing or failing animation/observation APIs leave content in its visible base state. There is no CSS rule that pre-hides content for JavaScript to reveal.
- Completed elements are unobserved. No persistent animation loop, scroll listener, or `will-change` layer is required.

## Verification and release follow-up

Completed locally:

- Syntax checks on the four homepage JavaScript files.
- Offline behavior checks for initial/live reduced motion, disabled configuration, one-shot observations, chart sequencing, focus/tab/print cancellation, missing/failing APIs, and bounded configuration.
- SVG XML parsing, geometry consistency, small-size rasterization, and transparent monochrome knockout checks.
- Visual inspection of the static logo proof using actual Manrope 800.

This revision had not been verified in a browser when the review was recorded. The earlier screenshots in `docs/images` represent an older version.

Before release, review the modern homepage at 320, 390, 768, and 1440 px in both themes, including 200% zoom, keyboard navigation, mobile menu, theme persistence, blocked fonts, and reduced-motion changes. Confirm that there is no horizontal overflow and that transitions feel quiet on a real phone. No production deployment was performed.
