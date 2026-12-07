"use strict";

const pageRoot = document.documentElement;
const promptEditorMode = "promptEditor" in pageRoot.dataset;

if (!promptEditorMode && !("methodEditor" in pageRoot.dataset)) {
  const sections = [...document.querySelectorAll("#main > section")];
  const sectionLinks = document.querySelectorAll(".site-nav a");
  let sectionFrame = 0;

  function visibleSection() {
    const top = parseFloat(getComputedStyle(pageRoot).scrollPaddingTop);
    if (scrollY + innerHeight >= pageRoot.scrollHeight - 1) {
      // The page can end before a requested section reaches the fixed header.
      const target = sections.find(section => `#${section.id}` === location.hash);
      if (target && target.getBoundingClientRect().top >= top - 1) return target;
      return sections.at(-1);
    }
    const readingLine = top + 32;
    return sections.find(section => {
      const bounds = section.getBoundingClientRect();
      return bounds.top <= readingLine && bounds.bottom > readingLine;
    });
  }

  function updateSectionLinks() {
    sectionFrame = 0;
    const id = visibleSection()?.id;
    for (const link of sectionLinks) {
      if (id && link.hash === `#${id}`) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }

  function queueSectionUpdate() {
    if (!sectionFrame) sectionFrame = requestAnimationFrame(updateSectionLinks);
  }

  window.addEventListener("scroll", queueSectionUpdate, { passive: true });
  window.addEventListener("resize", queueSectionUpdate);
  window.addEventListener("hashchange", queueSectionUpdate);
  queueSectionUpdate();
}

for (const tabSet of document.querySelectorAll("[data-tabs]")) {
  const tabList = tabSet.querySelector(':scope > [role="tablist"]');
  const tabs = [...tabList.querySelectorAll('[role="tab"]')];

  function activate(selected, focus = false) {
    for (const tab of tabs) {
      const active = tab === selected;
      const panel = document.getElementById(tab.getAttribute("aria-controls"));
      tab.tabIndex = active ? 0 : -1;
      tab.setAttribute("aria-selected", String(active));
      panel.hidden = !active;
      if (!active) {
        for (const video of panel.querySelectorAll("video")) suspendVideo(video);
      }
    }
    if (focus) selected.focus();
  }

  tabList.addEventListener("click", (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) activate(tab);
  });
  tabList.addEventListener("keydown", (event) => {
    const current = tabs.indexOf(event.target);
    if (current < 0) return;
    const next = {
      ArrowLeft: (current + tabs.length - 1) % tabs.length,
      ArrowRight: (current + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    activate(tabs[next], true);
  });
}

for (const table of document.querySelectorAll("[data-sortable]")) {
  const headers = [...table.querySelectorAll("th[data-order]")];
  for (const header of headers) {
    const preferred = header.dataset.order;
    const opposite = preferred === "ascending" ? "descending" : "ascending";
    const column = header.cellIndex;
    const value = (row) => Number(row.cells[column].textContent);
    const preferredSign = preferred === "ascending" ? 1 : -1;
    const button = document.createElement("button");
    const metric = header.textContent.trim().replace(/\s+[\u2191\u2193]$/, "");
    const preference = preferred === "ascending" ? "Lower is better" : "Higher is better";
    button.type = "button";
    button.className = "sort-button";
    button.textContent = metric;
    button.setAttribute("aria-label", `Sort baselines by ${metric}`);
    button.title = preference;
    button.setAttribute("aria-description", preference);
    header.replaceChildren(button);

    for (const body of table.tBodies) {
      const scores = [...new Set(Array.from(body.rows, value))].sort((a, b) => preferredSign * (a - b));
      for (const row of body.rows) {
        row.cells[column].classList.toggle("runner-up", value(row) === scores[1]);
      }
    }

    function sort(direction) {
      const sign = direction === "ascending" ? 1 : -1;
      for (const body of table.tBodies) {
        const rows = [...body.rows];
        const ours = rows.filter(row => row.classList.contains("ours"));
        const baselines = rows.filter(row => !row.classList.contains("ours"));
        baselines.sort((a, b) => sign * (value(a) - value(b)));
        body.append(...ours, ...baselines);
      }
      const active = table.querySelector("th[data-sort-direction]");
      if (active) {
        delete active.dataset.sortDirection;
        active.removeAttribute("aria-sort");
        const previousButton = active.querySelector(".sort-button");
        previousButton.setAttribute("aria-description", previousButton.title);
      }
      header.dataset.sortDirection = direction;
      header.setAttribute("aria-sort", "other");
      button.setAttribute("aria-description", `${preference}. Baselines sorted ${direction === "ascending" ? "low to high" : "high to low"}.`);
    }

    button.addEventListener("click", () => {
      sort(header.dataset.sortDirection === preferred ? opposite : preferred);
    });
    if (header.hasAttribute("data-default-sort")) sort(preferred);
  }
}

{
  const copy = document.getElementById("copy-bibtex");
  const citation = document.getElementById("bibtex-content");
  const status = document.getElementById("bibtex-status");
  const icon = copy.querySelector("use");
  let reset;

  copy.addEventListener("click", async () => {
    const text = citation.textContent;
    let copied = false;
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {}
    }

    // The local preview is also served over plain HTTP on the intranet.
    if (!copied) {
      const field = document.createElement("textarea");
      field.value = text;
      field.readOnly = true;
      field.className = "visually-hidden";
      document.body.append(field);
      field.select();
      try {
        copied = document.execCommand("copy");
      } catch {} finally {
        field.remove();
        copy.focus({ preventScroll: true });
      }
    }

    if (!copied) {
      const range = document.createRange();
      range.selectNodeContents(citation);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }

    clearTimeout(reset);
    status.textContent = copied ? "BibTeX copied." : "BibTeX selected for manual copy.";
    copy.title = status.textContent;
    copy.toggleAttribute("data-copied", copied);
    icon.setAttribute("href", copied ? "#icon-check" : "#icon-copy");
    reset = setTimeout(() => {
      copy.title = "Copy BibTeX";
      copy.removeAttribute("data-copied");
      icon.setAttribute("href", "#icon-copy");
      status.textContent = "";
    }, 2000);
  });
}

const lightbox = document.querySelector(".lightbox");
const lightboxImage = lightbox.querySelector("img");
let opener;

document.addEventListener("click", (event) => {
  const link = event.target.closest("[data-zoom]");
  if (!link || !lightbox.showModal || event.button !== 0 ||
      event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  opener = link;
  lightbox.querySelector("h2").textContent = link.dataset.title;
  lightboxImage.alt = link.dataset.alt ?? link.querySelector("img").alt;
  lightboxImage.src = link.href;
  lightbox.showModal();
});
lightbox.addEventListener("click", (event) => {
  if (event.target !== lightbox) return;
  const { top, right, bottom, left } = lightbox.getBoundingClientRect();
  if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) {
    lightbox.close();
  }
});
lightbox.addEventListener("close", () => opener?.focus());

const $ = (selector) => document.querySelector(selector);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const wallToggle = $("#wall-toggle");
const wall = $(".cinema-hero");
const wallGrid = wall.querySelector(".wall-grid");
const wallTracks = [...wallGrid.children];
const visibleWallVideos = new Set();
const wallVideos = new Set(wallGrid.querySelectorAll(".wall-video"));
let wallPaused = reduced.matches;
let wallVisible = true;

function updateFeaturePlayback() {
  const active = !wallPaused && wallVisible && !document.hidden;
  wall.classList.toggle("wall-paused", !active);
  for (const video of wallVideos) {
    if (active && visibleWallVideos.has(video)) {
      if (!video.hasAttribute("src")) video.src = video.dataset.src;
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }
  wallToggle.setAttribute("aria-pressed", String(wallPaused));
  wallToggle.setAttribute("aria-label", wallPaused ? "Play background animation" : "Pause background animation");
  wallToggle.querySelector("use").setAttribute("href", wallPaused ? "#icon-play" : "#icon-pause");
}
wallToggle.addEventListener("click", () => {
  wallPaused = !wallPaused;
  updateFeaturePlayback();
});
reduced.addEventListener("change", () => {
  wallPaused = reduced.matches;
  updateFeaturePlayback();
});
document.addEventListener("visibilitychange", updateFeaturePlayback);
new IntersectionObserver(([entry]) => {
  wallVisible = entry.isIntersecting;
  updateFeaturePlayback();
}).observe(wall);

// Preload and play tiles before scrolling brings them into the visible wall.
const tileObserver = new IntersectionObserver(entries => {
  for (const {target, isIntersecting} of entries) {
    if (!wallVideos.has(target)) continue;
    if (isIntersecting) visibleWallVideos.add(target);
    else visibleWallVideos.delete(target);
  }
  updateFeaturePlayback();
}, {root: $(".hero-wall"), rootMargin: "200px"});
for (const video of wallVideos) tileObserver.observe(video);

function fitWallTracks() {
  const gridWidth = wallGrid.clientWidth;
  if (!gridWidth) return;
  const groupCounts = wallTracks.map(track => Math.ceil(gridWidth / track.offsetWidth) + 1);
  wallTracks.forEach((track, index) => {
    const groupCount = groupCounts[index];
    if (!Number.isFinite(groupCount)) return;
    while (track.children.length < groupCount) {
      const group = track.firstElementChild.cloneNode(true);
      group.style.setProperty("--wall-copy", track.children.length);
      const videos = group.querySelectorAll(".wall-video");
      for (const video of videos) video.removeAttribute("src");
      track.append(group);
      for (const video of videos) {
        wallVideos.add(video);
        tileObserver.observe(video);
      }
    }
    while (track.children.length > groupCount) {
      const group = track.lastElementChild;
      for (const video of group.querySelectorAll(".wall-video")) {
        tileObserver.unobserve(video);
        visibleWallVideos.delete(video);
        wallVideos.delete(video);
        video.pause();
      }
      group.remove();
    }
  });
}

fitWallTracks();
const wallSizeObserver = new ResizeObserver(fitWallTracks);
wallSizeObserver.observe(wallGrid);
for (const track of wallTracks) wallSizeObserver.observe(track);
updateFeaturePlayback();

function mediaUrl(sample) {
  return location.protocol === "file:" ? sample.src.replace(/^(video|images)\//, "media/") : sample.src;
}
function posterOf(sample) {
  return "assets/posters/" + sample.src.split("/").slice(1).join("-").replace(/\.[^.]+$/, ".jpg");
}

const preloadObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    entry.target.preload = "metadata";
    preloadObserver.unobserve(entry.target);
  }
}, { rootMargin: "200px" });

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const visibleFraction = 0.25;
const suspendedVideos = new WeakSet();
const manuallyPausedVideos = new WeakSet();

function suspendVideo(video) {
  if (video.paused) return;
  suspendedVideos.add(video);
  video.pause();
}

const playbackObserver = new IntersectionObserver((entries) => {
  for (const { target: video, intersectionRatio } of entries) {
    if (document.hidden || intersectionRatio < visibleFraction || video.closest("[hidden]")) {
      suspendVideo(video);
    } else if (!reducedMotion.matches && !manuallyPausedVideos.has(video) && video.paused) {
      video.play().catch(() => {});
    }
  }
}, { threshold: visibleFraction });

const comparisonSettingLabels = {
  t2v: "Text-to-Video",
  t2i: "Text-to-Image",
  cf: "Causal-Forcing",
  sf: "Self-Forcing",
};

const comparisonModelOrders = {
  t2v: ["DMAD", "DMD2", "rCM", "Noise Forcing"],
  t2i: ["Decoupled DMD", "DMAD", "DMD2", "Noise Forcing"],
  sf: ["Self-Forcing", "Mask Forcing + SF", "DFD + SF", "Noise Forcing + SF"],
  cf: ["Causal-Forcing", "Mask Forcing + CF", "Noise Forcing + CF"],
};

const imageComparisonOrder = [
  "Prompt 01", "Prompt 02", "Prompt 03", "Prompt 11", "Prompt 12", "Prompt 07",
  "Prompt 08", "Prompt 09", "Prompt 10", "Prompt 14", "Prompt 15", "Prompt 16",
  "Prompt 17", "Prompt 18", "Prompt 19", "Prompt 20", "Prompt 04", "Prompt 06",
];

function sortComparisonSamples(samples, setting) {
  const order = comparisonModelOrders[setting] || [];
  const rank = ({ label, ours }) => {
    const index = order.indexOf(label);
    return ours ? order.length + 1 : index < 0 ? order.length : index;
  };
  return [...samples].sort((a, b) => rank(a) - rank(b));
}

function comparisonModelLabel(label) {
  return label.replace(/ \+ (CF|SF)$/, (_, key) => ` + ${comparisonSettingLabels[key.toLowerCase()]}`);
}

function videoCard(clip) {
  const card = document.createElement("figure");
  card.className = "sample video-sample";
  const video = document.createElement("video");
  video.controls = true;
  video.playsInline = true;
  video.muted = true;
  video.loop = true;
  video.preload = "none";
  video.width = 832;
  video.height = 480;
  video.setAttribute("aria-label", `${comparisonModelLabel(clip.label)} output`);
  video.src = mediaUrl(clip);
  video.poster = posterOf(clip);

  // A viewport pause should resume on return, but a manual pause should not.
  video.addEventListener("pause", () => {
    if (!suspendedVideos.delete(video)) manuallyPausedVideos.add(video);
  });
  video.addEventListener("play", () => manuallyPausedVideos.delete(video));

  card.append(video);
  preloadObserver.observe(video);
  playbackObserver.observe(video);
  return card;
}

function comparisonPlayback(button, videos) {
  const isPlaying = (video) => !video.paused && !video.ended;
  const label = button.querySelector("span");
  const icon = button.querySelector("use");
  function updateButton() {
    const playing = videos.some(isPlaying);
    label.textContent = playing ? "Pause all" : "Play all";
    button.title = label.textContent;
    icon.setAttribute("href", playing ? "#icon-pause" : "#icon-play");
  }

  for (const video of videos) {
    for (const event of ["play", "pause", "ended", "error"]) {
      video.addEventListener(event, updateButton);
    }
  }

  const leader = videos[0];
  leader.addEventListener("timeupdate", () => {
    if (leader.paused || !Number.isFinite(leader.duration)) return;
    for (const follower of videos.slice(1)) {
      if (!follower.paused && !follower.seeking && Math.abs(follower.currentTime - leader.currentTime) > 0.14) {
        follower.currentTime = Math.min(leader.currentTime, follower.duration || leader.currentTime);
      }
    }
  });
  button.addEventListener("click", () => {
    if (videos.some(isPlaying)) {
      for (const video of videos) {
        manuallyPausedVideos.add(video);
        video.pause();
      }
    } else {
      const start = videos.some((video) => video.ended) ? 0 : videos[0].currentTime;
      for (const video of videos) {
        video.currentTime = start;
        video.play().catch(updateButton);
      }
    }
    updateButton();
  });
}

const groupTemplate = document.getElementById("comparison-group-template");
const imageSampleTemplate = document.getElementById("image-sample-template");
const carouselTemplate = document.getElementById("comparison-carousel-template");
const comparisonLayoutTemplate = document.getElementById("comparison-layout-template");
function imageCard(sample) {
  const card = imageSampleTemplate.content.firstElementChild.cloneNode(true);
  const link = card.querySelector("a");
  const img = card.querySelector("img");
  link.href = mediaUrl(sample);
  link.dataset.title = sample.label;
  img.src = mediaUrl(sample);
  img.alt = `${sample.label} output`;
  return card;
}

function promptHighlightKey({ setting, title, prompt }) {
  return JSON.stringify([setting, title, prompt]);
}

function mergePromptRanges(ranges) {
  const merged = [];
  for (const [start, end] of [...ranges].sort(([a], [b]) => a - b)) {
    const last = merged.at(-1);
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

function readPromptHighlights(config) {
  if (config?.version !== 1 || !Array.isArray(config.highlights)) throw new Error("Invalid highlight config");
  const entries = new Map();
  for (const entry of config.highlights) {
    const { setting, title, prompt, ranges } = entry || {};
    if (!Object.hasOwn(comparisonSettingLabels, setting) || typeof title !== "string" ||
        typeof prompt !== "string" || !Array.isArray(ranges) || !ranges.every(range =>
          Array.isArray(range) && range.length === 2 && range.every(Number.isSafeInteger) &&
          range[0] >= 0 && range[0] < range[1] && range[1] <= prompt.length)) {
      throw new Error("Invalid highlight entry");
    }
    if (ranges.length) entries.set(promptHighlightKey(entry), { setting, title, prompt, ranges: mergePromptRanges(ranges) });
  }
  return entries;
}

function renderPromptText(element, value, ranges = []) {
  const content = document.createDocumentFragment();
  let last = 0;
  for (const [start, end] of ranges) {
    const mark = document.createElement("span");
    mark.className = "prompt-highlight";
    mark.textContent = value.slice(start, end);
    content.append(value.slice(last, start), mark);
    last = end;
  }
  content.append(value.slice(last));
  element.replaceChildren(content);
}

const publishedPromptHighlights = (() => {
  try {
    return readPromptHighlights(JSON.parse($("#published-prompt-highlights").textContent));
  } catch {
    return new Map();
  }
})();

const promptEditor = promptEditorMode ? initPromptEditor() : null;

function initPromptEditor() {
  const storageKey = "noise-forcing-prompt-highlights-v1";
  const toolbar = $("#prompt-editor-tools");
  const draftStatus = $("#prompt-draft-status");
  const file = $("#prompt-config-file");
  const rows = [];
  let draft = new Map(publishedPromptHighlights);

  try {
    const saved = localStorage.getItem(storageKey);
    if (saved) draft = readPromptHighlights(JSON.parse(saved));
  } catch { /* Keep the published baseline if a local draft is unavailable. */ }

  const title = $("#gallery-title");
  title.textContent = "提示词标红编辑器";
  title.lang = "zh-CN";
  toolbar.hidden = false;
  $("#gallery-tab-image").click();

  const config = () => ({ version: 1, highlights: [...draft.values()] });
  function saveDraft(message) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(config()));
      draftStatus.textContent = message;
    } catch {
      draftStatus.textContent = "无法保存到浏览器，可导出配置";
    }
  }

  function renderRow({ key, record, text, status }) {
    renderPromptText(text, record.prompt, draft.get(key)?.ranges);
    status.textContent = "";
  }

  function selectedPromptRange(text) {
    const selection = document.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
    const selected = selection.getRangeAt(0);
    if (!text.contains(selected.startContainer) || !text.contains(selected.endContainer)) return null;
    const value = selected.toString();
    const trimmed = value.trim();
    if (!trimmed) return null;

    // Measure from the beginning of the prompt even if it contains several red spans.
    const prefix = document.createRange();
    prefix.selectNodeContents(text);
    prefix.setEnd(selected.startContainer, selected.startOffset);
    const start = prefix.toString().length + value.indexOf(trimmed);
    return [start, start + trimmed.length];
  }

  function changeSelection({ key, record, status }, mark, selection) {
    if (!selection) {
      status.textContent = "请在本条提示词内选中文字";
      return;
    }
    const [start, end] = selection;
    const marks = draft.get(key)?.ranges || [];
    if (!mark && !marks.some(([from, to]) => start < to && from < end)) {
      status.textContent = "选中的文字没有标红";
      return;
    }
    const ranges = mark ? mergePromptRanges([...marks, selection]) :
      marks.flatMap(([from, to]) => {
        if (end <= from || start >= to) return [[from, to]];
        return [[from, Math.min(to, start)], [Math.max(from, end), to]].filter(([a, b]) => a < b);
      });
    if (ranges.length) draft.set(key, { ...record, ranges });
    else draft.delete(key);
    document.getSelection()?.removeAllRanges();
    for (const row of rows) if (row.key === key) renderRow(row);
    status.textContent = mark ? "已标红" : "已取消标红";
    saveDraft("已保存到当前浏览器 · 未发布");
  }

  $("#prompt-config-export").addEventListener("click", () => {
    const blob = new Blob([JSON.stringify(config(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "noise-forcing-prompt-highlights.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $("#prompt-config-import").addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const [selected] = file.files;
    file.value = "";
    if (!selected) return;
    try {
      if (selected.size > 1_000_000) throw new Error("Highlight config too large");
      draft = readPromptHighlights(JSON.parse(await selected.text()));
      rows.forEach(renderRow);
      saveDraft("已导入本地草稿 · 未发布");
    } catch {
      draftStatus.textContent = "配置格式不正确，原草稿未更改";
    }
  });

  return (container, text, record) => {
    const actions = container.querySelector(".prompt-editor-actions");
    const row = { key: promptHighlightKey(record), record, text, status: actions.querySelector(".prompt-selection-status") };
    rows.push(row);
    renderRow(row);
    actions.hidden = false;
    for (const button of actions.querySelectorAll("button")) {
      let pressedRange = null;
      button.setAttribute("aria-controls", text.id);
      button.addEventListener("pointerdown", (event) => {
        // A tap can dismiss the native selection before the click is dispatched.
        pressedRange = event.button === 0 ? selectedPromptRange(text) : null;
        if (pressedRange && event.pointerType === "mouse") event.preventDefault();
      });
      button.addEventListener("pointercancel", () => { pressedRange = null; });
      button.addEventListener("click", (event) => {
        const selection = selectedPromptRange(text) || (event.detail > 0 ? pressedRange : null);
        pressedRange = null;
        changeSelection(row, button.dataset.promptAction === "mark", selection);
      });
    }
  };
}

let nextPromptId = 0;
const promptObserver = new ResizeObserver((entries) => {
  for (const { target: text } of entries) {
    const toggle = text.parentElement.querySelector(".prompt-toggle");
    toggle.hidden = toggle.getAttribute("aria-expanded") === "false"
      && text.scrollWidth <= text.clientWidth && text.scrollHeight <= text.clientHeight;
  }
});

function configurePrompt(prompt, group) {
  if (!group.prompt) return;
  const record = { setting: group.setting, title: group.title, prompt: group.prompt.replace(/\r\n?/g, "\n") };
  const text = prompt.querySelector("p");
  const toggle = prompt.querySelector(".prompt-toggle");
  text.id = `comparison-prompt-${++nextPromptId}`;
  prompt.hidden = false;
  if (promptEditor) {
    prompt.classList.add("expanded");
    toggle.hidden = true;
    promptEditor(prompt, text, record);
    return;
  }
  renderPromptText(text, record.prompt, publishedPromptHighlights.get(promptHighlightKey(record))?.ranges);
  toggle.setAttribute("aria-controls", text.id);
  toggle.addEventListener("click", () => {
    const expanded = prompt.classList.toggle("expanded");
    const label = expanded ? "Collapse prompt" : "Show full prompt";
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
  });
  promptObserver.observe(text);
}

function comparisonRow(group, models, kind) {
  const article = groupTemplate.content.firstElementChild.cloneNode(true);
  configurePrompt(article.querySelector(".comparison-prompt"), group);
  const grid = article.querySelector(".comparison-grid");
  const isVideo = kind === "video";
  const renderCard = isVideo ? videoCard : imageCard;
  for (const model of models) {
    const sample = group.samples.find(item => item.label === model.label);
    if (sample) {
      const card = renderCard(sample);
      card.classList.toggle("ours-sample", Boolean(sample.ours));
      grid.append(card);
    } else {
      const missing = document.createElement("p");
      missing.className = `sample missing-sample missing-${kind}`;
      missing.textContent = `No ${kind}`;
      missing.setAttribute("aria-label", `${comparisonModelLabel(model.label)}: no ${kind}`);
      grid.append(missing);
    }
  }
  if (isVideo) {
    const videos = [...grid.querySelectorAll("video")];
    if (videos.length > 1) {
      const button = article.querySelector(".video-play-all");
      button.hidden = false;
      comparisonPlayback(button, videos);
    }
  }
  return article;
}

function appendOursBadge(label) {
  const badge = document.createElement("span");
  badge.className = "ours-badge";
  badge.textContent = "Ours";
  label.append(" ", badge);
}

function comparisonLayout(groups) {
  const { setting } = groups[0];
  const label = comparisonSettingLabels[setting];
  const modelMap = new Map(groups.flatMap(({ samples }) => samples.map(sample => [sample.label, sample])));
  const models = sortComparisonSamples(modelMap.values(), setting);
  const section = comparisonLayoutTemplate.content.firstElementChild.cloneNode(true);
  const title = section.querySelector(".comparison-layout-title");
  title.textContent = label;
  title.hidden = setting === "t2v" || setting === "t2i";
  section.querySelector(".comparison-scroll").setAttribute("aria-label", `${label} model grid`);
  const track = section.querySelector(".comparison-track");
  track.style.setProperty("--comparison-columns", models.length);
  const headings = track.querySelector(".comparison-model-headings");
  for (const model of models) {
    const heading = document.createElement("p");
    heading.className = "comparison-model-heading";
    heading.textContent = comparisonModelLabel(model.label);
    if (model.ours) {
      heading.classList.add("ours-model");
      appendOursBadge(heading);
    }
    headings.append(heading);
  }
  return { section, track, models, label };
}

function videoComparison(container, groups) {
  const { section, track, models, label } = comparisonLayout(groups);
  groups.forEach((group, index) => {
    const row = comparisonRow(group, models, "video");
    row.setAttribute("aria-label", `${label}, ${index + 1} of ${groups.length}`);
    track.append(row);
  });
  container.append(section);
}

function imageComparisonCarousel(container, groups) {
  const pageSize = 6;
  const pageCount = Math.ceil(groups.length / pageSize);
  const { section, track, models, label } = comparisonLayout(groups);
  const toolbar = carouselTemplate.content.firstElementChild.cloneNode(true);
  const controls = toolbar.querySelector(".carousel-controls");
  const counter = toolbar.querySelector(".carousel-counter");
  const pages = [];
  let index = 0;

  function show(next) {
    if (pages[index]) pages[index].hidden = true;
    index = (next + pageCount) % pageCount;
    if (!pages[index]) {
      const page = document.createElement("div");
      page.className = "image-comparison-page";
      page.setAttribute("role", "group");
      page.setAttribute("aria-roledescription", "slide");
      page.setAttribute("aria-label", `${index + 1} of ${pageCount}`);
      const start = index * pageSize;
      groups.slice(start, start + pageSize).forEach((group, offset) => {
        const row = comparisonRow(group, models, "image");
        row.setAttribute("aria-label", `${label}, example ${start + offset + 1} of ${groups.length}`);
        page.append(row);
      });
      track.append(page);
      pages[index] = page;
    }
    pages[index].hidden = false;
    counter.textContent = `${index + 1} / ${pageCount}`;
  }

  toolbar.querySelector(".carousel-setting").textContent = label;
  controls.hidden = pageCount < 2;
  controls.querySelector(".carousel-prev").addEventListener("click", () => show(index - 1));
  controls.querySelector(".carousel-next").addEventListener("click", () => show(index + 1));
  controls.addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    event.preventDefault();
    show(index + (event.key === "ArrowRight" ? 1 : -1));
  });
  container.before(toolbar);
  container.append(section);
  show(0);
}

async function loadComparisons(library) {
  const isVideo = library.hasAttribute("data-videos");
  const kind = isVideo ? "video" : "image";
  const settings = (isVideo ? library.dataset.videos : library.dataset.images).split(/\s+/);
  const status = library.querySelector(".comparison-status");

  try {
    const catalogs = await Promise.all(settings.map(async (setting) => {
      let groups = offlineCatalog[setting] || [];
      if (location.protocol !== "file:") {
        try {
          const response = await fetch(`api/${kind}s/${setting}`);
          if (response.ok) groups = (await response.json()).groups;
        } catch { /* Use the bundled catalog when the API is unavailable. */ }
      }
      return groups.map((group) => ({
        title: group.title,
        prompt: group.prompt,
        samples: isVideo ? group.videos : group.images,
        setting,
      }));
    }));
    const groups = catalogs.flat();
    if (!groups.length) {
      status.textContent = `No ${kind} samples yet.`;
      return;
    }

    const container = library.querySelector(".comparison-groups");
    if (isVideo) {
      for (const settingGroups of catalogs) {
        if (settingGroups.length) videoComparison(container, settingGroups);
      }
    } else {
      const order = new Map(imageComparisonOrder.map((title, index) => [title, index]));
      const rank = ({ title }) => order.get(title) ?? order.size;
      imageComparisonCarousel(container, groups.sort((a, b) => rank(a) - rank(b)));
    }
    status.hidden = true;
  } catch {
    status.textContent = `${isVideo ? "Video" : "Image"} samples could not be loaded.`;
    status.hidden = false;
  }
}

const libraryTemplate = document.getElementById("comparison-library-template");
const libraryObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    libraryObserver.unobserve(entry.target);
    loadComparisons(entry.target);
  }
}, { rootMargin: "280px" });
for (const library of document.querySelectorAll("[data-videos], [data-images]")) {
  library.append(libraryTemplate.content.cloneNode(true));
  const kind = library.hasAttribute("data-videos") ? "video" : "image";
  library.querySelector(".comparison-status").textContent = `Loading ${kind} samples\u2026`;
  libraryObserver.observe(library);
}

function refreshComparisonPlayback() {
  for (const video of document.querySelectorAll("#gallery video")) {
    const box = video.getBoundingClientRect();
    const onScreen = box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
    if (document.hidden || reducedMotion.matches || video.closest("[hidden]") || !onScreen) {
      suspendVideo(video);
    } else if (video.paused && !manuallyPausedVideos.has(video)) {
      video.play().catch(() => {});
    }
  }
}
document.addEventListener("visibilitychange", refreshComparisonPlayback);
reducedMotion.addEventListener("change", refreshComparisonPlayback);


(() => {
  if (promptEditorMode) return;
  const editorMode = "methodEditor" in pageRoot.dataset;
  const publicFigure = document.getElementById("method-animation");
  if (!editorMode && !publicFigure) return;
  const WIDTH = 2553;
  const HEIGHT = 1006;
  const CONFIG_VERSION = 11;
  const STORAGE_KEY = `noise-forcing-method-v${CONFIG_VERSION}`;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const get = id => document.getElementById(id);
  const assets = get("method-animation-assets").content;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const clone = value => JSON.parse(JSON.stringify(value));
  const defaultParts = JSON.parse(assets.querySelector("#method-component-data").textContent);
  const componentOrder = new Map(defaultParts.map((part, index) => [part.componentId, index]));
  const componentInfo = new Map(defaultParts.map(part => [part.componentId, part]));
  const componentPaths = new Map();
  function loadArtwork(container = document.body) {
    if (componentPaths.size) return;
    container.append(assets.querySelector(".method-component-library").cloneNode(true));
    for (const {id, componentId, kind} of defaultParts) {
      if (kind === "连线") componentPaths.set(id, get(componentId).querySelector("path[d]"));
    }
  }
  const perturbationId = "nf-perturbation-curve";
  const recoveryId = "nf-recovery-curve";
  const nccEndpoints = new Map([
    [perturbationId, ["nf-query-point", "nf-xs-point"]],
    [recoveryId, ["nf-xs-point", "nf-corrected-point"]]
  ]);
  const nccTiming = {start: .04, xs: .40, recovery: .50, corrected: .88, reset: .96};
  const nccDefaultMotion = 6400;
  const nccCycleArrows = new Set(["nf-cycle-a", "nf-cycle-b", "nf-cycle-c"]);
  const maxNccLaps = 8;
  const gateIds = new Set(["nf-dmd-off-bg", "nf-dmd-on-bg", "nf-gan-on-bg", "nf-threshold", "nf-noise-axis"]);
  const effectNames = {fade: "淡入", instant: "立即出现", reveal: "从左到右显露", draw: "沿箭头绘制", ncc: "NCC 路径", hng: "HNG 游标"};
  const effectSettings = {effect: "fade", motion: 500, context: "keep", nccLaps: 0};
  const legacyRegions = [
    [[0,100,423,450]], [[423,100,283,450]], [[706,100,423,375]],
    [[1170,0,1383,128],[1129,128,365,360]], [[1494,128,465,360]], [[1959,128,594,360]],
    [[850,475,279,410]], [[1170,490,1383,118],[1129,607,685,148]],
    [[1814,607,739,148],[1814,867,739,139]], [[0,568,850,438]], [[1129,755,685,251]], [[1814,755,739,112]]
  ];

  const nccTitle = ["nf-ncc-frame", "nf-ncc-heading-bg", "nf-ncc-title"];
  const teacherContoursId = "nf-teacher-contours";
  const nccQuery = ["nf-query-ncc", "nf-noise-contours", teacherContoursId, "nf-query-point", "nf-xt-label"];
  const thresholdLabelId = "nf-threshold-label";
  const noiseLevelDescription = "显示噪声轴与高低噪声区间。";
  const branchReveal = {effect: "reveal", motion: 600};
  const inputPairs = [
    {key: "input-renoise", title: "Re-noise / Student + Real Sample", rows: [
      {id: "story-renoise", title: "Re-noise Student Sample", members: ["nf-sample-query", "nf-renoise-student"]},
      {id: "story-renoise-real", title: "Re-noise Real Sample", members: ["nf-real-noisy-real", "nf-renoise-real"]}
    ]},
    {key: "input-query", title: "Original Query xₜ + Noisy Real Sample", rows: [
      {id: "story-query", title: "Original Query xₜ", members: ["nf-query-image", "nf-query-label"]},
      {id: "nf-noisy-real-image", title: "Noisy Real Sample", members: ["nf-noisy-real-image"]}
    ]}
  ];
  const pairedInputIds = new Set(inputPairs.map(({key}) => "story-" + key));
  const legacyBranchEffects = new Map([
    ["story-student", "draw"], ["story-sample", "draw"], ["story-renoise", "draw"],
    ["story-query", "fade"], ["story-renoise-real", "draw"], ["nf-noisy-real-image", "fade"]
  ]);
  const legacyHngStages = [
    ["fake", "Fake Score", "draw"], ["update", "Update Direction", "draw"],
    ["dmd-off", "DMD Off", "draw"], ["threshold", "Threshold t*", "draw"], ["dmd-on", "DMD On", "fade"],
    ["gan-head", "GAN Head", "draw"], ["gan-on", "GAN On", "draw"]
  ];
  const storyboard = [
    {key: "input", title: "z + Real Sample", ids: ["nf-z-label", "nf-real-image", "nf-real-label"], duration: 800,
      description: "初始噪声 z 和真实样本同时出现。"},
    {key: "student", title: "Few-Step Student", ...branchReveal,
      ids: ["nf-z-student", "nf-student-bg", "nf-student-text", "nf-student-symbol"]},
    {key: "sample", title: "Student Sample", ...branchReveal,
      ids: ["nf-student-sample", "nf-student-image", "nf-sample-label"]},
    ...inputPairs.map(({key, title, rows}) => ({key, title, ...branchReveal, ids: rows.flatMap(row => row.members)})),
    {key: "backbone-inputs", title: "Two Backbone Inputs", effect: "draw",
      ids: ["nf-query-backbone", "nf-unchanged-query", "nf-noisy-real-backbone"],
      description: "原始查询 xₜ 与加噪后的真实样本分别流向 Backbone。"},
    {key: "backbone", title: "Trainable Backbone", ids: ["nf-backbone-bg", "nf-backbone-text"]},
    {key: "ncc-title", title: "3.3 / Noise-Cycle Correction", ids: nccTitle},
    {key: "ncc-query", title: "NCC / Original Query xₜ", ids: nccQuery, effect: "draw"},
    {key: "ncc", title: "NCC / xₜ → xₛ → x̃ₜ", groups: [3, 4], exclude: [...nccTitle, ...nccQuery],
      effect: "ncc", nccLaps: 4, motion: nccDefaultMotion, duration: 650,
      description: "四次走完整路径，每次从 xₜ 扰动到 xₛ，再恢复至 x̃ₜ。最后一次到达 x̃ₜ 后才进入 Teacher。"},
    {key: "teacher", title: "Frozen Teacher", effect: "draw",
      ids: ["nf-corrected-teacher", "nf-teacher-bg", "nf-teacher-text", "nf-teacher-t"]},
    {key: "teacher-score", title: "Teacher Score μreal", effect: "draw", ids: ["nf-teacher-real", "nf-mu-real"]},
    {key: "hng", title: "3.2 / High-Noise Gating", ids: ["nf-hng-frame", "nf-hng-heading-bg", "nf-hng-title"]},
    {key: "hng-paired-heads", title: "HNG / Fake Score + GAN Head", ...branchReveal,
      ids: ["nf-backbone-fake", "nf-fake-bg", "nf-fake-text", "nf-backbone-gan", "nf-gan-bg", "nf-gan-text"]},
    {key: "hng-paired-routes", title: "HNG / Update Direction + GAN Loss", ...branchReveal,
      ids: ["nf-fake-update", "nf-update-formula", "nf-update-label", "nf-update-gate", "nf-gan-range", "nf-gan-loss"]},
    {key: "hng-axis", title: "HNG / Noise Level", effect: "instant",
      ids: ["nf-noise-axis", "nf-low-noise", thresholdLabelId, "nf-high-noise"],
      duration: 1100, description: noiseLevelDescription},
    {key: "hng-paired-ranges", title: "HNG / DMD + GAN Ranges", ...branchReveal, motion: 750,
      ids: ["nf-dmd-off-bg", "nf-off-text", "nf-dmd-on-bg", "nf-on-text", "nf-dmd-label", "nf-threshold",
        "nf-gan-on-bg", "nf-gan-on-text", "nf-gan-label"]}
  ].map(({key, ids = [], groups = [], exclude = [], ...step}) => {
    const members = defaultParts.filter(part => (ids.includes(part.id) || groups.includes(part.legacyGroup)) && !exclude.includes(part.id));
    const timing = {...effectSettings, duration: 500, motion: 350, description: "", ...step};
    if (members.length === 1) return {...members[0], ...timing};
    return {...timing, id: "story-" + key, kind: "组合", componentId: null,
      members: members.map(part => part.id), regions: combinedRegions(members)};
  });
  const singleSteps = new Map(storyboard.filter(part => part.componentId).map(part => [part.id, part]));
  const pairedHngSteps = storyboard.filter(part => part.id.startsWith("story-hng-paired-"));
  const defaults = {
    version: CONFIG_VERSION,
    parts: [...defaultParts.map(part => singleSteps.get(part.id) || {...effectSettings, ...part}),
      ...storyboard.filter(part => part.members)],
    order: storyboard.map(step => step.id)
  };

  function effectAvailable(effect, layers) {
    if (effect === "draw") return layers.some(part => componentPaths.get(part.componentId));
    if (effect === "ncc") return layers.some(part => nccEndpoints.has(part.componentId));
    if (effect === "hng") return layers.some(part => gateIds.has(part.componentId));
    return effect === "fade" || effect === "instant" || effect === "reveal";
  }

  function canLoopNcc(layers) {
    return [...nccEndpoints.keys()].every(id => layers.some(part => part.componentId === id));
  }

  function moveGroupMember(id, source, target, partMap) {
    source.members = source.members.filter(member => member !== id);
    target.members.push(id);
    for (const part of [source, target]) {
      part.regions = combinedRegions(part.members.map(member => partMap.get(member)));
    }
  }

  function syncLegacyContours(order, partMap) {
    const query = partMap.get("story-ncc-query");
    const cycle = partMap.get("story-ncc");
    const index = order.indexOf(query?.id);
    if (index < 0 || order[index + 1] !== cycle?.id || query.effect !== "draw" || cycle?.effect !== "ncc" ||
        !query.members?.includes("nf-noise-contours") || !cycle.members?.includes(teacherContoursId) ||
        cycle.members.length < 3) return;
    moveGroupMember(teacherContoursId, cycle, query, partMap);
  }

  function placeLegacyHngAxis(order, partMap) {
    const ranges = partMap.get("story-hng-paired-ranges");
    const axis = partMap.get("story-hng-axis");
    const index = order.indexOf(ranges?.id);
    if (index < 0 || order[index + 1] !== axis?.id || axis?.effect !== "instant" ||
        !axis.members?.includes("nf-noise-axis") || !ranges.members?.includes(thresholdLabelId) ||
        ranges.members.length < 3) return;
    moveGroupMember(thresholdLabelId, ranges, axis, partMap);
    order.splice(index, 2, axis.id, ranges.id);
  }

  function pairLegacyInputs(result, partMap) {
    const stages = [0, 1].flatMap(row => inputPairs.map(pair => pair.rows[row]));
    const start = result.order.indexOf(stages[0].id);
    if (start < 0 || [...pairedInputIds].some(id => partMap.has(id))) return;
    const unchanged = stages.every(({id, title, members}, index) => {
      const part = partMap.get(id);
      const layers = part?.members ?? [part?.componentId];
      return result.order[start + index] === id && part?.title === title &&
        part.effect === branchReveal.effect && part.motion === branchReveal.motion && part.duration === 500 &&
        part.context === "keep" && !part.description && !part.nccLaps &&
        layers.length === members.length && members.every(member => layers.includes(member));
    });
    if (!unchanged) return;
    const oldGroups = new Set(stages.filter(stage => stage.members.length > 1).map(stage => stage.id));
    const paired = clone(storyboard.filter(part => pairedInputIds.has(part.id)));
    result.order.splice(start, stages.length, ...paired.map(part => part.id));
    result.parts = [...result.parts.filter(part => !oldGroups.has(part.id)), ...paired];
  }

  function pairLegacyHng(result, partMap) {
    const start = result.order.indexOf("story-fake");
    if (start < 0 || pairedHngSteps.some(part => partMap.has(part.id))) return result;
    const oldIds = result.order.slice(start, start + legacyHngStages.length);
    const unchanged = legacyHngStages.every(([key, title, effect], index) => {
      const part = partMap.get(oldIds[index]);
      return part?.id === `story-${key}` && part.members && part.title === `HNG / ${title}` &&
        part.effect === effect && part.duration === 500 && part.motion === 350 && part.context === "keep" &&
        !part.description && !part.nccLaps;
    });
    if (!unchanged) return result;
    const members = new Set(oldIds.flatMap(id => partMap.get(id).members));
    // Recreate the v7 membership before applying the later axis-order migration.
    const paired = clone(pairedHngSteps);
    paired.find(part => part.id === "story-hng-paired-ranges").members.push(thresholdLabelId);
    const pairedMembers = paired.flatMap(part => part.members);
    if (members.size !== pairedMembers.length || !pairedMembers.every(id => members.has(id))) return result;
    for (const part of paired) {
      part.regions = combinedRegions(part.members.map(id => partMap.get(id)));
      partMap.set(part.id, part);
    }
    result.order.splice(start, oldIds.length, ...paired.map(part => part.id));
    result.parts = [...result.parts.filter(part => !oldIds.includes(part.id)), ...paired];
    return result;
  }

  function validateConfig(value) {
    if (!value || ![1, 2, 3, 4, 5, 6, 7, 8, 9, 10, CONFIG_VERSION].includes(value.version) || !Array.isArray(value.parts) || !Array.isArray(value.order) ||
        value.parts.length < 1 || value.parts.length > 256 || value.order.length > 256 || (value.version === 1 && value.parts.length > 64)) {
      throw new Error("配置格式不正确，最多支持 256 个步骤。");
    }
    const ids = new Set();
    const parts = value.parts.map(part => {
      if (!part || typeof part.id !== "string" || !part.id || part.id.length > 128 || ids.has(part.id) ||
          typeof part.title !== "string" || !part.title.trim() || part.title.length > 80 ||
          typeof part.description !== "string" || part.description.length > 600 ||
          !Number.isFinite(part.duration) || part.duration < 500 || part.duration > 20000 ||
          !Array.isArray(part.regions) || !part.regions.length || part.regions.length > 12) {
        throw new Error("步骤名称、停留时间或区域格式不正确。");
      }
      ids.add(part.id);
      const regions = part.regions.map(region => {
        if (!Array.isArray(region) || region.length !== 4 || !region.every(Number.isFinite)) {
          throw new Error("框选区域格式不正确。");
        }
        const [x, y, width, height] = region;
        if (x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > WIDTH + 0.01 || y + height > HEIGHT + 0.01) {
          throw new Error("框选区域超出流程图边界。");
        }
        return [...region];
      });
      if (part.componentId && !componentInfo.has(part.componentId)) throw new Error("配置中包含无法识别的部件。");
      const members = part.members ?? null;
      if (members !== null && (!Array.isArray(members) || members.length < 2 || members.length > 256 ||
          new Set(members).size !== members.length || part.componentId)) {
        throw new Error("组合至少需要两个独立部件，且不能包含重复部件。");
      }
      const {effect = "fade", motion = 500, context = "keep", nccLaps = 0} = part;
      if (!Object.hasOwn(effectNames, effect) || !Number.isFinite(motion) || motion < 100 || motion > 8000 ||
          !["keep", "dim"].includes(context)) throw new Error("步骤动效、动效时间或前序显示方式不正确。");
      if (!Number.isInteger(nccLaps) || nccLaps < 0 || nccLaps > maxNccLaps) {
        throw new Error(`NCC 循环圈数必须是 0–${maxNccLaps} 的整数。`);
      }
      const staticNoiseLevel = value.version < 5 && part.id === "story-hng-axis" && effect === "hng";
      const revealBranch = value.version < 6 && legacyBranchEffects.get(part.id) === effect;
      const description = staticNoiseLevel && part.description === "游标最后经过阈值：DMD 从 Off 到 On，GAN 始终为 On。"
        ? noiseLevelDescription : part.description;
      return {id: part.id, title: part.title.trim(), description, duration: part.duration,
        effect: staticNoiseLevel ? "instant" : revealBranch ? "reveal" : effect,
        motion: revealBranch && motion === 350 ? branchReveal.motion : motion, context, nccLaps,
        regions: part.componentId ? clone(componentInfo.get(part.componentId).regions) : regions,
        componentId: part.componentId || null, members: members ? [...members] : null,
        kind: members ? "组合" : part.componentId ? componentInfo.get(part.componentId).kind : "框选"};
    });
    if (new Set(value.order).size !== value.order.length || value.order.some(id => !ids.has(id))) {
      throw new Error("播放顺序包含重复或不存在的步骤。");
    }
    const partMap = new Map(parts.map(part => [part.id, part]));
    for (const part of parts) {
      if (part.members?.some(id => !partMap.has(id) || partMap.get(id).members)) {
        throw new Error("组合中包含不存在的部件或嵌套组合。");
      }
      const layers = part.members ? part.members.map(id => partMap.get(id)) : [part];
      if (part.members) part.regions = combinedRegions(layers);
      if (!effectAvailable(part.effect, layers)) throw new Error("步骤「" + part.title + "」不包含此动效需要的部件。");
      if (part.nccLaps && !canLoopNcc(layers)) throw new Error("NCC 循环需要 Noise Perturbation 和 Teacher Recovery 两条曲线。");
    }
    const activeMembers = new Set();
    for (const id of value.order) {
      for (const member of partMap.get(id).members || [id]) {
        if (activeMembers.has(member)) throw new Error("同一部件不能同时位于组合和其他播放步骤中。");
        activeMembers.add(member);
      }
    }
    const result = {version: CONFIG_VERSION, parts, order: [...value.order]};
    if (value.version !== 1) {
      if (value.version < 8) syncLegacyContours(result.order, partMap);
      if (value.version < 7) pairLegacyHng(result, partMap);
      if (value.version < 9) placeLegacyHngAxis(result.order, partMap);
      if (value.version < 10) pairLegacyInputs(result, partMap);
      if (value.version < 11) {
        const ncc = partMap.get("story-ncc");
        if (ncc?.effect === "ncc" && ncc.nccLaps === 4 && ncc.motion === 7200) ncc.motion = nccDefaultMotion;
      }
      return result;
    }
    const migrated = {version: CONFIG_VERSION, parts: clone(defaults.parts.filter(part => !part.members)), order: []};
    const expanded = new Map();
    parts.forEach((part, index) => {
      const match = /^part-(\d+)$/.exec(part.id);
      const group = match ? Number(match[1]) : -1;
      if (group >= 0 && group < legacyRegions.length && JSON.stringify(part.regions) === JSON.stringify(legacyRegions[group])) {
        expanded.set(part.id, defaultParts.filter(item => item.legacyGroup === group).map(item => item.id));
      } else {
        const id = "legacy-custom-" + index;
        migrated.parts.push({...part, id, componentId: null, kind: "框选"});
        expanded.set(part.id, [id]);
      }
    });
    migrated.order = [...new Set(result.order.flatMap(id => expanded.get(id)))];
    return migrated;
  }

  function svgNode(tag, attributes = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, String(value));
    return node;
  }

  function combinedRegions(parts) {
    const regions = parts.flatMap(part => part.regions);
    const left = Math.min(...regions.map(region => region[0]));
    const top = Math.min(...regions.map(region => region[1]));
    const right = Math.max(...regions.map(region => region[0] + region[2]));
    const bottom = Math.max(...regions.map(region => region[1] + region[3]));
    return [[left, top, right - left, bottom - top]];
  }

  function buildDrawing(svg, sequence) {
    const definitions = svgNode("defs");
    const layers = [];
    const reveals = sequence.map((step, index) => {
      if (step.effect !== "reveal") return null;
      const id = `${svg.id}-${index}-reveal`;
      const clip = svgNode("clipPath", {id, clipPathUnits: "userSpaceOnUse"});
      let bands = [[0, HEIGHT, step.layers]];
      if (pairedInputIds.has(step.id)) {
        // The two rows are offset horizontally, so each needs its own wipe.
        const split = HEIGHT / 2;
        const top = step.layers.filter(part => part.regions.every(([, y, , height]) => y + height <= split));
        const bottom = step.layers.filter(part => part.regions.every(([, y]) => y >= split));
        if (top.length && bottom.length && top.length + bottom.length === step.layers.length) {
          bands = [[0, split, top], [split, HEIGHT, bottom]];
        }
      }
      const tracks = bands.map(([top, bottom, parts]) => {
        const [[x, , width]] = combinedRegions(parts);
        const rect = svgNode("rect", {y: top, width: 0, height: bottom - top});
        clip.append(rect);
        return {rect, start: Math.max(0, x - 8), end: Math.min(WIDTH, x + width + 8)};
      });
      definitions.append(clip);
      return {id, tracks};
    });
    const pieces = sequence.map((step, stepIndex) => step.layers.map((part, layerIndex) => {
      const group = svgNode("g", {"data-method-part": stepIndex, opacity: 0});
      const key = `${svg.id}-${stepIndex}-${layerIndex}`;
      const path = componentPaths.get(part.componentId);
      const reveal = reveals[stepIndex];
      if (reveal) group.setAttribute("clip-path", `url(#${reveal.id})`);
      let stroke;
      if (part.componentId) {
        group.append(svgNode("use", {href: "#" + part.componentId}));
      } else if (part.full) {
        group.append(svgNode("use", {href: "#method-artwork"}));
      } else {
        const clipId = key + "-clip";
        const clip = svgNode("clipPath", {id: clipId, clipPathUnits: "userSpaceOnUse"});
        for (const [x, y, width, height] of part.regions) clip.append(svgNode("rect", {x, y, width, height}));
        definitions.append(clip);
        group.append(svgNode("use", {href: "#method-artwork", "clip-path": "url(#" + clipId + ")"}));
      }
      if (path && (step.effect === "draw" || (step.effect === "ncc" && nccEndpoints.has(part.componentId)))) {
        const maskId = key + "-stroke";
        const mask = svgNode("mask", {id: maskId, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: WIDTH, height: HEIGHT});
        stroke = svgNode("path", {d: path.getAttribute("d"), pathLength: 1, fill: "none", stroke: "white",
          "stroke-width": 34, "stroke-linecap": "round", "stroke-dasharray": "1 1"});
        mask.append(stroke);
        definitions.append(mask);
        group.setAttribute("mask", "url(#" + maskId + ")");
      }
      layers.push({group, order: part.componentId ? componentOrder.get(part.componentId) : defaultParts.length + stepIndex});
      return {group, id: part.componentId, stroke};
    }));
    // Keep the artwork's stacking order even when its parts reveal at different times.
    layers.sort((a, b) => a.order - b.order);
    const dot = svgNode("circle", {class: "editor-cycle-dot", r: 12, stroke: "white", "stroke-width": 4, visibility: "hidden"});
    const lapLabel = svgNode("text", {class: "editor-cycle-lap", x: 1499, y: 280, "text-anchor": "middle",
      "font-family": "system-ui, sans-serif", "font-size": 25, "font-weight": 700, fill: "#6234a3", visibility: "hidden"});
    const gate = svgNode("g", {class: "editor-gate-markers", visibility: "hidden"});
    const dmd = svgNode("rect", {y: 638, height: 108, rx: 22, fill: "none", "stroke-width": 6});
    const gan = svgNode("rect", {x: 1810, y: 761, width: 509, height: 107, rx: 22, fill: "none", stroke: "#39846a", "stroke-width": 6});
    const cursor = svgNode("path", {fill: "#226b55", stroke: "white", "stroke-width": 2});
    gate.append(dmd, gan, cursor);
    svg.replaceChildren(definitions, ...layers.map(item => item.group), lapLabel, dot, gate);
    return {pieces, reveals, dot, lapLabel, gate, dmd, cursor};
  }

  function playbackSteps(value) {
    const parts = new Map(value.parts.map(part => [part.id, part]));
    return value.order.map(id => {
      const part = parts.get(id);
      return {...part, layers: part.members ? part.members.map(member => parts.get(member)) : [part]};
    });
  }

  let preview;
  let previewFrame = 0;
  function stopPlayback() {
    cancelAnimationFrame(previewFrame);
    previewFrame = 0;
    preview = null;
  }

  const clampUnit = value => Math.max(0, Math.min(1, value));
  function motionTime(step) {
    return step.effect === "instant" || reducedMotion.matches ? 0 : step.motion;
  }

  function updateGate(value) {
    const {dmd, cursor} = preview.scene;
    const high = value > 0;
    const x = 2025 + value * (high ? 2.95 : 2);
    dmd.setAttribute("x", high ? 2023 : 1810);
    dmd.setAttribute("width", high ? 296 : 220);
    dmd.setAttribute("stroke", high ? "#39846a" : "#767b80");
    cursor.setAttribute("d", `M${x} 866l-11 20h22Z`);
    preview.onGate?.(value);
  }

  function joinedRoute(paths, start, end) {
    const segments = [];
    let cursor = start;
    function connect(next) {
      if (cursor) {
        const {x, y} = cursor;
        const dx = next.x - x;
        const dy = next.y - y;
        const length = Math.hypot(dx, dy);
        if (length) segments.push({length, point: distance => ({x: x + dx * distance / length, y: y + dy * distance / length})});
      }
      cursor = next;
    }
    for (const {path, length} of paths) {
      connect(path.getPointAtLength(0));
      segments.push({length, point: distance => path.getPointAtLength(distance)});
      cursor = path.getPointAtLength(length);
    }
    if (end) connect(end);
    const total = segments.reduce((sum, segment) => sum + segment.length, 0);
    return progress => {
      let distance = total * clampUnit(progress);
      for (const segment of segments) {
        if (distance <= segment.length) return segment.point(distance);
        distance -= segment.length;
      }
      return cursor;
    };
  }

  function nccPath(id) {
    const path = componentPaths.get(id);
    const [start, end] = nccEndpoints.get(id).map(endpoint => {
      const {cx, cy} = get(endpoint).querySelector("circle");
      return {x: cx.baseVal.value, y: cy.baseVal.value};
    });
    return {id, color: path.getAttribute("stroke"), at: joinedRoute([{path, length: path.getTotalLength()}], start, end)};
  }

  const fraction = (value, start, end) => clampUnit((value - start) / (end - start));

  function nccLegProgress(id, progress, both) {
    const start = both && id === recoveryId ? nccTiming.recovery : nccTiming.start;
    const end = both && id === perturbationId ? nccTiming.xs : nccTiming.corrected;
    return fraction(progress, start, end);
  }

  function nccLayerOpacity(id, position, passes, paths) {
    const both = paths.length === 2;
    let start = 0;
    if (/^nf-(?:corrected-teacher|teacher-(?:bg|real|text|t)$|mu-real)/.test(id)) {
      start = passes - 1 + .92;
    } else if (/^nf-corrected-(?:point|label|symbol)$/.test(id) && paths.some(path => path.id === recoveryId)) {
      start = nccTiming.corrected;
    } else if (/^nf-xs-(?:point|label)$/.test(id) && paths[0]?.id === perturbationId) {
      start = both ? nccTiming.xs : nccTiming.corrected;
    } else if (both && (id === "nf-recovery-label" || id === "nf-cycle-tst")) {
      start = nccTiming.recovery;
    }
    return fraction(position, start, start + .08);
  }

  function renderNccMotion(position, passes, showCount) {
    const {index, paths, scene: {pieces, dot, lapLabel}} = preview;
    const animate = paths.length > 0 && !reducedMotion.matches;
    const pass = Math.min(passes - 1, Math.floor(position));
    const phase = position - pass;
    const angle = 360 * fraction(phase, nccTiming.start, nccTiming.corrected);
    for (const {id, group} of pieces[index]) {
      if (!nccCycleArrows.has(id)) continue;
      if (animate) group.setAttribute("transform", `rotate(${angle} 1495 239)`);
      else group.removeAttribute("transform");
    }
    const countVisible = animate && showCount && position >= .66;
    lapLabel.setAttribute("visibility", countVisible ? "visible" : "hidden");
    if (countVisible) {
      const label = `${pass + 1} / ${passes}`;
      if (lapLabel.textContent !== label) lapLabel.textContent = label;
    }
    const visible = animate && position < passes;
    dot.setAttribute("visibility", visible ? "visible" : "hidden");
    if (!visible) return;

    // Fade at the corrected query, then restart at the original query without a return flight.
    const both = paths.length === 2;
    const leg = paths[both && phase >= nccTiming.recovery ? 1 : 0];
    const point = leg.at(nccLegProgress(leg.id, phase, both));
    dot.setAttribute("cx", point.x);
    dot.setAttribute("cy", point.y);
    dot.setAttribute("fill", leg.color);
    dot.setAttribute("opacity", Math.min(fraction(phase, 0, nccTiming.start), 1 - fraction(phase, nccTiming.reset, 1)));
  }

  function renderProgress(progress) {
    if (preview.progress === progress) return;
    preview.progress = progress;
    const {scene, sequence, index, paths} = preview;
    const step = sequence[index];
    const passes = step.nccLaps || 1;
    const position = progress * passes;
    const reveal = scene.reveals[index];
    for (const {rect, start, end} of reveal?.tracks ?? []) {
      rect.setAttribute("width", progress === 1 ? WIDTH : start + (end - start) * progress);
    }
    for (const {group, id, stroke} of scene.pieces[index]) {
      let opacity = step.effect === "instant" || step.effect === "hng" ? 1 : reveal ? Number(progress > 0) : progress;
      if (step.effect === "ncc") {
        opacity = nccLayerOpacity(id, position, passes, paths);
      }
      if (stroke) {
        const drawn = step.effect === "ncc" ? nccLegProgress(id, position, paths.length === 2) : progress;
        stroke.setAttribute("stroke-dashoffset", 1 - drawn);
        opacity = drawn === 0 ? 0 : 1;
      }
      group.setAttribute("opacity", opacity);
    }
    if (step.effect === "ncc") {
      renderNccMotion(position, passes, step.nccLaps > 0);
    } else {
      scene.dot.setAttribute("visibility", "hidden");
      scene.lapLabel.setAttribute("visibility", "hidden");
    }
    if (step.effect === "hng") updateGate(Math.round(-65 + progress * 130));
  }

  function showPreviewStep(index) {
    const {scene, sequence} = preview;
    const step = sequence[index];
    preview.index = index;
    preview.elapsed = 0;
    preview.progress = null;
    preview.paths = step.effect === "ncc" ?
      [...nccEndpoints.keys()].filter(id => step.layers.some(part => part.componentId === id)).map(nccPath) : [];
    scene.pieces.forEach((pieces, i) => {
      const opacity = i >= index || step.full ? 0 : step.context === "dim" ? .22 : 1;
      for (const {rect} of scene.reveals[i]?.tracks ?? []) rect.setAttribute("width", opacity ? WIDTH : 0);
      pieces.forEach(({group, stroke}) => {
        group.setAttribute("opacity", opacity);
        stroke?.setAttribute("stroke-dashoffset", 0);
      });
    });
    const showGate = step.effect === "hng";
    scene.gate.setAttribute("visibility", showGate ? "visible" : "hidden");
    renderProgress(motionTime(step) ? 0 : 1);
    preview.onStep?.(step, index);
  }

  function setPreviewPaused(paused) {
    if (!preview || preview.finished || preview.paused === paused) return;
    preview.paused = paused;
    if (paused) {
      cancelAnimationFrame(previewFrame);
      previewFrame = 0;
    } else {
      preview.last = performance.now();
      previewFrame = requestAnimationFrame(advancePreview);
    }
    preview.onState?.();
  }

  function advancePreview(now) {
    previewFrame = 0;
    if (!preview || preview.paused) return;
    const {index, sequence} = preview;
    const step = sequence[index];
    const motion = motionTime(step);
    preview.elapsed += Math.max(0, now - preview.last);
    preview.last = now;
    renderProgress(motion ? clampUnit(preview.elapsed / motion) : 1);
    if (preview.elapsed >= motion + step.duration) {
      if (!preview.single) showPreviewStep(index + 1);
      if (preview.single || index + 1 === sequence.length - 1) {
        preview.finished = true;
        preview.onState?.();
        return;
      }
    }
    previewFrame = requestAnimationFrame(advancePreview);
  }

  function startPlayback(config, {svg, index = 0, single = false, onStep, onState, onGate}) {
    stopPlayback();
    loadArtwork();
    const sequence = playbackSteps(config);
    if (!single) sequence.push({effect: "instant", full: true, layers: [{full: true}]});
    preview = {sequence, single, scene: buildDrawing(svg, sequence), paused: true, onStep, onState, onGate};
    showPreviewStep(index);
    setPreviewPaused(false);
  }

  function setupPublicPlayback(figure) {
    const stage = figure.querySelector(".method-stage");
    const poster = stage.querySelector("img");
    const svg = stage.querySelector("svg");
    const button = figure.querySelector("button");
    const icon = button.querySelector("use");
    let started = false;
    let onScreen = false;
    let ready = false;
    let manuallyPaused = false;

    function syncControls() {
      const active = Boolean(preview && !preview.finished);
      const playing = active && !preview.paused;
      poster.hidden = active;
      svg.toggleAttribute("hidden", !active);
      const label = playing ? "Pause animation" : active ? "Resume animation" : started ? "Replay animation" : "Play animation";
      button.title = label;
      button.setAttribute("aria-label", label);
      icon.setAttribute("href", playing ? "#icon-pause" : started && !active ? "#icon-replay" : "#icon-play");
    }

    function play() {
      started = true;
      manuallyPaused = false;
      startPlayback(defaults, {svg, onState: syncControls});
    }

    function syncVisibility() {
      if (!onScreen || document.hidden || lightbox.open) setPreviewPaused(true);
      else if (!started && ready && !reducedMotion.matches) play();
      else if (!manuallyPaused) setPreviewPaused(false);
    }

    button.addEventListener("click", () => {
      if (!preview || preview.finished) play();
      else {
        manuallyPaused = !preview.paused;
        setPreviewPaused(manuallyPaused);
      }
    });
    button.hidden = false;
    new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      ready = entry.intersectionRatio >= .5;
      syncVisibility();
    }, {threshold: [0, .5]}).observe(stage);
    document.addEventListener("visibilitychange", syncVisibility);
    lightbox.addEventListener("toggle", syncVisibility);
    reducedMotion.addEventListener("change", () => {
      if (reducedMotion.matches && preview && !preview.finished) {
        stopPlayback();
        syncControls();
      }
      syncVisibility();
    });
  }

  if (!editorMode) {
    setupPublicPlayback(publicFigure);
    return;
  }

  const workspace = get("method-editor-workspace");
  loadArtwork(workspace);
  workspace.append(get("method-animation-draft").content.cloneNode(true));
  workspace.hidden = false;
  let draft = clone(defaults);
  try {
    const saved = [STORAGE_KEY, "noise-forcing-method-v10", "noise-forcing-method-v9", "noise-forcing-method-v8",
      "noise-forcing-method-v7", "noise-forcing-method-v6",
      "noise-forcing-method-v5", "noise-forcing-method-v4",
      "noise-forcing-method-v3", "noise-forcing-method-v2", "noise-forcing-method-v1"]
      .map(key => localStorage.getItem(key)).find(Boolean);
    if (saved) {
      const parsed = validateConfig(JSON.parse(saved));
      if (parsed.order.length) {
        draft = parsed;
        get("method-save-status").textContent = "已载入本地草稿 · 未发布";
      }
    }
  } catch {
    get("method-save-status").textContent = "已使用默认顺序。已保存的配置无法读取。";
  }

  const regionsSvg = get("editor-regions");
  const canvas = get("editor-canvas");
  const orderList = get("editor-order");
  const properties = get("editor-properties");
  const previewSvg = get("editor-preview-drawing");
  const previewButton = get("editor-preview");
  const pauseButton = get("editor-preview-pause");
  const gateControls = get("editor-gate");
  const noise = get("editor-noise");
  const gateState = get("editor-gate-state");
  const effectSelect = get("editor-part-effect");
  const motionInput = get("editor-part-motion");
  const lapsInput = get("editor-part-laps");
  lapsInput.max = maxNccLaps;
  let selectedId = draft.order[0] || null;
  let drawMode = null;
  let selectionStart = null;
  let selectionRect = null;
  let draggedId = null;
  let previewEditView;
  let customCount = 0;
  let groupCount = 0;
  const checkedSteps = new Set();
  let importVersion = 0;

  function status(message) { get("editor-status").textContent = message; }
  function selectedPart() { return draft?.parts.find(part => part.id === selectedId); }
  function partsOf(part) {
    return part?.members ? part.members.map(id => draft.parts.find(item => item.id === id)) : part ? [part] : [];
  }

  function updatePreviewControls() {
    previewButton.querySelector("span").textContent = preview ? "返回编辑" : "预览整段";
    previewButton.querySelector("use").setAttribute("href", preview ? "#icon-x" : "#icon-play");
    pauseButton.hidden = !preview || preview.finished;
    pauseButton.textContent = preview?.paused ? "继续" : "暂停";
  }

  function stopPreview() {
    if (!preview) return;
    stopPlayback();
    viewPicker.value = previewEditView;
    updateView();
    canvas.classList.remove("is-previewing");
    previewSvg.setAttribute("hidden", "");
    regionsSvg.removeAttribute("hidden");
    gateControls.hidden = true;
    orderList.querySelector("[aria-current]")?.removeAttribute("aria-current");
    updatePreviewControls();
  }

  const views = {all: [0, 0, WIDTH, HEIGHT], input: [30, 101, 1128, 866],
    ncc: [1160, 12, 1380, 465], hng: [1160, 491, 1380, 505]};
  const viewPicker = get("editor-view");
  function updateView() {
    const view = views[viewPicker.value];
    workspace.dataset.editorView = viewPicker.value;
    for (const layer of [canvas.querySelector(".editor-source"), regionsSvg, previewSvg]) {
      layer.setAttribute("viewBox", view.join(" "));
    }
    canvas.style.setProperty("--editor-aspect", view[2] + " / " + view[3]);
  }
  viewPicker.addEventListener("change", updateView);

  function updateEditorStep(step, index) {
    gateControls.hidden = step.effect !== "hng";
    orderList.querySelector("[aria-current]")?.removeAttribute("aria-current");
    [...orderList.children].find(row => row.dataset.id === step.id && !step.full)?.setAttribute("aria-current", "step");
    status(step.full ? "预览结束 · 完整流程图" : `预览 ${index + 1}/${draft.order.length} · ${step.title}${step.description ? " · " + step.description : ""}`);
  }

  function updateEditorGate(value) {
    const high = value > 0;
    noise.value = String(value);
    noise.setAttribute("aria-valuetext", value === 0 ? "阈值 t*" : high ? "高噪声" : "低噪声");
    gateState.dataset.high = String(high);
    gateState.querySelector("b").textContent = high ? "On" : "Off";
  }

  function startPreview(single) {
    try {
      const result = validateConfig(draft);
      if (!result.order.length) throw new Error("请先选择至少一个步骤。");
      const index = single ? result.order.indexOf(selectedId) : 0;
      if (index < 0) return;
      setDrawMode(null);
      previewEditView = viewPicker.value;
      const effect = result.parts.find(part => part.id === selectedId)?.effect;
      const view = !single ? "all" : ["ncc", "hng"].includes(effect) ? effect : previewEditView;
      if (view !== previewEditView) {
        viewPicker.value = view;
        updateView();
      }
      regionsSvg.setAttribute("hidden", "");
      previewSvg.removeAttribute("hidden");
      canvas.classList.add("is-previewing");
      startPlayback(result, {svg: previewSvg, index, single, onStep: updateEditorStep,
        onState: updatePreviewControls, onGate: updateEditorGate});
    } catch (error) { status(error.message); }
  }

  pauseButton.addEventListener("click", () => { if (preview) setPreviewPaused(!preview.paused); });
  noise.addEventListener("input", () => {
    setPreviewPaused(true);
    updateGate(Number(noise.value));
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) setPreviewPaused(true);
  });

  function setDrawMode(mode) {
    stopPreview();
    drawMode = mode;
    canvas.classList.toggle("is-drawing", Boolean(mode));
    get("editor-draw").setAttribute("aria-pressed", String(mode === "new"));
    get("editor-redraw").setAttribute("aria-pressed", String(mode === "replace"));
  }


  function queuedStepId(id) {
    if (draft.order.includes(id)) return id;
    return draft.order.find(stepId => draft.parts.find(part => part.id === stepId)?.members?.includes(id)) || null;
  }

  function activatePart(id) {
    const part = draft.parts.find(item => item.id === id);
    if (!part) return null;
    const owner = queuedStepId(id);
    if (owner) return owner;
    if (part.members && part.members.some(member => queuedStepId(member))) {
      status("组合中的部件已在当前序列。请先移除对应步骤，或勾选这些步骤直接组合。");
      return null;
    }
    draft.order.push(id);
    return id;
  }

  function updateGroupControls() {
    get("editor-group").textContent = "组合选中（" + checkedSteps.size + "）";
    get("editor-group").disabled = checkedSteps.size < 2;
    get("editor-clear-checks").disabled = checkedSteps.size === 0;
    get("editor-ungroup").disabled = !selectedPart()?.members || !draft.order.includes(selectedId);
  }

  function renderRegions() {
    regionsSvg.replaceChildren();
    const selected = selectedPart();
    for (const part of draft.parts) {
      if (part.members) continue;
      const stepId = queuedStepId(part.id);
      const position = draft.order.indexOf(stepId);
      const group = svgNode("g", {class: "editor-region", role: "button", tabindex: 0, "aria-label": part.title + (position < 0 ? "，点击加入序列" : "，第 " + (position + 1) + " 步")});
      group.dataset.partId = part.id;
      group.classList.toggle("is-selected", part.id === selectedId);
      group.classList.toggle("is-linked", Boolean(selected?.members?.includes(part.id)));
      group.classList.toggle("is-batched", checkedSteps.has(stepId));
      group.classList.toggle("is-queued", position >= 0);
      const title = svgNode("title");
      title.textContent = part.title;
      group.append(title);
      for (const [x, y, width, height] of part.regions) group.append(svgNode("rect", {x, y, width, height, rx: 5}));
      const [x, y] = part.regions[0];
      group.append(svgNode("circle", {cx: x + 28, cy: y + 28, r: 23}));
      const text = svgNode("text", {x: x + 28, y: y + 28, "text-anchor": "middle", "dominant-baseline": "central"});
      text.textContent = position < 0 ? "+" : String(position + 1);
      group.append(text);
      const select = event => {
        if (drawMode) return;
        stopPreview();
        const owner = activatePart(part.id);
        if (!owner) return;
        selectedId = owner;
        if (event?.shiftKey) {
          if (checkedSteps.has(owner)) checkedSteps.delete(owner);
          else checkedSteps.add(owner);
        }
        renderEditor();
        if (event?.type === "keydown") [...regionsSvg.children].find(region => region.dataset.partId === part.id)?.focus();
        status("已选中「" + selectedPart().title + "」。");
      };
      group.addEventListener("mouseenter", () => {
        if (!drawMode) status(part.title + " · " + (part.kind || "框选") + " · 点击选择");
      });
      group.addEventListener("click", select);
      group.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select(event);
        }
      });
      regionsSvg.append(group);
    }
  }

  function movePart(id, destination) {
    stopPreview();
    const source = draft.order.indexOf(id);
    if (source < 0 || destination < 0 || destination >= draft.order.length) return;
    draft.order.splice(source, 1);
    draft.order.splice(destination, 0, id);
    selectedId = id;
    renderEditor();
  }

  function renderOrder() {
    orderList.replaceChildren();
    get("editor-count").textContent = "（" + draft.order.length + " 步）";
    const parts = new Map(draft.parts.map(part => [part.id, part]));
    draft.order.forEach((id, i) => {
      const part = parts.get(id);
      const row = document.createElement("li");
      row.dataset.id = id;
      row.draggable = true;
      row.classList.toggle("is-selected", selectedId === id);
      const choose = document.createElement("button");
      choose.type = "button";
      choose.className = "editor-order-select";
      choose.textContent = (i + 1) + ". " + part.title;
      choose.addEventListener("click", () => {
        stopPreview();
        selectedId = id;
        renderEditor();
        [...orderList.children].find(item => item.dataset.id === id)?.querySelector(".editor-order-select").focus();
      });
      const detail = document.createElement("small");
      detail.className = "editor-order-detail";
      detail.textContent = `${effectNames[part.effect]} · ${part.duration / 1000} 秒停留` +
        (part.effect === "ncc" && part.nccLaps ? ` · ${part.nccLaps} 圈` : "") +
        (part.members ? ` · ${part.members.length} 个部件` : "");
      const controls = document.createElement("span");
      controls.className = "editor-row-controls";
      for (const [label, icon, action, disabled] of [
        ["上移", "up", () => movePart(id, i - 1), i === 0],
        ["下移", "down", () => movePart(id, i + 1), i === draft.order.length - 1],
        ["移除", "x", () => {
          stopPreview();
          draft.order = draft.order.filter(value => value !== id);
          if (selectedId === id) selectedId = draft.order[Math.min(i, draft.order.length - 1)] || null;
          renderEditor();
        }, false]
      ]) {
        const button = document.createElement("button");
        button.type = "button";
        const glyph = svgNode("svg", {class: "icon editor-icon-" + icon, "aria-hidden": "true"});
        glyph.append(svgNode("use", {href: icon === "x" ? "#icon-x" : "#icon-chevron"}));
        button.append(glyph);
        button.disabled = disabled;
        button.title = label;
        button.setAttribute("aria-label", label + "「" + part.title + "」");
        button.addEventListener("click", action);
        controls.append(button);
      }
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "editor-group-check";
      checkbox.checked = checkedSteps.has(id);
      checkbox.setAttribute("aria-label", "勾选「" + part.title + "」以组合");
      checkbox.addEventListener("change", () => {
        stopPreview();
        if (checkbox.checked) checkedSteps.add(id);
        else checkedSteps.delete(id);
        updateGroupControls();
        renderRegions();
      });
      const heading = document.createElement("div");
      heading.className = "editor-order-heading";
      heading.append(checkbox, choose);
      row.append(heading, detail, controls);
      row.addEventListener("dragstart", event => {
        draggedId = id;
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", id);
      });
      row.addEventListener("dragover", event => {
        if (!draggedId) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      });
      row.addEventListener("drop", event => {
        event.preventDefault();
        if (draggedId && draft.order.includes(draggedId)) movePart(draggedId, draft.order.indexOf(id));
        draggedId = null;
      });
      row.addEventListener("dragend", () => { draggedId = null; });
      orderList.append(row);
    });
    if (!draft.order.length) {
      const empty = document.createElement("li");
      empty.className = "editor-empty";
      empty.textContent = "按播放顺序点击左侧图中的区域，或框选新步骤。";
      orderList.append(empty);
    }
  }

  function renderComponentPicker() {
    const picker = get("editor-component-picker");
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "选择部件（共 " + draft.parts.length + " 个）";
    picker.replaceChildren(placeholder);
    for (const kind of ["组合", "节点", "图片", "文字", "连线", "背景", "外框", "框选"]) {
      const entries = draft.parts.filter(part => part.kind === kind);
      if (!entries.length) continue;
      const group = document.createElement("optgroup");
      group.label = kind;
      for (const part of entries) {
        const option = document.createElement("option");
        option.value = part.id;
        option.textContent = (draft.order.includes(part.id) ? "✓ " : "") + part.title;
        group.append(option);
      }
      picker.append(group);
    }
  }
  get("editor-component-picker").addEventListener("change", event => {
    const id = event.target.value;
    if (!draft.parts.some(part => part.id === id)) return;
    setDrawMode(null);
    const owner = activatePart(id);
    if (!owner) return;
    selectedId = owner;
    renderEditor();
    status("已选择「" + selectedPart().title + "」。");
  });
  get("editor-show-outlines").addEventListener("change", event => {
    canvas.classList.toggle("show-all-regions", event.target.checked);
  });
  function renderMotionFields(part) {
    motionInput.value = part ? part.motion / 1000 : "";
    motionInput.disabled = !part || part.effect === "instant";
    const showLaps = part?.effect === "ncc" && canLoopNcc(partsOf(part));
    lapsInput.closest("label").hidden = !showLaps;
    lapsInput.disabled = !showLaps;
    lapsInput.value = showLaps ? part.nccLaps : "";
  }

  function renderEditor() {
    for (const id of checkedSteps) if (!draft.order.includes(id)) checkedSteps.delete(id);
    renderComponentPicker();
    renderRegions();
    renderOrder();
    const part = selectedPart();
    properties.disabled = !part;
    get("editor-redraw").disabled = !part || Boolean(part.members);
    get("editor-preview-step").disabled = !part || !draft.order.includes(part.id);
    updateGroupControls();
    get("editor-part-title").value = part?.title || "";
    get("editor-part-duration").value = part ? part.duration / 1000 : "";
    get("editor-part-description").value = part?.description || "";
    get("editor-part-context").value = part?.context || "keep";
    for (const option of effectSelect.options) option.disabled = !effectAvailable(option.value, partsOf(part));
    effectSelect.value = part?.effect || "fade";
    renderMotionFields(part);
  }

  get("editor-pick").addEventListener("click", () => {
    setDrawMode(null);
    draft.order = [];
    checkedSteps.clear();
    selectedId = null;
    renderEditor();
    status("现在按希望的播放顺序依次点击图中区域。");
  });
  get("editor-reset").addEventListener("click", () => {
    setDrawMode(null);
    draft = clone(defaults);
    checkedSteps.clear();
    selectedId = draft.order[0];
    renderEditor();
    status("已载入新版分镜。未覆盖已保存的草稿。");
  });
  get("editor-draw").addEventListener("click", () => {
    if (draft.parts.length >= 256) { status("最多支持 256 个步骤。可先重框现有步骤。"); return; }
    setDrawMode(drawMode === "new" ? null : "new");
    status(drawMode ? "在流程图上拖动框选新步骤。" : "已取消框选。");
  });
  get("editor-redraw").addEventListener("click", () => {
    if (!selectedPart() || selectedPart().members) return;
    setDrawMode(drawMode === "replace" ? null : "replace");
    status(drawMode ? "拖动框选新的区域，替换当前步骤的区域。" : "已取消框选。");
  });

  function diagramPoint(event) {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(regionsSvg.getScreenCTM().inverse());
    const [x, y, width, height] = views[viewPicker.value];
    return [Math.max(x, Math.min(x + width, point.x)), Math.max(y, Math.min(y + height, point.y))];
  }
  function selectionBounds(point) {
    return [Math.min(selectionStart[0], point[0]), Math.min(selectionStart[1], point[1]),
      Math.abs(selectionStart[0] - point[0]), Math.abs(selectionStart[1] - point[1])];
  }
  regionsSvg.addEventListener("pointerdown", event => {
    if (!drawMode || event.button !== 0) return;
    event.preventDefault();
    selectionStart = diagramPoint(event);
    selectionRect = svgNode("rect", {class: "editor-draft-rect"});
    regionsSvg.append(selectionRect);
    regionsSvg.setPointerCapture(event.pointerId);
  });
  regionsSvg.addEventListener("pointermove", event => {
    if (!selectionStart) return;
    const bounds = selectionBounds(diagramPoint(event));
    ["x", "y", "width", "height"].forEach((name, i) => selectionRect.setAttribute(name, bounds[i]));
  });
  regionsSvg.addEventListener("pointerup", event => {
    if (!selectionStart) return;
    const region = selectionBounds(diagramPoint(event)).map(value => Math.round(value * 100) / 100);
    selectionStart = null;
    selectionRect.remove();
    selectionRect = null;
    if (region[2] < 12 || region[3] < 12) { status("框选区域太小，请再拖动一次。"); return; }
    if (drawMode === "replace" && selectedPart()) {
      selectedPart().regions = [region];
      selectedPart().componentId = null;
      selectedPart().kind = "框选";
      for (const part of draft.parts) {
        const layers = partsOf(part);
        if (!effectAvailable(part.effect, layers)) part.effect = "fade";
        if (part.nccLaps && !canLoopNcc(layers)) part.nccLaps = 0;
      }
    } else {
      const part = {...effectSettings, id: "custom-" + Date.now() + "-" + (++customCount), title: "自定义步骤 " + customCount,
        description: "", duration: 2000, regions: [region], componentId: null, kind: "框选"};
      draft.parts.push(part);
      draft.order.push(part.id);
      selectedId = part.id;
    }
    setDrawMode(null);
    renderEditor();
    status("区域已框选，可以修改名称、说明和停留时间。");
  });
  regionsSvg.addEventListener("pointercancel", () => {
    selectionStart = null;
    selectionRect?.remove();
    selectionRect = null;
  });

  get("editor-part-title").addEventListener("input", event => {
    const part = selectedPart();
    if (!part) return;
    stopPreview();
    part.title = event.target.value;
    const row = [...orderList.children].find(item => item.dataset.id === part.id);
    if (row) row.querySelector(".editor-order-select").textContent = (draft.order.indexOf(part.id) + 1) + ". " + part.title;
  });
  get("editor-part-title").addEventListener("change", renderRegions);
  for (const [id, key, min, max] of [["editor-part-duration", "duration", 0.5, 20], ["editor-part-motion", "motion", 0.1, 8]]) {
    get(id).addEventListener("change", event => {
      const part = selectedPart();
      if (!part) return;
      const seconds = Number(event.target.value);
      if (!Number.isFinite(seconds) || seconds < min || seconds > max) {
        event.target.value = part[key] / 1000;
        status(`时间请设置在 ${min}–${max} 秒之间。`);
        return;
      }
      stopPreview();
      part[key] = Math.round(seconds * 1000);
      if (key === "duration") renderOrder();
    });
  }
  effectSelect.addEventListener("change", () => {
    const part = selectedPart();
    if (!part || !effectAvailable(effectSelect.value, partsOf(part))) return;
    stopPreview();
    part.effect = effectSelect.value;
    renderMotionFields(part);
    renderOrder();
  });
  lapsInput.addEventListener("change", () => {
    const part = selectedPart();
    if (!part || lapsInput.disabled) return;
    const laps = lapsInput.valueAsNumber;
    if (!Number.isInteger(laps) || laps < 0 || laps > maxNccLaps) {
      lapsInput.value = part.nccLaps;
      status(`循环圈数请设置为 0–${maxNccLaps} 的整数。`);
      return;
    }
    stopPreview();
    part.nccLaps = laps;
    renderOrder();
  });
  get("editor-part-context").addEventListener("change", event => {
    if (!selectedPart()) return;
    stopPreview();
    selectedPart().context = event.target.value;
  });
  get("editor-part-description").addEventListener("input", event => {
    const part = selectedPart();
    if (part) {
      stopPreview();
      part.description = event.target.value;
    }
  });

  get("editor-group").addEventListener("click", () => {
    const selected = draft.order.filter(id => checkedSteps.has(id));
    if (selected.length < 2) return;
    setDrawMode(null);
    const partMap = new Map(draft.parts.map(part => [part.id, part]));
    const selectedGroups = selected.filter(id => partMap.get(id).members);
    if (draft.parts.length - selectedGroups.length + 1 > 256) {
      status("部件数量已达上限，请先移除不再使用的自定义组合。");
      return;
    }
    const members = selected.flatMap(id => partMap.get(id).members || [id]);
    const group = {
      ...effectSettings,
      id: "group-" + Date.now() + "-" + (++groupCount),
      title: "组合 " + groupCount,
      description: "",
      duration: Math.max(...selected.map(id => partMap.get(id).duration)),
      componentId: null,
      kind: "组合",
      members,
      regions: combinedRegions(members.map(id => partMap.get(id)))
    };
    draft.parts = draft.parts.filter(part => !selectedGroups.includes(part.id));
    draft.parts.push(group);
    const nextOrder = [];
    for (const id of draft.order) {
      if (id === selected[0]) nextOrder.push(group.id);
      if (!checkedSteps.has(id)) nextOrder.push(id);
    }
    draft.order = nextOrder;
    checkedSteps.clear();
    selectedId = group.id;
    renderEditor();
    status("已组合 " + members.length + " 个部件。它们会同时出现，可在下方设置组名和停留时间。");
  });
  get("editor-ungroup").addEventListener("click", () => {
    const group = selectedPart();
    if (!group?.members) return;
    const position = draft.order.indexOf(group.id);
    if (position < 0) return;
    setDrawMode(null);
    draft.order.splice(position, 1, ...group.members);
    draft.parts = draft.parts.filter(part => part.id !== group.id);
    selectedId = group.members[0];
    checkedSteps.clear();
    renderEditor();
    status("已取消组合，部件重新作为独立步骤播放。");
  });
  get("editor-clear-checks").addEventListener("click", () => {
    checkedSteps.clear();
    renderEditor();
  });

  previewButton.addEventListener("click", () => {
    if (preview) {
      stopPreview();
      status(selectedPart() ? "已选中「" + selectedPart().title + "」。" : "尚未选择步骤。");
    } else {
      startPreview(false);
    }
  });
  get("editor-preview-step").addEventListener("click", () => startPreview(true));

  get("editor-save").addEventListener("click", () => {
    try {
      const result = validateConfig(draft);
      if (!result.order.length) throw new Error("请先选择至少一个动画步骤。");
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(result));
        get("method-save-status").textContent = "已保存到当前浏览器 · 未发布";
      } catch {
        get("method-save-status").textContent = "浏览器未允许保存，请导出配置备份。";
      }
    } catch (error) { status(error.message); }
  });
  get("editor-export").addEventListener("click", () => {
    try {
      const result = validateConfig(draft);
      const blob = new Blob([JSON.stringify(result, null, 2)], {type: "application/json"});
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "noise-forcing-animation.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      status("已导出当前配置。可在其他浏览器导入后保存。");
    } catch (error) { status(error.message); }
  });
  get("editor-import").addEventListener("click", () => get("editor-file").click());
  get("editor-file").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file) return;
    const version = ++importVersion;
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error("配置文件过大，请选择动画编辑器导出的 JSON 文件。");
      const parsed = validateConfig(JSON.parse(await file.text()));
      if (version !== importVersion) return;
      setDrawMode(null);
      draft = parsed;
      checkedSteps.clear();
      selectedId = draft.order[0] || null;
      renderEditor();
      status("已载入配置，预览并保存后生效。");
    } catch (error) {
      if (version === importVersion) status("导入失败。" + error.message);
    }
    event.target.value = "";
  });

  renderEditor();
  updatePreviewControls();
  if (selectedPart()) status("已选中「" + selectedPart().title + "」。");
})();
