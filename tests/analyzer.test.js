import test from "node:test";
import assert from "node:assert/strict";

import {
  buildMarkdownBrief,
  buildMermaidDiagram,
  classifyPath,
  computeHealthChecks,
  detectStack,
  formatBytes,
  parseRepoInput,
  summarizeTree,
} from "../src/analyzer.js";

test("parseRepoInput parses URLs, .git URLs, and owner/repo slugs", () => {
  assert.deepEqual(parseRepoInput("fastapi/fastapi"), { owner: "fastapi", repo: "fastapi" });
  assert.deepEqual(parseRepoInput("https://github.com/vitejs/vite"), { owner: "vitejs", repo: "vite" });
  assert.deepEqual(parseRepoInput("https://github.com/5UM-4N/repo-xray.git"), { owner: "5UM-4N", repo: "repo-xray" });
  assert.equal(parseRepoInput("not a repo"), null);
});

test("classifyPath and detectStack categorize repo structure", () => {
  assert.equal(classifyPath(".github/workflows/ci.yml"), "ci");
  assert.equal(classifyPath("tests/unit/test_a.py"), "tests");
  assert.equal(classifyPath("docs/guide.md"), "docs");
  assert.equal(classifyPath("pyproject.toml"), "config");
  assert.equal(classifyPath("src/app.py"), "source");

  const stack = detectStack(["pyproject.toml", "src/app.ts", ".github/workflows/ci.yml"]);
  assert.ok(stack.includes("Python"));
  assert.ok(stack.includes("TypeScript"));
  assert.ok(stack.includes("GitHub Actions"));
});

test("summarizeTree, buildMermaidDiagram, health checks, and markdown brief", () => {
  const tree = [
    { path: "README.md", type: "blob", size: 1200 },
    { path: "pyproject.toml", type: "blob", size: 400 },
    { path: "src/main.py", type: "blob", size: 2500 },
    { path: "tests/test_main.py", type: "blob", size: 900 },
    { path: ".github/workflows/ci.yml", type: "blob", size: 300 },
    { path: "src", type: "tree" },
  ];
  const meta = {
    full_name: "acme/demo",
    name: "demo",
    owner: { login: "acme" },
    description: "Demo project",
    stargazers_count: 42,
    forks_count: 5,
    open_issues_count: 2,
    default_branch: "main",
    archived: false,
    license: { spdx_id: "MIT" },
  };

  const summary = summarizeTree(tree);
  assert.equal(summary.fileCount, 5);
  assert.equal(summary.totalBytes, 5300);
  assert.equal(summary.roles.tests, 1);
  assert.equal(summary.roles.ci, 1);
  assert.equal(formatBytes(5300), "5.2 KB");

  const mermaid = buildMermaidDiagram(meta, summary);
  assert.match(mermaid, /^flowchart TD/);
  assert.match(mermaid, /acme\/demo \(5 files\)/);

  const health = computeHealthChecks(meta, summary);
  assert.equal(health.every((h) => h.ok), true);

  const brief = buildMarkdownBrief(meta, summary, mermaid);
  assert.match(brief, /# acme\/demo — Architecture Brief/);
  assert.match(brief, /```mermaid/);
});
