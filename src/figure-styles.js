import { defaultFigureSettings } from "./figure.js";

// These keys change the appearance of a plot without changing its data or layout dimensions.
const {
  fontFamily, fontSizePt, axisWidthPt, lineWidthPt, frame, tickDirection,
  grid, gridDirection, legendPosition, legendAlign, legendColumns,
} = defaultFigureSettings;
const engineering = {
  fontFamily, fontSizePt, axisWidthPt, lineWidthPt, frame, tickDirection,
  grid, gridDirection, legendPosition, legendAlign, legendColumns,
};

export const figureStyles = [
  {
    id: "engineering",
    label: "工学",
    description: "Times New Roman 10 pt・内向き目盛・上に凡例",
    settings: { ...engineering },
  },
  {
    id: "physical",
    label: "物理・天文",
    description: "四辺の枠・内向き目盛・補助線なし",
    settings: { ...engineering, frame: "box", axisWidthPt: 0.7, lineWidthPt: 1.15 },
  },
  {
    id: "life",
    label: "生命科学・医学",
    description: "Arial 10 pt・外向き目盛・補助線なし",
    settings: {
      ...engineering, fontFamily: "Arial", tickDirection: "out",
      axisWidthPt: 0.65, lineWidthPt: 1.1, legendAlign: "left",
    },
  },
  {
    id: "behavioral",
    label: "心理・社会科学",
    description: "Arial 11 pt・淡い横補助線・下に凡例",
    settings: {
      ...engineering, fontFamily: "Arial", fontSizePt: 11, tickDirection: "out", lineWidthPt: 1.35,
      grid: true, gridDirection: "horizontal", legendPosition: "bottom",
    },
  },
];

export function matchFigureStyle(settings) {
  return figureStyles.find(style =>
    Object.entries(style.settings).every(([key, value]) => settings[key] === value)
  )?.id ?? "";
}
