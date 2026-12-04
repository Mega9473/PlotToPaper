import { readFile, writeFile } from "node:fs/promises";
const root = new URL("./", import.meta.url);
const read = (file) => readFile(new URL(file, root), "utf8");
const modules = ["math","math-labels","input","emf","figure","figure-styles","icons","inspector","parameters","data-editor","project","preview-pan","mobile-series","figure-placement","preview-edit","control-help","graph-tabs","guide-tour","app"];
// All imports are local named exports. Keeping a scope per module also makes the HTML work directly from disk.
const blocks = await Promise.all(modules.map(async name => {
  const names = [];
  const body = (await read("src/" + name + ".js"))
    .replace(/^import\s*\{([^}]+)\}\s*from\s*["']\.\/([^"']+)\.js["'];?\s*$/gm, (_,members,dep) => "const {" + members + "} = modules[" + JSON.stringify(dep) + "];")
    .replace(/^export\s+((?:async\s+)?(?:function|class|const|let)\s+)(\w+)/gm, (_,decl,id) => { names.push(id); return decl + id; });
  return "modules[" + JSON.stringify(name) + "]=(()=>{\n" + body + "\nreturn {" + names.join(",") + "};})();";
}));
const js = "'use strict';\n(()=>{const modules=Object.create(null);\n" + blocks.join("\n") + "\n})();";
const styles = ["theme","inspector","preview-pan","data-flow","mobile-series","figure-placement","preview-edit","control-help","graph-tabs","guide-tour"];
const css = (await Promise.all(styles.map(name => read("src/" + name + ".css")))).join("\n");
const html = (await read("page.html")).replace("/* THEME */", () => css).replace("/* PROGRAM */", () => js.replace(/<\/script/gi,"<\\/script"));
await writeFile(new URL("index.html",root),html);
