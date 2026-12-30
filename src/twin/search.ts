import MiniSearch from "minisearch";
import { countContextTokens } from "../context-search/engine.js";
import type { Entry, State } from "./model.js";

export class Guidance {
  private rows = new Map<string, Entry>();
  private index = new MiniSearch({
    fields: ["title", "text", "scope", "domain"],
  });
  constructor(readonly snapshot: State) {
    for (const row of snapshot.data.entries) this.rows.set(row.id, row);
    this.index.addAll(
      snapshot.data.entries.filter(
        (r) =>
          r.status === "Active" && !["Question", "Prediction"].includes(r.kind),
      ),
    );
  }
  read(id: string) {
    return this.rows.get(id);
  }
  related(id: string) {
    const origin = this.rows.get(id);
    if (!origin) return [];
    return [...this.rows.values()].filter(
      (e) => e.related.includes(id) || origin.related.includes(e.id),
    );
  }
  search(query: string, domain?: Entry["domain"]) {
    const hits = this.index.search(query, {
      prefix: true,
      boost: { title: 3, scope: 2 },
    });
    return hits
      .map((h) => this.rows.get(h.id)!)
      .filter((r) => !domain || domain === r.domain);
  }
}

export function compact(rows: Entry[]) {
  const items = [];
  for (const { id, title, text, scope, confidence, status, kind } of rows.slice(
    0,
    3,
  )) {
    const item = {
      id,
      title,
      text: text.slice(0, 360),
      scope: scope.slice(0, 160),
      confidence,
      status,
      kind,
    };
    if (countContextTokens(JSON.stringify([...items, item])) > 400) {
      if (!items.length)
        items.push({
          ...item,
          title: title.slice(0, 60),
          text: text.slice(0, 70),
          scope: "",
        });
      break;
    }
    items.push(item);
  }
  return items;
}
