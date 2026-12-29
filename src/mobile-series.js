export function mountMobileSeries(panel) {
  const toggle = panel.querySelector(".mobile-series-toggle");
  const label = toggle.querySelector("span");

  function setExpanded(expanded) {
    panel.dataset.mobileSeriesOpen = String(expanded);
    toggle.setAttribute("aria-expanded", String(expanded));
    label.textContent = expanded ? "閉じる" : "表示";
    toggle.setAttribute("aria-label", expanded ? "系列を閉じる" : "系列を表示");
  }

  toggle.addEventListener("click", () => setExpanded(toggle.getAttribute("aria-expanded") === "false"));
}
