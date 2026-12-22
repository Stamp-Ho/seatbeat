import { writeFile } from "node:fs/promises";
import { guideToMarkdown } from "../app/guide/content.ts";

await writeFile("docs/관리자 사용 가이드.md", guideToMarkdown(), "utf8");
console.log("Exported docs/관리자 사용 가이드.md");
