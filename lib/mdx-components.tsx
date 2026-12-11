import * as React from "react";
import Image from "next/image";
import { Hash } from "lucide-react";
import { CodeCopyButton } from "@/components/mdx/code-copy-button";
import { ImageZoom } from "@/components/mdx/image-zoom";
import { Mermaid } from "@/components/mdx/mermaid";
import { Callout, parseBlockquoteAlert } from "@/components/mdx/callout";

// MDX에서 사용할 커스텀 컴포넌트
export const mdxComponents = {
  h1: ({ children, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h1 className="text-3xl font-bold mt-8 mb-4 tracking-tight" {...props}>
      {children}
    </h1>
  ),
  h2: ({ children, id, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h2 className="text-2xl font-semibold mt-8 mb-3 border-b border-border pb-2 group flex items-center gap-2" id={id} {...props}>
      <Hash className="h-5 w-5 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground flex-shrink-0" />
      {children}
    </h2>
  ),
  h3: ({ children, id, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h3 className="text-xl font-semibold mt-6 mb-2 group flex items-center gap-2" id={id} {...props}>
      <Hash className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground flex-shrink-0" />
      {children}
    </h3>
  ),
  h4: ({ children, id, ...props }: React.HTMLAttributes<HTMLHeadingElement>) => (
    <h4 className="text-lg font-semibold mt-4 mb-2 group flex items-center gap-2" id={id} {...props}>
      <Hash className="h-4 w-4 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground flex-shrink-0" />
      {children}
    </h4>
  ),
  p: ({ children, ...props }: React.HTMLAttributes<HTMLParagraphElement>) => (
    <p className="leading-7 mb-4" {...props}>
      {children}
    </p>
  ),
  a: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a
      href={href}
      className="text-primary underline underline-offset-4 hover:text-primary/80 transition-colors"
      target={href?.startsWith("http") ? "_blank" : undefined}
      rel={href?.startsWith("http") ? "noopener noreferrer" : undefined}
      {...props}
    >
      {children}
    </a>
  ),
  ul: ({ children, ...props }: React.HTMLAttributes<HTMLUListElement>) => (
    <ul className="list-disc pl-6 mb-4 space-y-1" {...props}>
      {children}
    </ul>
  ),
  ol: ({ children, ...props }: React.HTMLAttributes<HTMLOListElement>) => (
    <ol className="list-decimal pl-6 mb-4 space-y-1" {...props}>
      {children}
    </ol>
  ),
  li: ({ children, ...props }: React.HTMLAttributes<HTMLLIElement>) => (
    <li className="leading-7" {...props}>
      {children}
    </li>
  ),
  blockquote: ({ children, ...props }: React.HTMLAttributes<HTMLQuoteElement>) => {
    // Check for GitHub-style alerts (e.g., > [!NOTE])
    const alert = parseBlockquoteAlert(children);

    if (alert) {
      return (
        <Callout type={alert.type} title={alert.title}>
          {alert.content}
        </Callout>
      );
    }

    // Regular blockquote
    return (
      <blockquote
        className="border-l-4 border-primary/30 pl-4 italic text-muted-foreground my-4"
        {...props}
      >
        {children}
      </blockquote>
    );
  },
  table: ({ children, ...props }: React.HTMLAttributes<HTMLTableElement>) => (
    <div className="overflow-x-auto my-4">
      <table className="w-full border-collapse text-sm" {...props}>
        {children}
      </table>
    </div>
  ),
  th: ({ children, ...props }: React.HTMLAttributes<HTMLTableCellElement>) => (
    <th className="border border-border px-4 py-2 text-left font-semibold bg-muted" {...props}>
      {children}
    </th>
  ),
  td: ({ children, ...props }: React.HTMLAttributes<HTMLTableCellElement>) => (
    <td className="border border-border px-4 py-2" {...props}>
      {children}
    </td>
  ),
  pre: ({ children, ...props }: React.HTMLAttributes<HTMLPreElement>) => {
    // Extract code text from children for copy button
    const extractCodeText = (node: React.ReactNode): string => {
      if (typeof node === "string") return node;
      if (React.isValidElement(node)) {
        const element = node as React.ReactElement<{ children?: React.ReactNode }>;
        if (element.props.children) {
          return extractCodeText(element.props.children);
        }
      }
      if (Array.isArray(node)) {
        return node.map(extractCodeText).join("");
      }
      return "";
    };

    // Mermaid 코드 블록 감지 (rehype-pretty-code는 pre에 data-language 속성 추가)
    const dataLanguage = (props as Record<string, unknown>)["data-language"];
    if (dataLanguage === "mermaid") {
      const code = extractCodeText(children);
      return <Mermaid code={code} />;
    }

    const codeText = extractCodeText(children);

    return (
      <div className="relative group">
        <pre className="overflow-x-auto rounded-lg border border-border bg-muted text-foreground p-4 my-4 text-sm" {...props}>
          {children}
        </pre>
        {codeText && <CodeCopyButton code={codeText} language={typeof dataLanguage === "string" ? dataLanguage : undefined} />}
      </div>
    );
  },
  code: ({ children, className, ...props }: React.HTMLAttributes<HTMLElement>) => {
    // 인라인 코드 (className이 없으면 인라인)
    if (!className) {
      return (
        // 공백 없는 긴 SQL·로그 한 줄이 줄 끝을 넘을 때만 끊는다 (표 열 폭 계산엔 영향 없음)
        <code className="bg-muted px-1.5 py-0.5 rounded text-sm font-mono wrap-break-word" {...props}>
          {children}
        </code>
      );
    }
    // 코드 블록 (pre 안의 code) - rehype-pretty-code handles this
    return (
      <code className={className} {...props}>
        {children}
      </code>
    );
  },
  figure: ({ children, ...props }: React.HTMLAttributes<HTMLElement>) => {
    // rehype-pretty-code wraps code blocks in <figure data-rehype-pretty-code-figure>
    const isFigureCodeBlock = "data-rehype-pretty-code-figure" in props;

    if (isFigureCodeBlock) {
      // Extract code text for copy button
      const extractCodeText = (node: React.ReactNode): string => {
        if (typeof node === "string") return node;
        if (React.isValidElement(node)) {
          const element = node as React.ReactElement<{ children?: React.ReactNode }>;
          if (element.props.children) {
            return extractCodeText(element.props.children);
          }
        }
        if (Array.isArray(node)) {
          return node.map(extractCodeText).join("");
        }
        return "";
      };

      const codeText = extractCodeText(children);

      return (
        <div className="relative group my-4">
          <figure {...props}>{children}</figure>
          {codeText && <CodeCopyButton code={codeText} language={typeof (props as Record<string, unknown>)["data-language"] === "string" ? (props as Record<string, string>)["data-language"] : undefined} />}
        </div>
      );
    }

    // Regular figure (images, etc.)
    return <figure {...props}>{children}</figure>;
  },
  hr: () => <hr className="my-8 border-border" />,
  Callout,
  img: ({ src, alt = "" }: React.ImgHTMLAttributes<HTMLImageElement>) => {
    const sizeMatch = alt?.match(/^(\d+)$/);
    const customWidth = sizeMatch ? Number(sizeMatch[1]) : null;
    const displayAlt = customWidth ? "" : alt;
    const imageSrc = typeof src === "string" ? src : "";
    // 본문 외부 이미지(imgur · R2 · CloudFront 등)는 원래 CDN 에서 그대로 받는다.
    // Vercel 이미지 변환 무료 한도(월 5,000회)를 본문 이미지 수백 장이 다 써 버리기 때문.
    const isRemote = /^https?:\/\//.test(imageSrc);

    return (
      <ImageZoom>
        <Image
          src={imageSrc}
          alt={displayAlt}
          unoptimized={isRemote}
          width={customWidth || 800}
          height={customWidth ? Math.round(customWidth * 0.5) : 400}
          className="rounded-lg my-4"
          loading="lazy"
          sizes="(max-width: 768px) 100vw, (max-width: 1200px) 80vw, 60vw"
          {...(customWidth ? { style: { maxWidth: customWidth, width: "100%", height: "auto" } } : {})}
        />
      </ImageZoom>
    );
  },
};
