// Invented sample orders for ?demo (no real customers).
const at = (days) => new Date(Date.now() - days * 864e5).toISOString();
let rows = [
  { id: "DH-20261222-7QK2", status: "paid", customer: "Muster Anna", note: "Geschenk, bis 15.1.", print_file: null, created_at: at(2), updated_at: at(1),
    spec: { v: 1, id: "DH-20261222-7QK2", product: "pair", format: "40x30", kind: "luftbild", bbox: [8.2551, 47.5402, 8.2689, 47.5468], zoom: 15.4, frame: "natur", text: "Unser Dorf", price: 108,
      years: [{ label: "1930", layer: "ch.swisstopo.lubis-luftbilder_schwarzweiss", time: "1930" }, { label: "heute", layer: "ch.swisstopo.swissimage-product", time: "current" }] } },
  { id: "DH-20261224-W3B7", status: "reserved", source: "web", seen_at: null, customer: "Beispiel Lea <lea@example.ch>", note: "", print_file: null, created_at: at(0.1), updated_at: at(0.1),
    spec: { v: 1, id: "DH-20261224-W3B7", product: "single", format: "50x70", kind: "luftbild", bbox: [8.5401, 47.4502, 8.5652, 47.4633], zoom: 14.6, frame: "schwarz", text: null, price: 139, link: "https://setqnh.ch/zeitreise/#z=14.6&lat=47.4567&lon=8.5526",
      years: [{ label: "1946", layer: "ch.swisstopo.lubis-luftbilder_schwarzweiss", time: "1946" }] } },
  { id: "DH-20261223-B81D", status: "reserved", customer: "beispiel@example.ch", note: "", print_file: null, created_at: at(1), updated_at: at(1),
    spec: { v: 1, id: "DH-20261223-B81D", product: "single", format: "30x40", kind: "karte", bbox: [7.4301, 46.9431, 7.4552, 46.9532], zoom: 14.2, frame: "none", text: null, price: 39,
      years: [{ label: "1956", layer: "ch.swisstopo.zeitreihen", time: "19561231" }] } },
  { id: "DH-20261220-3MZ9", status: "shipped", customer: "Beispiel Max", note: "", print_file: "C:\\QNH\\02_Apps\\Zeitreise-Web\\druck\\DH-20261220-3MZ9.pdf", created_at: at(4), updated_at: at(3),
    spec: { v: 1, id: "DH-20261220-3MZ9", product: "book", format: "20x20", kind: "karte", bbox: [8.5301, 47.3681, 8.5552, 47.3812], zoom: 14.0, frame: null, text: null, price: 69,
      years: Array.from({ length: 12 }, (_, i) => ({ label: String(1880 + i * 12), layer: "ch.swisstopo.zeitreihen", time: `${1880 + i * 12}1231` })) } },
];
const copy = (r) => JSON.parse(JSON.stringify(r));
export const orders = async () => rows.map(copy);
export async function addOrder(o) {
  if (rows.some((r) => r.id === o.id)) throw Object.assign(new Error("duplicate key"), { code: "23505" });
  const r = { status: "reserved", print_file: null, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...o };
  rows = [r, ...rows];
  return copy(r);
}
export async function updateOrder(id, patch) {
  rows = rows.map((r) => (r.id === id ? { ...r, ...patch, updated_at: new Date().toISOString() } : r));
  return copy(rows.find((r) => r.id === id));
}
export async function deleteOrder(id) { rows = rows.filter((r) => r.id !== id); }
