import fs from "fs";
import matter from "gray-matter";

/**
 * Serialize frontmatter data to YAML format
 * Handles arrays, booleans, numbers, and strings with proper escaping
 */
export function serializeFrontmatter(data: Record<string, unknown>): string {
  const entries = Object.entries(data).filter(([, value]) => value !== undefined && value !== null);
  return matter.stringify("", Object.fromEntries(entries)).trimEnd();
}

/**
 * Update frontmatter in a file while preserving the content
 * Merges existing frontmatter with updates and rewrites the file
 */
export function updateFrontmatter(filePath: string, updates: Record<string, unknown>): void {
  const raw = fs.readFileSync(filePath, "utf-8");
  const { data, content } = matter(raw);

  const merged = { ...data, ...updates };
  const frontmatterYaml = serializeFrontmatter(merged);

  fs.writeFileSync(filePath, frontmatterYaml + "\n\n" + content.trim() + "\n", "utf-8");
}
