import {
  buildMarkdownBrief,
  buildMermaidDiagram,
  computeHealthChecks,
  formatBytes,
  parseRepoInput,
  summarizeTree,
} from "./analyzer.js";

const STORAGE_KEY = "repo_xray_gh_token";
const els = {
  form: document.getElementById("analyzeForm"),
  input: document.getElementById("repoInput"),
  status: document.getElementById("statusMsg"),
  dashboard: document.getElementById("dashboard"),
  tokenBtn: document.getElementById("tokenBtn"),
  tokenDrawer: document.getElementById("tokenDrawer"),
  tokenInput: document.getElementById("tokenInput"),
  saveTokenBtn: document.getElementById("saveTokenBtn"),
  clearTokenBtn: document.getElementById("clearTokenBtn"),
  repoTitle: document.getElementById("repoTitle"),
  repoDesc: document.getElementById("repoDesc"),
  stackPills: document.getElementById("stackPills"),
  repoStats: document.getElementById("repoStats"),
  folderBars: document.getElementById("folderBars"),
  rolePills: document.getElementById("rolePills"),
  healthList: document.getElementById("healthList"),
  mermaidContainer: document.getElementById("mermaidContainer"),
  largestList: document.getElementById("largestList"),
  contributorsGrid: document.getElementById("contributorsGrid"),
  copyBriefBtn: document.getElementById("copyBriefBtn"),
  copyMermaidBtn: document.getElementById("copyMermaidBtn"),
};

let currentBrief = "";
let currentMermaid = "";

function setStatus(msg, isError = false) {
  els.status.textContent = msg;
  els.status.classList.toggle("hidden", !msg);
  els.status.classList.toggle("error", isError);
}

async function ghFetch(path) {
  const headers = { Accept: "application/vnd.github+json" };
  const token = localStorage.getItem(STORAGE_KEY);
  if (token) headers.Authorization = `token ${token}`;

  let res = await fetch(`https://api.github.com${path}`, { headers });
  if (res.status === 401 && token) {
    localStorage.removeItem(STORAGE_KEY);
    delete headers.Authorization;
    res = await fetch(`https://api.github.com${path}`, { headers });
    if (res.ok) {
      setStatus("Saved GitHub token was invalid or expired — cleared and retried anonymously.");
    }
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `GitHub API error (${res.status})`);
  }
  return res.json();
}

async function analyzeRepo(rawInput) {
  const parsed = parseRepoInput(rawInput);
  if (!parsed) {
    setStatus("Please enter a valid owner/repo or GitHub URL.", true);
    return;
  }

  setStatus(`Scanning ${parsed.owner}/${parsed.repo}...`);
  els.dashboard.classList.add("hidden");

  try {
    const repoMeta = await ghFetch(`/repos/${parsed.owner}/${parsed.repo}`);
    const branch = repoMeta.default_branch || "main";
    const [treeData, contributors] = await Promise.all([
      ghFetch(`/repos/${parsed.owner}/${parsed.repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`),
      ghFetch(`/repos/${parsed.owner}/${parsed.repo}/contributors?per_page=8`).catch(() => []),
    ]);

    const summary = summarizeTree(treeData.tree || []);
    const mermaidSrc = buildMermaidDiagram(repoMeta, summary);
    const health = computeHealthChecks(repoMeta, summary);
    currentMermaid = mermaidSrc;
    currentBrief = buildMarkdownBrief(repoMeta, summary, mermaidSrc, {
      branch,
      commitSha: treeData.sha || "",
      truncated: Boolean(treeData.truncated),
    });

    renderDashboard(repoMeta, summary, health, contributors, mermaidSrc);
    if (treeData.truncated) {
      setStatus("Partial tree: GitHub API truncated this large repository's file tree.");
    } else {
      setStatus("");
    }
    els.dashboard.classList.remove("hidden");
  } catch (err) {
    setStatus(err.message, true);
  }
}

function renderDashboard(repoMeta, summary, health, contributors, mermaidSrc) {
  els.repoTitle.textContent = repoMeta.full_name;
  els.repoDesc.textContent = repoMeta.description || "No description provided.";
  els.stackPills.innerHTML = summary.stack.map((s) => `<span class="pill">${s}</span>`).join("");
  els.repoStats.innerHTML = [
    `<span>★ ${repoMeta.stargazers_count.toLocaleString()}</span>`,
    `<span>⑂ ${repoMeta.forks_count.toLocaleString()}</span>`,
    `<span>${summary.fileCount} files</span>`,
    `<span>${formatBytes(summary.totalBytes)}</span>`,
  ].join("");

  const topFolders = summary.folders.slice(0, 8);
  const maxBytes = Math.max(1, ...topFolders.map((f) => f.bytes));
  els.folderBars.innerHTML = topFolders
    .map((f) => {
      const pct = Math.max(4, Math.round((f.bytes / maxBytes) * 100));
      return `
        <div class="bar-row">
          <div class="bar-meta"><span>${f.name}</span><span>${f.files} files · ${formatBytes(f.bytes)}</span></div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>`;
    })
    .join("");

  const roleLabels = [
    ["source", "Source"],
    ["tests", "Tests"],
    ["docs", "Docs"],
    ["config", "Config"],
    ["ci", "CI"],
  ];
  els.rolePills.innerHTML = roleLabels
    .map(([k, label]) => `<div class="role-box"><strong>${summary.roles[k] || 0}</strong><span>${label}</span></div>`)
    .join("");

  els.healthList.innerHTML = health
    .map((h) => `<li><span>${h.label}</span><span class="${h.ok ? "ok" : "bad"}">${h.ok ? "✓ Pass" : "✕ Missing"}</span></li>`)
    .join("");

  els.largestList.innerHTML = summary.largestFiles
    .map((f) => `<li><span title="${f.path}">${f.path}</span><span>${formatBytes(f.size)}</span></li>`)
    .join("");

  els.contributorsGrid.innerHTML = (Array.isArray(contributors) ? contributors : [])
    .slice(0, 8)
    .map(
      (c) => `
      <a class="contrib-card" href="${c.html_url}" target="_blank" rel="noreferrer">
        <img src="${c.avatar_url}" alt="${c.login}" loading="lazy" />
        <div><strong>${c.login}</strong><small>${c.contributions} commits</small></div>
      </a>`
    )
    .join("");

  if (window.__mermaid) {
    els.mermaidContainer.innerHTML = `<pre class="mermaid">${mermaidSrc}</pre>`;
    window.__mermaid.run({ nodes: els.mermaidContainer.querySelectorAll(".mermaid") }).catch(() => {
      els.mermaidContainer.textContent = mermaidSrc;
    });
  } else {
    els.mermaidContainer.textContent = mermaidSrc;
  }
}

els.form.addEventListener("submit", (e) => {
  e.preventDefault();
  analyzeRepo(els.input.value);
});

document.querySelectorAll(".chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    els.input.value = btn.dataset.repo;
    analyzeRepo(btn.dataset.repo);
  });
});

els.tokenBtn.addEventListener("click", () => {
  els.tokenInput.value = localStorage.getItem(STORAGE_KEY) || "";
  els.tokenDrawer.classList.toggle("hidden");
});
els.saveTokenBtn.addEventListener("click", () => {
  const val = els.tokenInput.value.trim();
  if (val) localStorage.setItem(STORAGE_KEY, val);
  els.tokenDrawer.classList.add("hidden");
});
els.clearTokenBtn.addEventListener("click", () => {
  localStorage.removeItem(STORAGE_KEY);
  els.tokenInput.value = "";
  els.tokenDrawer.classList.add("hidden");
});

els.copyBriefBtn.addEventListener("click", async () => {
  if (!currentBrief) return;
  await navigator.clipboard.writeText(currentBrief);
  els.copyBriefBtn.textContent = "Copied!";
  setTimeout(() => (els.copyBriefBtn.textContent = "Copy AI Brief (.md)"), 1500);
});

els.copyMermaidBtn.addEventListener("click", async () => {
  if (!currentMermaid) return;
  await navigator.clipboard.writeText(currentMermaid);
  els.copyMermaidBtn.textContent = "Copied!";
  setTimeout(() => (els.copyMermaidBtn.textContent = "Copy Mermaid"), 1500);
});
