// PDF, Word ва матн файлларидан матн олиш. Ҳаммаси браузернинг ўзида бажарилади.
export async function readFile(file: File): Promise<string> {
  if (file.size > 10_000_000) throw new Error(`${file.name}: файл 10 МБдан катта.`);
  const name = file.name.toLowerCase();
  let text: string;
  if (name.endsWith(".pdf")) {
    const { extractText } = await import("unpdf");
    const result = await extractText(new Uint8Array(await file.arrayBuffer()), { mergePages: false });
    text = result.text.join("\n\n");
  } else if (name.endsWith(".docx")) {
    const mammoth = await import("mammoth");
    text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
  } else if (/\.(txt|md|csv)$/.test(name)) {
    text = await file.text();
  } else {
    throw new Error(`${file.name}: бу турдаги файл ўқилмайди.`);
  }
  if (!text.trim()) throw new Error(`${file.name}: матн топилмади (сканер қилинган расм бўлиши мумкин).`);
  return text;
}