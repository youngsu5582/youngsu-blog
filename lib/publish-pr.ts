import { execFileSync } from "child_process";
import type { PublishPr } from "@/lib/publish-pr-shared";

export { findPrForPaths, type PublishPr } from "@/lib/publish-pr-shared";

/**
 * Admin 이 만든 발행 PR(`publish/*` 브랜치)을 찾고, 그 PR 이 이어서 고쳐도 되는 PR 인지 확인한다.
 *
 * 발행 화면은 PR 번호만 보낸다. 브랜치 이름은 서버가 GitHub 에서 다시 읽어 확인한다 —
 * 화면이 보낸 브랜치 이름으로 푸시하면 main 이나 다른 브랜치에 커밋이 들어갈 수 있다.
 */

export const PUBLISH_BRANCH_PREFIX = "publish/";

/** 발행 라우트가 만드는 브랜치 이름(`publish/<날짜>-<slug>-<시각>`)만 받는다. */
const PUBLISH_BRANCH_PATTERN = /^publish\/[A-Za-z0-9가-힣._-]+$/;

const PR_FIELDS = "number,title,body,url,headRefName,baseRefName,state,isCrossRepository,files,updatedAt";

export class PublishPrError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

interface GhPr {
  number: number;
  title?: string;
  body?: string;
  url?: string;
  headRefName?: string;
  baseRefName?: string;
  state?: string;
  isCrossRepository?: boolean;
  files?: { path: string }[] | null;
  updatedAt?: string;
}

export type CommandRunner = (command: "gh" | "git", args: string[], cwd: string) => string;

const runCommand: CommandRunner = (command, args, cwd) =>
  execFileSync(command, args, { cwd, encoding: "utf-8" }).trim();

export function isPublishBranch(name: unknown): name is string {
  return typeof name === "string" && PUBLISH_BRANCH_PATTERN.test(name) && !name.includes("..");
}

/** 열린 발행 PR 이 아니면 null. base 가 main 이고, 같은 저장소의 `publish/*` 브랜치여야 한다. */
export function toPublishPr(raw: GhPr): PublishPr | null {
  if (raw.state && raw.state !== "OPEN") return null;
  if (raw.baseRefName !== "main" || raw.isCrossRepository) return null;
  if (!isPublishBranch(raw.headRefName)) return null;
  return {
    number: raw.number,
    title: raw.title ?? "",
    body: raw.body ?? "",
    url: raw.url ?? "",
    branch: raw.headRefName,
    files: (raw.files ?? []).map((file) => file.path),
    updatedAt: raw.updatedAt ?? "",
  };
}

export function listOpenPublishPrs(cwd: string, run: CommandRunner = runCommand): PublishPr[] {
  const output = run("gh", ["pr", "list", "--state", "open", "--base", "main", "--limit", "50", "--json", PR_FIELDS], cwd);
  const raw = JSON.parse(output || "[]") as GhPr[];
  return raw.map(toPublishPr).filter((pr): pr is PublishPr => pr !== null);
}

export function parsePrNumber(value: unknown): number | null {
  const number = typeof value === "string" ? Number(value) : value;
  return typeof number === "number" && Number.isInteger(number) && number > 0 ? number : null;
}

/** PR 번호로 다시 읽어 열린 발행 PR 인지 확인한다. 아니면 [PublishPrError]. */
export function getOpenPublishPr(cwd: string, prNumber: unknown, run: CommandRunner = runCommand): PublishPr {
  const number = parsePrNumber(prNumber);
  if (!number) throw new PublishPrError("PR 번호가 올바르지 않습니다");

  let raw: GhPr;
  try {
    raw = JSON.parse(run("gh", ["pr", "view", String(number), "--json", PR_FIELDS], cwd));
  } catch {
    throw new PublishPrError(`PR #${number} 을 찾을 수 없습니다`, 404);
  }
  const pr = toPublishPr(raw);
  if (!pr) {
    throw new PublishPrError(`PR #${number} 은 열려 있는 발행 PR(publish/* → main)이 아니라 고칠 수 없습니다`, 409);
  }
  return pr;
}

/** PR 브랜치를 원격 추적 브랜치로 가져온다. 이름을 refspec 으로 적어 단일 브랜치 clone 에서도 갱신된다. */
export function fetchPublishBranch(cwd: string, branch: string, run: CommandRunner = runCommand) {
  if (!isPublishBranch(branch)) throw new PublishPrError("발행 브랜치가 아닙니다");
  run("git", ["fetch", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`], cwd);
}
