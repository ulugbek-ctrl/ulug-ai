// RAG нинг "R" қисми: ҳужжатларни бўлакларга бўлиш ва саволга мосини топиш (BM25).

export type Doc = { name: string; text: string };
export type Chunk = { title: string; text: string };

const CHUNK_SIZE = 900;

export function chunkDocs(docs: Doc[]): Chunk[] {
  return docs.flatMap((doc) => {
    const parts: string[] = [];
    let current = "";
    for (const paragraph of doc.text.split(/\n\s*\n/)) {
      // Жуда узун хатбошини ҳам бўлаклаймиз
      for (let i = 0; i < paragraph.length; i += CHUNK_SIZE) {
        const piece = paragraph.slice(i, i + CHUNK_SIZE).trim();
        if (!piece) continue;
        if (current && current.length + piece.length > CHUNK_SIZE) {
          parts.push(current);
          current = "";
        }
        current += (current ? "\n\n" : "") + piece;
      }
    }
    if (current) parts.push(current);
    return parts.map((text, i) => ({ title: `${doc.name} — ${i + 1}-қисм`, text }));
  });
}

// Ўзбек тилида қўшимчалар кўп, шунинг учун сўзнинг биринчи 5 ҳарфи олинади
function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((word) => word.length > 1)
    .map((word) => word.slice(0, 5));
}

export function retrieve(chunks: Chunk[], query: string, limit = 5): Chunk[] {
  const tokens = chunks.map((c) => tokenize(c.text));
  const avgLength = tokens.reduce((sum, t) => sum + t.length, 0) / (tokens.length || 1);
  const terms = [...new Set(tokenize(query))];

  const frequency = new Map(
    terms.map((term) => [term, tokens.filter((t) => t.includes(term)).length]),
  );

  const scored = chunks.map((chunk, i) => {
    let score = 0;
    for (const term of terms) {
      const tf = tokens[i].filter((t) => t === term).length;
      if (!tf) continue;
      const n = frequency.get(term)!;
      const idf = Math.log(1 + (chunks.length - n + 0.5) / (n + 0.5));
      score += (idf * tf * 2.2) / (tf + 1.2 * (0.25 + (0.75 * tokens[i].length) / avgLength));
    }
    return { chunk, score };
  });

  const found = scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
  // Ҳеч нарса мос келмаса (масалан "қисқача айтиб бер"), бошидаги бўлаклар олинади
  return found.length ? found.slice(0, limit).map((s) => s.chunk) : chunks.slice(0, limit);
}
