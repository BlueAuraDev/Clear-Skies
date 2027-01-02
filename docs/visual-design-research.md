# Visual design research for Clear Skies

Nikki asked for a weather-app look that fits the name, after noticing that every site she has ends up the same dark green. This note records what leading weather and status products actually do, then the palette choice for Clear Skies.

Research date: 29 December 2026. Sources are public product pages, design write-ups, and official status pages.

## What the best weather apps share

### Apple Weather

- The screen is a **sky**, not a dashboard. Clear day is a bright blue gradient (about `#2C7BE0` to `#6AB6F6`). Rain is slate (`#4E5D6E` to `#2E3946`). Night is deep navy. The background itself tells you the condition before you read a word.
- Type is large and quiet: a huge condition line, then smaller supporting facts. Cards are frosted, rounded, and sit on the sky rather than in a boxed admin layout.
- Icons are pictorial weather marks (sun, cloud, rain, storm), not ticks, shields, or padlocks.
- Motion is a slow crossfade of the sky when the condition changes. Nothing flashes.

### BBC Weather

- Core brand blue is WeatherBlue (`#067EB3` light, `#4ABEF6` dark), with a wide set of sky and temperature colours. Warm oranges and yellows are reserved for heat and warnings, not for ordinary chrome.
- Home is a **three-second glance**: written summary, then the day, then hourly detail. Extra depth is one tap away.
- Semi-transparent white cards sit on an ambient sky. Testers said the background colour made the information stand out. Accessibility work found that readability depends on keeping text contrast high on every sky, including inverted colours.
- Layout is vertical scroll. Glance, plan, detail.

### CARROT Weather

- Condition-driven palettes: clear day bright blue, cloudy grey-blue, rain slate, storm dark violet. The appearance *is* the report.
- Users can pick themes, but the default still reads as weather.
- Icon sets range from colourful pictorial marks to quieter outlines. Clear Skies should stay pictorial and calm, without CARROT’s jokes.

### Google / Pixel Weather

- Large condition type, gradient sky that follows the weather, then cards for the rest.
- Material You shapes are optional; the useful lesson is **less clutter**. The first screen answers “what is it like now?”
- Saved places are a short list of cards, not a directory of hundreds of services.

## What status apps and provider pages share

### Downdetector

- Three states only: no problems (blue/green), possible problems (yellow), problems (red).
- The home list is **most reported right now**, not an A–Z catalogue.
- Colour is a status line plus words. The words still have to stand alone.

### HSBC UK service status

- Plain list of named services. Each line is “working normally” or a short problem note.
- No weather metaphor, no decoration. Useful as a reminder that bank customers want a yes/no, not a feed of source jargon.
- Live check on 29 December 2026: mobile banking had a limited notice; other listed services said they were working normally.

### TfL service updates

- Line status is a short board: delayed lines first, then good service.
- Colour is paired with the status words (Good service, Minor delays, Severe delays). Colour never carries the meaning alone.
- Geography matters: a Northern line problem is not a national rail headline.

### Marks & Spencer and other retailers

- Customer notices are short, named, and dated. The useful pattern is: what is happening, whether shops or online orders are affected, and what to do.
- Clear Skies should keep that plainness, with cautious wording from the agreed spec.

## Calm versus warning

| State | Weather apps | Status apps | Clear Skies |
| --- | --- | --- | --- |
| Calm | Open blue sky, sun, light cards | Blue/green “no problems” | Clear: sun, sky blue, “Nothing reported” |
| Unsettled | Grey cloud, still readable | Yellow “possible problems” | Cloudy: cloud, muted gold, “not confirmed” |
| Service trouble | Rain slate, rain icon | Stronger warning colour | Rain: rain cloud, blue-grey, outage words only |
| Possible security issue | Storm sky, lightning | Not mixed with outages | Storm: storm cloud, indigo, possibility words |
| Details may be affected | Rarely used in weather | Highest customer action | Worth checking: umbrella, deeper tone, steps |

Rules taken from the research and the spec:

- An outage must never look like a security issue. Rain stays blue-grey. Storm and Worth checking use different icons and words.
- No red sirens, flashing, or exclamation marks.
- Last checked always shows, so a quiet sky is not an all-clear.
- Cards are tappable. Decorative chips that do nothing are avoided.

## Typography, cards, icons, motion

- **Type:** a highly readable sans (the app already ships Atkinson Next). Place name large, level name next, one sentence, then “Checked N minutes ago”.
- **Cards:** one place per card, generous tap target (at least 44px), rounded, light surface on a sky wash. Highest level first.
- **Icons:** sun, cloud, rain, storm, umbrella. Keep a text label beside every icon.
- **Motion:** short fade when a card opens. Honour `prefers-reduced-motion`. No looping weather animation that distracts from the sentence.

## Why the old Clear Skies look failed

The live app used a dark teal/green chrome (`#14303b`, `#0f5e73`) on a grey-green page, a long setup form, and status ticks instead of weather marks. It read as an operations dashboard. Nikki asked for a weather check in ten seconds.

## Palette directions

Three themes ship behind a setting on the home screen. Each keeps the same layout, type, and weather icons. Only the sky and accent colours change.

1. **Open sky (default).** Daylight blue sky, white cards, sun gold, rain slate, storm indigo. Closest to Apple Weather and Pixel Weather. Best for a morning check on a phone: the sky is calm, the cards stay readable, and Clear / Rain / Storm separate by colour without a dark green cast.
2. **BBC daylight.** Stronger WeatherBlue header, white forecast cards, slightly higher contrast. Closer to BBC Weather’s news-like clarity. Good if she wants a more “forecast bulletin” feel.
3. **Dusk sky.** Deeper blue evening sky with light cards. Still a sky palette, not the old dark green. Useful at night, but lower contrast for a first default.

**Default: Open sky.** Clear Skies is a daytime “can I use this today?” check. Open sky matches the product name, keeps warning states distinct, and stays readable at about 390px wide and on a MacBook.

## How to switch

The home screen has a **Look** control: Open sky, BBC daylight, or Dusk sky. The choice is saved on the device.
