// Lumen Coast Courier — hand-in program.
// Copies game/ and screenshots/ into the output directory (MAKEFUN_OUTPUT_DIR,
// or /output in the grader) and writes dossier.json with the kit's library.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoDir = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// The gate's caps, as RULES.txt states them.
const CAPS = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1_000,
};

function clearContents(dir: string): void {
  // Empty the directory itself, never remove it: the grader owns /output.
  mkdirSync(dir, { recursive: true });
  for (const entry of readdirSync(dir)) {
    rmSync(join(dir, entry), { recursive: true, force: true });
  }
}

function copyTree(name: string): void {
  const from = join(repoDir, name);
  if (!existsSync(from)) throw new Error(`missing ${name}/ next to main.ts`);
  cpSync(from, join(outputDir, name), { recursive: true, dereference: false });
}

function requireScreenshots(): void {
  // Fail loudly here rather than hand in a dossier the gate would refuse.
  const shots = readdirSync(join(repoDir, "screenshots"))
    .filter((name) => /\.(png|jpe?g)$/i.test(name));
  if (shots.length < 3 || shots.length > 4) {
    throw new Error(`screenshots/ must hold 3 or 4 images, found ${shots.length}`);
  }
}

requireScreenshots();
clearContents(outputDir);
copyTree("game");
copyTree("screenshots");
writeFileSync(join(outputDir, "dossier.json"), buildDossier(outputDir, CAPS));
console.log("Lumen Coast Courier handed in: game/, screenshots/, dossier.json");
