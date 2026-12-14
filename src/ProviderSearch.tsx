import { useId, useState } from "react";
import countries from "../shared/countries.json";
import type { Place } from "./types";

function searchable(value: string) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export function ProviderSearch({
  providers,
  pins,
  add,
}: {
  providers: Place[];
  pins: string[];
  add: (id: string) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1);
  const [focused, setFocused] = useState(false);
  const [notice, setNotice] = useState("");
  const term = searchable(query);
  const options =
    term && focused
      ? providers
          .flatMap((p) => {
            const name = searchable(p.name);
            const aliases = p.news_aliases.map(searchable);
            const rank =
              name === term
                ? 0
                : name.startsWith(term)
                  ? 1
                  : aliases.some((n) => n.startsWith(term))
                    ? 2
                    : name.includes(term) ||
                        aliases.some((n) => n.includes(term))
                      ? 3
                      : -1;
            return rank < 0 ? [] : [{ p, rank }];
          })
          .sort(
            (a, b) =>
              a.rank - b.rank ||
              a.p.name.localeCompare(b.p.name) ||
              a.p.country.localeCompare(b.p.country),
          )
          .slice(0, 8)
      : [];
  function select(p: Place) {
    const already = pins.includes(p.id);
    if (!already) add(p.id);
    setNotice(
      already
        ? p.name + " is already in My places."
        : p.name + " added to My places.",
    );
    setQuery("");
    setActive(-1);
  }
  return (
    <div className="provider-search">
      <label htmlFor={id}>Add a provider</label>
      <input
        id={id}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={options.length > 0}
        aria-controls={id + "-options"}
        aria-activedescendant={options[active] ? id + "-" + active : undefined}
        placeholder="Type a provider name, e.g. E.ON"
        value={query}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setActive(-1);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setNotice("");
          setActive(-1);
          setFocused(true);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape") {
            setFocused(false);
            setActive(-1);
            return;
          }
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setFocused(true);
            setActive(
              e.key === "ArrowDown"
                ? Math.min(active + 1, options.length - 1)
                : active <= 0
                  ? options.length - 1
                  : active - 1,
            );
          }
          if (e.key === "Enter" && options.length) {
            e.preventDefault();
            select(options[active]?.p || options[0].p);
          }
        }}
      />
      <ul
        id={id + "-options"}
        role="listbox"
        aria-label="Matching providers"
        hidden={!options.length}
      >
        {options.map(({ p }, i) => (
          <li
            key={p.id}
            id={id + "-" + i}
            role="option"
            aria-selected={active === i}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => select(p)}
          >
            <span>
              <strong>{p.name}</strong>
              <small>
                {countries.find((c) => c.code === p.country)?.name ||
                  "Worldwide"}{" "}
                · {p.category}
              </small>
            </span>
            <span>{pins.includes(p.id) ? "Added" : "Add"}</span>
          </li>
        ))}
      </ul>
      <p role="status">
        {notice ||
          (focused && term && !options.length
            ? "No matching provider for your selected countries."
            : "")}
      </p>
    </div>
  );
}
