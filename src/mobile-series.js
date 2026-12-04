import { icon } from "./icons.js";

export function mountMobileSeries(panel) {
  const toggle = panel.ownerDocument.createElement("button");
  toggle.type = "button";
  toggle.className = "text-button small mobile-series-toggle";
  toggle.setAttribute("aria-controls", "series-list new-series bulk");
  toggle.innerHTML = `<span></span>${icon("chevron")}`;
  const label = toggle.querySelector("span");
  panel.querySelector(".panel-head").insertBefore(toggle, panel.querySelector("#bulk"));

  function setExpanded(expanded) {
    panel.dataset.mobileSeriesOpen = String(expanded);
    toggle.setAttribute("aria-expanded", String(expanded));
    label.textContent = expanded ? "閉じる" : "表示";
    toggle.setAttribute("aria-label", expanded ? "系列を閉じる" : "系列を表示");
  }

  toggle.addEventListener("click", () => setExpanded(toggle.getAttribute("aria-expanded") === "false"));
  setExpanded(false);
}
