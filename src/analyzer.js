/**
 * Pure analysis helpers for repo-xray (shared by browser UI and Node tests).
 */

export function parseRepoInput(raw) {
  const input = String(raw || "").trim();
  if (!input) return null;

  const urlMatch = input.match(
    /^https?:\/\/github\.com\/([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:\/.*)?$/i
  );
  if (urlMatch) {
    return { owner: urlMatch[1], repo: urlMatch[2] };
  }

  const slugMatch = input.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return { owner: slugMatch[1], repo: slugMatch[2].replace(/\.git$/i, "") };
  }
  return null;
}

const ROLE_RULES = [
  { key: "ci", label: "CI / Workflows", match: (p) => p.startsWith(".github/workflows/") },
  { key: "tests", label: "Tests", match: (p) => /(^|\/)(tests?|__tests__|spec)\//i.test(p) || /\.(test|spec)\.[a-z]+$/i.test(p) },
  { key: "docs", label: "Docs", match: (p) => p.startsWith("docs/") || /\.md$/i.test(p) },
  { key: "config", label: "Config & Manifests", match: (p) => /(package\.json|pyproject\.toml|Cargo\.toml|go\.mod|tsconfig\.json|Dockerfile|docker-compose\.ya?ml|\.eslintrc|\.prettierrc|ruff\.toml)$/i.test(p) },
  { key: "source", label: "Source Code", match: () => true },
];

export function classifyPath(path) {
  for (const rule of ROLE_RULES) {
    if (rule.match(path)) return rule.key;
  }
  return "source";
}

export function detectStack(paths) {
  const set = new Set(paths);
  const stack = [];
  const checks = [
    ["Python", (p) => p.endsWith("pyproject.toml") || p.endsWith("requirements.txt") || p.endsWith("setup.py")],
    ["TypeScript", (p) => p.endsWith("tsconfig.json") || p.endsWith(".ts") || p.endsWith(".tsx")],
    ["JavaScript / Node", (p) => p.endsWith("package.json")],
    ["Rust", (p) => p.endsWith("Cargo.toml")],
    ["Go", (p) => p.endsWith("go.mod")],
    ["Docker", (p) => /(^|\/)Dockerfile$/i.test(p) || /docker-compose\.ya?ml$/i.test(p)],
    ["GitHub Actions", (p) => p.startsWith(".github/workflows/")],
  ];
  for (const [name, fn] of checks) {
    if (paths.some(fn) || set.has(name)) {
      stack.push(name);
    }
  }
  return stack;
}

export function summarizeTree(treeItems) {
  const blobs = treeItems.filter((item) => item.type === "blob");
  const topFolders = new Map();
  const roles = { source: 0, tests: 0, docs: 0, config: 0, ci: 0 };
  let totalBytes = 0;

  for (const item of blobs) {
    const size = item.size || 0;
    totalBytes += size;
    const role = classifyPath(item.path);
    roles[role] = (roles[role] || 0) + 1;

    const parts = item.path.split("/");
    const root = parts.length > 1 ? `${parts[0]}/` : "(root)";
    const cur = topFolders.get(root) || { name: root, files: 0, bytes: 0 };
    cur.files += 1;
    cur.bytes += size;
    topFolders.set(root, cur);
  }

  const folders = [...topFolders.values()].sort((a, b) => b.bytes - a.bytes || b.files - a.files);
  const largestFiles = [...blobs]
    .sort((a, b) => (b.size || 0) - (a.size || 0))
    .slice(0, 8)
    .map((f) => ({ path: f.path, size: f.size || 0 }));

  return {
    fileCount: blobs.length,
    totalBytes,
    roles,
    folders,
    largestFiles,
    stack: detectStack(blobs.map((b) => b.path)),
  };
}

export function buildMermaidDiagram(repoMeta, summary) {
  const repoName = `${repoMeta.owner?.login || "owner"}/${repoMeta.name || "repo"}`.replace(/"/g, "'");
  const topDirs = summary.folders
    .filter((f) => f.name !== "(root)")
    .slice(0, 7);

  const lines = ["flowchart TD", `  ROOT["${repoName} (${summary.fileCount} files)"]`];
  if (summary.stack.length) {
    lines.push(`  STACK["Stack (inferred): ${summary.stack.slice(0, 4).join(", ")}"]`);
    lines.push("  ROOT -. inferred .-> STACK");
  }
  topDirs.forEach((dir, idx) => {
    const id = `D${idx}`;
    const safeName = dir.name.replace(/"/g, "'");
    lines.push(`  ${id}["${safeName} (${dir.files} files)"]`);
    lines.push(`  ROOT -. layout .-> ${id}`);
  });
  return lines.join("\n");
}

export function computeHealthChecks(repoMeta, summary) {
  return [
    { label: "README present", ok: summary.largestFiles.some((f) => /^readme/i.test(f.path)) || summary.roles.docs > 0 },
    {
      label: "License configured",
      ok: Boolean(
        (repoMeta.license && repoMeta.license.spdx_id !== "NOASSERTION") ||
          summary.folders.some((f) => /^licen[cs]es?\/?$/i.test(f.name)) ||
          summary.largestFiles.some((f) => /^(licen[cs]e|copying)/i.test(f.path))
      ),
    },
    { label: "Automated tests", ok: summary.roles.tests > 0 },
    { label: "CI workflows", ok: summary.roles.ci > 0 },
    { label: "Active (not archived)", ok: !repoMeta.archived },
  ];
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function buildMarkdownBrief(repoMeta, summary, mermaid, scanInfo = {}) {
  const fullName = repoMeta.full_name || `${repoMeta.owner?.login}/${repoMeta.name}`;
  const branch = scanInfo.branch || repoMeta.default_branch || "main";
  const commitSha = scanInfo.commitSha ? ` (\`${scanInfo.commitSha.slice(0, 7)}\`)` : "";
  const topFolders = summary.folders
    .slice(0, 8)
    .map((f) => `- \`${f.name}\`: ${f.files} files (${formatBytes(f.bytes)})`)
    .join("\n");

  return [
    `# ${fullName} — Architecture Brief`,
    "",
    repoMeta.description ? `> ${repoMeta.description}` : "",
    "",
    `- **Scanned Snapshot:** \`${branch}\`${commitSha}`,
    scanInfo.truncated ? "- **Warning:** Partial tree (GitHub API truncated large repository tree)" : "",
    `- **Stars:** ${repoMeta.stargazers_count ?? 0} | **Forks:** ${repoMeta.forks_count ?? 0} | **Open Issues:** ${repoMeta.open_issues_count ?? 0}`,
    `- **Default Branch:** \`${repoMeta.default_branch || "main"}\` | **License:** ${repoMeta.license?.spdx_id || "None"}`,
    `- **Detected Stack:** ${summary.stack.join(", ") || "Unknown"}`,
    `- **Files:** ${summary.fileCount} (${formatBytes(summary.totalBytes)})`,
    "",
    "## Top Directories",
    topFolders,
    "",
    "## Architecture Diagram",
    "```mermaid",
    mermaid,
    "```",
  ]
    .filter((line, i, arr) => !(line === "" && arr[i - 1] === ""))
    .join("\n");
}
