import { parseHTML } from "linkedom/worker";

const text = (node) => node?.textContent.replace(/\s+/g, " ").trim() || "";
const datePart =
  "(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday),? (\\d{1,2}) ([A-Za-z]+)";
const single = new RegExp("^" + datePart + " (\\d{4})$");
const weekend = new RegExp(
  "^" + datePart + "(?: (\\d{4}))? and " + datePart + " (\\d{4})$",
);
const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const calendarDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
function parseDay(weekday, day, month, year) {
  const index = months.indexOf(month);
  if (index < 0) throw Error("Royal Mail update date invalid");
  const d = new Date(Date.UTC(Number(year), index, Number(day)));
  if (
    d.getUTCDate() !== Number(day) ||
    d.getUTCMonth() !== index ||
    weekdays[d.getUTCDay()] !== weekday
  )
    throw Error("Royal Mail update date invalid");
  return d;
}
const key = (day) => day.toISOString().slice(0, 10);
const ageDay = (now) => calendarDay.format(now);
function publicationWindow(raw) {
  const day = single.exec(raw);
  if (day) {
    const value = parseDay(...day.slice(1));
    return [key(value), key(value)];
  }
  const range = weekend.exec(raw);
  if (!range || range[1] !== "Saturday" || range[5] !== "Sunday")
    throw Error("Royal Mail update date unavailable");
  const first = parseDay(range[1], range[2], range[3], range[4] || range[8]);
  const last = parseDay(range[5], range[6], range[7], range[8]);
  if (+last - +first !== 86400000)
    throw Error("Royal Mail update date invalid");
  return [key(first), key(last)];
}
const delay =
  /not all mail was processed|some mail[^.]{0,130}(?:later than planned|(?:may be|is|was|has been) delayed)/i;
const onSchedule = /operated to schedule|processed and despatched to schedule/i;
const datedLabels = new Set(["Air", "Road", "Mail Centres"]);

export function royalMailPage(html, now = Date.now()) {
  const doc = parseHTML(html).document;
  const dates = [...doc.querySelectorAll(".generic-text-body h2")]
    .map(text)
    .filter((value) => single.test(value) || weekend.test(value));
  if (dates.length !== 1) throw Error("Royal Mail update date unavailable");
  const [validFromDay, validThroughDay] = publicationWindow(dates[0]);
  const today = ageDay(now);
  if (today < validFromDay || today > validThroughDay)
    throw Error("Royal Mail update date is not current in the UK");

  const movement = [
    ...doc.querySelectorAll(".accordion-content-wrapper"),
  ].filter(
    (section) =>
      text(section.querySelector(".field-header")) ===
      "Movement of mail through our network",
  );
  if (movement.length !== 1)
    throw Error("Royal Mail logistics update unavailable");
  const body = movement[0].querySelector(".accordion-content .field-body");
  if (!body) throw Error("Royal Mail logistics update unavailable");
  const fields = new Map();
  for (const p of body.querySelectorAll("p")) {
    const label = text(p.querySelector("strong"));
    if (!datedLabels.has(label)) continue;
    if (fields.has(label)) throw Error("Duplicate Royal Mail logistics field");
    fields.set(label, p);
  }
  if (fields.size !== datedLabels.size)
    throw Error("Royal Mail logistics fields unavailable");

  const bulletins = [];
  let delays = false;
  const labelDate =
    validFromDay === validThroughDay
      ? validFromDay
      : validFromDay + " to " + validThroughDay;
  for (const mode of ["Air", "Road"]) {
    const detail = text(fields.get(mode)).slice(mode.length).trim();
    if (delay.test(detail)) {
      delays = true;
      const hub = /\bat (?:our )?([A-Za-z][A-Za-z -]{0,45} Hub)\b/i.exec(
        detail,
      )?.[1];
      bulletins.push({
        label: mode + " · " + labelDate,
        detail:
          (hub ? hub + ": " : "") +
          "Royal Mail reports possible delays to some mail. Read the update for affected routes.",
      });
    } else if (onSchedule.test(detail)) {
      bulletins.push({
        label: mode + " · " + labelDate,
        detail:
          "Royal Mail reports that this network operated to schedule for its stated period.",
      });
    } else throw Error("Royal Mail logistics status unavailable");
  }
  const centres = fields.get("Mail Centres");
  const detail = text(centres).slice("Mail Centres".length).trim();
  if (delay.test(detail)) {
    delays = true;
    const list = centres.nextElementSibling;
    if (list?.tagName !== "UL")
      throw Error("Royal Mail affected mail centres unavailable");
    const entries = [...list.querySelectorAll("li")];
    if (!entries.length || entries.length > 20)
      throw Error("Royal Mail mail centre list unavailable");
    for (const entry of entries) {
      const centre = text(entry.querySelector("strong")).replace(/:$/, "");
      const description = text(entry)
        .slice(text(entry.querySelector("strong")).length)
        .trim();
      if (
        !/^[A-Za-z][A-Za-z .’'-]{0,65} Mail Centre$/.test(centre) ||
        !/\bsome mail\b/i.test(description)
      )
        throw Error("Royal Mail mail centre details unavailable");
      const postcodes = [
        ...new Set(
          (description.match(/\b[A-Z]{1,2}\d?\b/g) || []).filter(
            (code) => code !== "UK",
          ),
        ),
      ];
      const scope = postcodes.length
        ? " Postcode areas named: " + postcodes.join(", ") + "."
        : "";
      bulletins.push({
        label: centre + " · " + labelDate,
        detail:
          "Some mail linked to this centre may arrive late." +
          scope +
          " Read the update for origin and destination details.",
      });
    }
  } else if (onSchedule.test(detail)) {
    bulletins.push({
      label: "Mail Centres · " + labelDate,
      detail:
        "Royal Mail reports processing to schedule for its stated period.",
    });
  } else throw Error("Royal Mail mail centre status unavailable");

  // The daily logistics notice is not proof that any address is affected or
  // that the UK as a whole is operational. Future holidays and help text are excluded.
  return {
    items: [],
    indicator: "advisory",
    advisory:
      "Royal Mail’s " +
      labelDate +
      " logistics update " +
      (delays
        ? "reports possible delays to some mail."
        : "covers its network for the stated period.") +
      " Check Service Checker for your area.",
    validFromDay,
    validThroughDay,
    bulletins: bulletins.slice(0, 20),
  };
}
