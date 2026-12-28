import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import type { Part } from "@specline/contract";
import { Chapters, ChapterJump } from "./Chapters";
import "./spec-reader.css";

interface Topic {
  id: string;
  title: string;
  element: HTMLElement;
}

// Read the rendered headings so Markdown formatting, code fences and live diffs use
// exactly the same parsing as the article. Never split the text used to anchor quotes.
function topicsIn(body: HTMLElement) {
  const topics: Topic[] = [];
  const seen = new Set<string>();
  for (const section of body.querySelectorAll<HTMLElement>("[data-spec-section]")) {
    const headings = section.querySelectorAll<HTMLElement>(".md > h2:not(.blk-before *)");
    const add = (element: HTMLElement, title: string, key: string) => {
      let id = key;
      for (let i = 2; seen.has(id); i++) id = key + "-" + i;
      seen.add(id);
      topics.push({ element, title, id });
    };
    if (section.hasAttribute("data-summary") && headings.length) {
      for (const heading of headings) {
        const label = heading.cloneNode(true) as HTMLElement;
        label.querySelectorAll("del").forEach(node => node.remove());
        add(heading, label.textContent?.trim() ?? "", heading.id || "topic");
      }
    } else {
      add(section, section.dataset.title!, section.dataset.specSection!);
    }
  }
  return topics;
}

export function SpecReader({ title, summary, revision, children }: {
  title: string; summary?: string; revision: number; children: ReactNode;
}) {
  const params = useParams({ from: "/$workspace/specs/$slug" });
  const search = useSearch({ from: "/$workspace/specs/$slug" }) as { topic?: string; part?: Part; section?: string; thread?: string };
  const navigate = useNavigate();
  const body = useRef<HTMLElement>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [active, setActive] = useState(0);
  useLayoutEffect(() => {
    const next = topicsIn(body.current!);
    setTopics(previous => previous.length === next.length && previous.every((t, i) =>
      t.element === next[i]?.element && t.title === next[i]?.title && t.id === next[i]?.id) ? previous : next);
  }, [children]);

  const firstLoad = useRef(true);
  const lastDestination = useRef<string | undefined>(undefined);
  const scroll = (element: HTMLElement, initial = false) => {
    const el = body.current!;
    el.scrollBy({ behavior: initial ? "instant" : "auto", top: element.getBoundingClientRect().top - el.getBoundingClientRect().top });
  };
  useLayoutEffect(() => {
    if (search.thread || !topics.length) return;
    const destination = search.topic ?? (search.section || search.part ? [search.part, search.section].join("/") : undefined);
    if (!firstLoad.current && destination === lastDestination.current) return;
    if (!destination && lastDestination.current) body.current!.scrollTo({ top: 0 });
    const target = topics.find(t => t.id === search.topic)?.element ??
      (search.part || search.section ? Array.from(body.current!.querySelectorAll<HTMLElement>("[data-spec-section]")).find(el => {
        const [part, section] = el.dataset.specSection!.split("/");
        return (!search.part || search.part === part) && (!search.section || search.section === section);
      }) : undefined);
    if (target) {
      scroll(target, firstLoad.current);
      if (firstLoad.current) setActive(Math.max(0, topics.findIndex(t => t.element === target)));
    }
    if (!destination || target) lastDestination.current = destination;
    firstLoad.current = false;
  }, [topics, search.topic, search.part, search.section, search.thread]);

  const track = () => {
    const top = body.current!.getBoundingClientRect().top;
    let index = 0;
    topics.forEach(({ element }, i) => {
      if (element.getBoundingClientRect().top <= top + 42) index = i;
    });
    setActive(index);
  };
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => {
      const el = body.current!;
      const last = topics.at(-1)?.element;
      if (last) {
        const article = el.querySelector("article")!;
        const below = article.getBoundingClientRect().bottom - last.getBoundingClientRect().top
          - parseFloat(getComputedStyle(article).paddingBottom);
        article.style.setProperty("--topic-space", Math.max(0, Math.ceil(el.clientHeight - below)) + "px");
      }
      track();
    });
    observer.observe(body.current!);
    observer.observe(body.current!.querySelector("article")!);
    return () => observer.disconnect();
  }, [topics]);

  const jump = (index: number) => {
    const target = topics[index]!;
    if (target.id === search.topic && !search.thread) scroll(target.element);
    else void navigate({ to: "/$workspace/specs/$slug", params, search: { ...search, topic: target.id, part: undefined, section: undefined, thread: undefined }, resetScroll: false });
  };
  const navigation = { blocks: topics, active, jump };
  return (
    <div className="wrap knowledge spec-page">
      <div className="k-layout">
        <nav aria-label="Specification">
          <Chapters {...navigation} revision={revision} label="In this document" />
        </nav>
        {topics.length > 0 && <ChapterJump {...navigation} />}
        <main ref={body} className="k-body" onScroll={track}>
          <article>
            <div className="k-crumbs"><Link to="/$workspace/specs" params={{ workspace: params.workspace }}>Documents</Link></div>
            <h1>{title}</h1>
            {summary && <p className="spec-summary">{summary}</p>}
            {children}
          </article>
        </main>
      </div>
    </div>
  );
}
