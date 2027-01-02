// Standard tabs of every project page (Christoph 1.1.2027: «die reiter aufräumen … für die anderen projekte auch so
// standardisieren»). At most five groups on top; a group with more than one tab shows its tabs as chips below.
// A project only shows the groups it has tabs for. The URL still names the single tab (#downwind/feedback).
export const TAB_GROUPS = [
  { id: "overview", label: "Übersicht", tabs: ["overview", "trend", "users"] },
  { id: "inbox", label: "Eingang", tabs: ["feedback", "errors", "reports", "verify"] },
  { id: "mail", label: "E-Mail", tabs: ["mail"] },
  { id: "store", label: "Store", tabs: ["store", "beta"] },
  { id: "roadmap", label: "Roadmap", tabs: ["roadmap"] },
];

// the groups of a project: each with the tabs it really has, in the order of TAB_GROUPS; unknown tabs get a group of their own
export function groupTabs(tabs) {
  const known = new Set(TAB_GROUPS.flatMap((g) => g.tabs));
  const out = TAB_GROUPS.map((g) => ({ ...g, tabs: g.tabs.filter((t) => tabs.includes(t)) })).filter((g) => g.tabs.length);
  for (const t of tabs) if (!known.has(t)) out.splice(out.length - 1, 0, { id: t, label: null, tabs: [t] });
  return out;
}

export const groupOf = (groups, tab) => groups.find((g) => g.tabs.includes(tab)) ?? groups[0];

// where a click on a group goes: the tab already open in it, else the first with something to do, else the first
export function groupTarget(g, current, count = () => 0) {
  if (g.tabs.includes(current)) return current;
  return g.tabs.find((t) => count(t) > 0) ?? g.tabs[0];
}
