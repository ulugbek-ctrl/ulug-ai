// Оддий сўров чегараси (хотирада). Serverless'да ҳар бир нусха алоҳида санайди,
// шунинг учун бу биринчи ҳимоя, холос.
const WINDOW = 60_000;
const PER_IP = 8;
const PER_DAY = 400;

const hits = new Map<string, number[]>();
let day = "";
let total = 0;

export function allow(ip: string): boolean {
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    total = 0;
    hits.clear();
  }
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW);
  if (recent.length >= PER_IP || total >= PER_DAY) return false;
  hits.set(ip, [...recent, now]);
  total++;
  return true;
}