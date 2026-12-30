import { readFile, writeFile } from "node:fs/promises";
const root = new URL("./", import.meta.url);
const read = (file) => readFile(new URL(file, root), "utf8");
const write = (file, content) => writeFile(new URL(file, root), content);
const site = new URL("https://mega9473.github.io/PlotToPaper/");
const appUrl = site.href;
const guideUrl = new URL("guide.html", site).href;
const imageUrl = new URL("assets/plotpress-og.png", site).href;
const imageAlt = "Plotpressで描いた3本のガウス関数の作図見本";
const templateMetadata = '<meta name="robots" content="noindex"><!-- METADATA -->';

const escapeHtml = (value) => String(value).replace(/[&<>"]/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]
);

function pageMetadata({ title, description, url, structuredData }) {
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}">`,
    `<link rel="canonical" href="${escapeHtml(url)}">`,
    `<link rel="icon" type="image/svg+xml" sizes="any" href="assets/favicon.svg">`,
    ...Object.entries({
      "og:type": "website",
      "og:locale": "ja_JP",
      "og:site_name": "Plotpress",
      "og:title": title,
      "og:description": description,
      "og:url": url,
      "og:image": imageUrl,
      "og:image:type": "image/png",
      "og:image:width": "1200",
      "og:image:height": "630",
      "og:image:alt": imageAlt
    }).map(([property, value]) => `<meta property="${property}" content="${escapeHtml(value)}">`),
    ...Object.entries({
      "twitter:card": "summary_large_image",
      "twitter:title": title,
      "twitter:description": description,
      "twitter:image": imageUrl,
      "twitter:image:alt": imageAlt
    }).map(([name, value]) => `<meta name="${name}" content="${escapeHtml(value)}">`),
    `<script type="application/ld+json">${JSON.stringify({
      "@context": "https://schema.org",
      ...structuredData
    }).replace(/</g, "\\u003c")}</script>`
  ].join("\n");
}

function addMetadata(template, metadata) {
  if (!template.includes(templateMetadata)) throw new Error("Missing page metadata marker");
  return template.replace(templateMetadata, () => pageMetadata(metadata));
}

const modules = ["math","math-labels","input","emf","figure","figure-styles","icons","inspector","parameters","data-editor","project","preview-pan","slide-preview","mobile-series","figure-placement","preview-edit","control-help","graph-tabs","guide-tour","practice","series-order","bulk-style","app"];
// All imports are local named exports. Keeping a scope per module also makes the HTML work directly from disk.
const blocks = await Promise.all(modules.map(async name => {
  const names = [];
  const body = (await read("src/" + name + ".js"))
    .replace(/^import\s*\{([^}]+)\}\s*from\s*["']\.\/([^"']+)\.js["'];?\s*$/gm, (_,members,dep) => "const {" + members + "} = modules[" + JSON.stringify(dep) + "];")
    .replace(/^export\s+((?:async\s+)?(?:function|class|const|let)\s+)(\w+)/gm, (_,decl,id) => { names.push(id); return decl + id; });
  return "modules[" + JSON.stringify(name) + "]=(()=>{\n" + body + "\nreturn {" + names.join(",") + "};})();";
}));
const js = "'use strict';\n(()=>{const modules=Object.create(null);\n" + blocks.join("\n") + "\n})();";
const styles = ["theme","inspector","preview-pan","data-flow","mobile-series","figure-placement","preview-edit","control-help","graph-tabs","guide-tour","series-order","bulk-style","slide-preview"];
styles.push("workspace");
const css = (await Promise.all(styles.map(name => read("src/" + name + ".css")))).join("\n");
const appDescription = "数式やCSVから論文用のグラフを作るブラウザーツール。原稿の段幅、書体、解像度を指定し、SVG・EMF・TIFF・PNG・JPEG・PDFで出力できます。";
const appId = appUrl + "#app";
const appHtml = addMetadata(await read("page.html"), {
  title: "Plotpress | 論文用グラフ作成ツール",
  description: appDescription,
  url: appUrl,
  structuredData: {
    "@type": "WebApplication",
    "@id": appId,
    name: "Plotpress",
    description: appDescription,
    url: appUrl,
    inLanguage: "ja",
    applicationCategory: "EducationalApplication",
    browserRequirements: "JavaScriptが必要",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: 0, priceCurrency: "JPY" },
    softwareHelp: { "@id": guideUrl + "#guide" }
  }
}).replace("/* THEME */", () => css).replace("/* PROGRAM */", () => js.replace(/<\/script/gi,"<\\/script"));

const [guideTemplate, guideCss] = await Promise.all([read("site/guide.html"), read("site/guide.css")]);
const guideTitle = "Plotpressの使い方";
const guideDescription = "数式やCSVからグラフを作る手順、サンプリング周波数からの時間軸設定、箱ひげ図・EMMの入力、Wordの段幅に合わせた出力方法を解説します。";
const guideUpdated = guideTemplate.match(/<time datetime="(\d{4}-\d{2}-\d{2})">/)?.[1];
if (!guideUpdated) throw new Error("Missing guide update date");
const guideHtml = addMetadata(guideTemplate, {
  title: guideTitle + " | 数式・CSVの作図と論文用の出力",
  description: guideDescription,
  url: guideUrl,
  structuredData: {
    "@type": "TechArticle",
    "@id": guideUrl + "#guide",
    headline: guideTitle,
    description: guideDescription,
    url: guideUrl,
    mainEntityOfPage: guideUrl,
    dateModified: guideUpdated,
    inLanguage: "ja",
    about: { "@id": appId }
  }
}).replace("/* GUIDE_STYLE */", () => guideCss);

// GitHub project Pages shares its host's robots.txt with the owner's other sites.
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${appUrl}</loc></url>
  <url><loc>${guideUrl}</loc><lastmod>${guideUpdated}</lastmod></url>
</urlset>
`;
await Promise.all([write("index.html", appHtml), write("guide.html", guideHtml), write("sitemap.xml", sitemap)]);
