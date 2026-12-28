import type { KnowledgeContent } from "@specline/contract";

type Source = KnowledgeContent["blocks"][number]["sources"][number];

export function SourceLink({ source, repositories }: { source: Source; repositories?: Readonly<Record<string, string>> }) {
  const { repository, path, symbol, commit } = source;
  const url = repositories && Object.hasOwn(repositories, repository) ? repositories[repository] : repository;
  const repo = url?.match(/^https:\/\/github\.com\/[\w-]+\/[\w.-]+\/?$/i)
    ? url.replace(/\/$/, "").replace(/\.git$/, "")
    : undefined;
  const file = repo && repo + "/blob/" + commit + "/" + path.split("/").map(encodeURIComponent).join("/");
  const label = path.split("/").pop();
  const full = repository + " / " + path + " @ " + commit;
  return (
    <div className="k-source">
      {file ? (
        <a href={file} title={full} target="_blank" rel="noreferrer" className="k-file-link">
          <span>{label}</span>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 12l8-8M5 4h7v7" />
          </svg>
        </a>
      ) : (
        <details>
          <summary title={full}>{label} · {commit.slice(0, 7)}</summary>
          <code>{full}</code>
        </details>
      )}
      {symbol && <code className="k-symbol">{symbol}</code>}
      {source.explanation && <div className="k-explanation">{source.explanation}</div>}
    </div>
  );
}
