"use client";

import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Doc } from "@/lib/rag";
import Globe from "./Globe";
import { readFile } from "@/lib/read-file";

type Citation = { title: string; quote: string };
type Message = { role: "user" | "assistant"; content: string; citations: Citation[]; error?: string };
type Chat = { id: string; title: string; messages: Message[] };

const STORAGE = "ulug-ai-chats";
const NO_MESSAGES: Message[] = [];

const SAMPLE: Doc = {
  name: "Намуна: ўқув маркази.txt",
  text: `AI асослари курси 8 ҳафта давом этади. Дарслар ҳафтасига 3 марта, 2 соатдан.

Курс нархи ойига 500 000 сўм. Биринчи дарс бепул.

Курсни тугатганлар битирув лойиҳасини топширгач сертификат олади.

Талаблар: компьютердан фойдаланишни билиш. Дастурлашни билиш шарт эмас.`,
};

const SUGGESTIONS = ["Курс қанча давом этади?", "Нархи қанча?", "Сертификат бериладими?"];

const STARTERS = [
  { icon: "💻", title: "Код ёзиш", text: "React'да оддий todo компоненти ёзиб бер." },
  { icon: "🧠", title: "AI нима?", text: "AI нима? Содда тилда тушунтир." },
  { icon: "🎬", title: "Видео ғоя", text: "Reels учун 5 та видео ғоя бер." },
];

export default function Home() {
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeId, setActiveId] = useState("");
  const [docs, setDocs] = useState<Doc[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [menu, setMenu] = useState(false);
  const [listening, setListening] = useState(false);
  const loaded = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const messages = chats.find((c) => c.id === activeId)?.messages ?? NO_MESSAGES;
  const empty = messages.length === 0;

  // Чатлар тарихи шу браузерда сақланади
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const saved: Chat[] = JSON.parse(localStorage.getItem(STORAGE) ?? "[]");
        setChats((current) => [...current, ...saved]);
      } catch {}
      loaded.current = true;
    });
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!loaded.current) return;
    try {
      localStorage.setItem(STORAGE, JSON.stringify(chats.slice(0, 30)));
    } catch {}
  }, [chats]);

  useEffect(() => {
    if (messages.length) endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files];
    setNotice("Файл ўқиляпти…");
    try {
      const added = await Promise.all(list.map(async (f) => ({ name: f.name, text: await readFile(f) })));
      const next = [...docs.filter((d) => !added.some((a) => a.name === d.name)), ...added];
      if (next.reduce((sum, d) => sum + d.text.length, 0) > 200_000) {
        setNotice("Ҳужжатлар жуда катта (чегара: 200 000 белги).");
        return;
      }
      setDocs(next);
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Файлни ўқиб бўлмади.");
    }
  }

  function exportChat() {
    const text = messages
      .map((m) => `**${m.role === "user" ? "Мен" : "Ulug_AI"}:**\n\n${m.content}`)
      .join("\n\n---\n\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
    link.download = "ulug-ai-chat.md";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function run(chatId: string, history: Message[]) {
    const reply: Message = { role: "assistant", content: "", citations: [] };
    const update = () =>
      setChats((all) =>
        all.map((c) =>
          c.id === chatId
            ? { ...c, messages: [...history, { ...reply, citations: [...reply.citations] }] }
            : c,
        ),
      );
    update();
    setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          docs,
          messages: history
            .filter((m) => m.content)
            .slice(-20)
            .map(({ role, content }) => ({ role, content: content.slice(0, 20_000) })),
        }),
      });
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? "Сервер жавоб бермади.");
      }

      const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        const lines = (buffer + value).split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const event = JSON.parse(line);
          if (event.type === "text") reply.content += event.text;
          if (event.type === "reset") reply.content = "";
          if (event.type === "error") reply.error = event.text;
          if (event.type === "cite" && !reply.citations.some((c) => c.quote === event.quote)) {
            reply.citations.push({ title: event.title, quote: event.quote });
          }
        }
        update();
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        reply.error = error instanceof Error ? error.message : "Хатолик юз берди.";
        update();
      }
    } finally {
      setBusy(false);
    }
  }

  function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    const message: Message = { role: "user", content: text, citations: [] };
    const id = activeId || crypto.randomUUID?.() || String(Date.now());
    const history = [...messages, message];
    if (!activeId) {
      setActiveId(id);
      setChats((all) => [{ id, title: text.slice(0, 40), messages: history }, ...all]);
    }
    setInput("");
    run(id, history);
  }

  function regenerate() {
    if (!busy) run(activeId, messages.slice(0, -1));
  }

  function openChat(id: string) {
    abortRef.current?.abort();
    setActiveId(id);
    setMenu(false);
  }

  function listen() {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const Recognition = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Recognition) {
      setNotice("Бу браузерда овоз билан ёзиш ишламайди. Chrome'да синаб кўринг.");
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "uz-UZ";
    recognition.onresult = (e: { results: { 0: { transcript: string } }[] }) =>
      setInput((old) => `${old} ${e.results[0][0].transcript}`.trim());
    recognition.onerror = () => setNotice("Овоз эшитилмади. Микрофон рухсатини текширинг.");
    recognition.onend = () => setListening(false);
    setNotice("");
    setListening(true);
    recognition.start();
  }

  return (
    <>
      <Globe fast={busy} />
      <div
        className="flex h-dvh gap-3 p-3"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          addFiles(e.dataTransfer.files);
        }}
      >
        <aside className={`glass w-64 shrink-0 flex-col gap-2 rounded-3xl p-3 ${menu ? "fixed inset-y-3 left-3 z-10 flex !bg-black/95" : "hidden"} md:static md:flex`}>
          <button onClick={() => openChat("")} className="chip">+ Янги чат</button>
          <ul className="flex-1 space-y-1 overflow-y-auto">
            {chats.map((chat) => (
              <li key={chat.id} className={`flex items-center gap-1 rounded-xl px-2 ${chat.id === activeId ? "bg-white/10" : "hover:bg-white/5"}`}>
                <button onClick={() => openChat(chat.id)} className="min-w-0 flex-1 truncate py-2 text-left text-sm">
                  {chat.title}
                </button>
                <button
                  aria-label={`«${chat.title}» чатини ўчириш`}
                  onClick={() => {
                    if (!confirm("Бу чат ўчирилсинми? Уни қайтариб бўлмайди.")) return;
                    if (chat.id === activeId) openChat("");
                    setChats((all) => all.filter((c) => c.id !== chat.id));
                  }}
                  className="text-slate-500 hover:text-rose-400"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
          <p className="text-center text-xs uppercase tracking-[0.3em] text-slate-500">by K.Ulugbek</p>
        </aside>

        <div className="mx-auto flex min-w-0 max-w-4xl flex-1 flex-col gap-3">
          <header className="glass flex items-center gap-3 rounded-full py-2 pl-4 pr-2">
            <button aria-label="Чатлар рўйхати" onClick={() => setMenu(!menu)} className="chip md:hidden">☰</button>
            <h1 className="neon mr-auto text-xl font-black uppercase tracking-widest">Ulug_AI</h1>
            <label className="chip cursor-pointer">
              + Файл
              <input
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md,.csv"
                className="sr-only"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
            {!empty && (
              <button onClick={exportChat} aria-label="Чатни юклаб олиш" className="chip">⬇</button>
            )}
            {docs.length === 0 && (
              <button onClick={() => setDocs([SAMPLE])} className="chip hidden sm:block">Намуна</button>
            )}
          </header>

          {(docs.length > 0 || notice) && (
            <ul className="flex flex-wrap gap-2">
              {docs.map((doc) => (
                <li key={doc.name} className="chip flex max-w-full items-center gap-2">
                  <span className="truncate">📄 {doc.name}</span>
                  <button aria-label={`${doc.name} ни ўчириш`} onClick={() => setDocs(docs.filter((d) => d.name !== doc.name))}>✕</button>
                </li>
              ))}
              {notice && <li role="alert" className="text-sm text-rose-400">{notice}</li>}
            </ul>
          )}

          <main className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
            {empty && (
              <div className="flex min-h-full flex-col items-center justify-center gap-6 text-center">
                <h2 className="neon text-6xl font-black tracking-tight md:text-8xl">Ulug_AI</h2>
                <p className="text-lg text-slate-200">Сўранг. Мен жавоб бераман.</p>
                <div className="grid w-full max-w-2xl gap-3 sm:grid-cols-3">
                  {docs.length === 0
                    ? STARTERS.map((s) => (
                        <button key={s.title} onClick={() => ask(s.text)} className="card">{s.icon}<b>{s.title}</b>{s.text}</button>
                      ))
                    : SUGGESTIONS.map((s) => (
                        <button key={s} onClick={() => ask(s)} className="card">✨<b>{s}</b></button>
                      ))}
                </div>
              </div>
            )}

            {messages.map((message, i) => {
              const last = i === messages.length - 1;
              const mine = message.role === "user";
              return (
                <div key={i} className={`pop ${mine ? "flex justify-end" : ""}`}>
                  <div className={`min-w-0 max-w-[92%] break-words rounded-3xl px-5 py-3 ${mine ? "mine whitespace-pre-wrap" : "glass"}`}>
                    {mine ? (
                      message.content
                    ) : message.content ? (
                      <div className="md">
                        <Markdown remarkPlugins={[remarkGfm]} components={{ pre: CodeBlock }}>{message.content}</Markdown>
                      </div>
                    ) : !message.error && busy && last ? (
                      <span role="status" aria-label="Ўйлаяпман" className="dots"><i /><i /><i /></span>
                    ) : null}
                    {message.error && <p role="alert" className="text-rose-400">{message.error}</p>}
                    {message.citations.length > 0 && (
                      <div className="mt-3 space-y-1 border-t border-white/10 pt-2 text-sm">
                        {message.citations.map((c, n) => (
                          <details key={n}>
                            <summary className="cursor-pointer text-cyan-300">[{n + 1}] {c.title}</summary>
                            <blockquote className="mt-1 border-l-2 border-cyan-500 pl-3 text-slate-300">{c.quote}</blockquote>
                          </details>
                        ))}
                      </div>
                    )}
                    {!mine && !(busy && last) && (
                      <div className="mt-2 flex gap-3 text-xs text-slate-400">
                        {message.content && <Copy text={message.content} />}
                        {last && <button onClick={regenerate} className="hover:text-cyan-300">↻ Қайта жавоб</button>}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={endRef} />
          </main>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              ask(input);
            }}
            className="beam"
          >
            <div className="flex items-end gap-2 rounded-[1.6rem] bg-black/90 p-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    ask(input);
                  }
                }}
                aria-label="Савол"
                placeholder="Саволингизни ёзинг… (Shift+Enter: янги қатор)"
                maxLength={4000}
                rows={1}
                className="field-sizing-content max-h-40 min-w-0 flex-1 resize-none bg-transparent px-4 py-3 outline-none"
              />
              <button type="button" onClick={listen} aria-label="Овоз билан ёзиш" className={`chip h-12 ${listening ? "animate-pulse !border-rose-500" : ""}`}>🎤</button>
              {busy ? (
                <button type="button" onClick={() => abortRef.current?.abort()} aria-label="Тўхтатиш" className="send">■</button>
              ) : (
                <button disabled={!input.trim()} aria-label="Юбориш" className="send">➤</button>
              )}
            </div>
          </form>
        </div>
      </div>
    </>
  );
}

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className="hover:text-cyan-300"
    >
      {done ? "✓ Нусхаланди" : "⧉ Нусхалаш"}
    </button>
  );
}

function CodeBlock({ children }: { children?: React.ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const [done, setDone] = useState(false);
  return (
    <div className="code">
      <button
        type="button"
        onClick={async () => {
          await navigator.clipboard.writeText(ref.current?.innerText ?? "");
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }}
      >
        {done ? "✓ Нусхаланди" : "Нусхалаш"}
      </button>
      <pre ref={ref}>{children}</pre>
    </div>
  );
}
