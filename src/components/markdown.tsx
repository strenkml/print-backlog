import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { cn } from "@/lib/utils";

/** An element that drops the `node` prop react-markdown passes, and adds classes. */
function styled(Tag: React.ElementType, classes: string, extra: Record<string, unknown> = {}) {
  return function Styled(props: { node?: unknown; className?: string }) {
    const rest: Record<string, unknown> = { ...props };
    delete rest.node;
    return <Tag {...rest} {...extra} className={cn(classes, props.className)} />;
  };
}

/**
 * Renders user-written markdown (descriptions, comments). Raw HTML is not rendered, images are
 * shown as their alt text, links open in a new tab, and a single newline is a line break so plain
 * text written before markdown support looks the same.
 */
export function Markdown({ children, className }: { children: string; className?: string }) {
  return (
    <div className={cn("space-y-2 break-words text-sm [&>*:first-child]:mt-0 [&_pre_code]:rounded-none [&_pre_code]:bg-transparent [&_pre_code]:p-0", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        skipHtml
        components={{
          a: styled("a", "text-primary underline underline-offset-2 hover:no-underline", { target: "_blank", rel: "noopener noreferrer nofollow" }),
          img: ({ alt }: { alt?: string }) => <span className="text-zinc-500">{alt}</span>,
          h1: styled("h3", "mt-3 text-base font-semibold"),
          h2: styled("h3", "mt-3 text-base font-semibold"),
          h3: styled("h4", "mt-2 font-semibold"),
          h4: styled("h4", "mt-2 font-semibold"),
          h5: styled("h4", "mt-2 font-semibold"),
          h6: styled("h4", "mt-2 font-semibold"),
          ul: styled("ul", "list-disc space-y-0.5 pl-5"),
          ol: styled("ol", "list-decimal space-y-0.5 pl-5"),
          blockquote: styled("blockquote", "border-l-2 border-zinc-300 pl-3 text-zinc-600"),
          hr: () => <hr className="border-zinc-200" />,
          pre: styled("pre", "overflow-x-auto rounded-md bg-zinc-100 p-2.5 text-[0.85em]"),
          code: ({ className, ...p }: { node?: unknown; className?: string }) => {
            const rest: Record<string, unknown> = { ...p };
            delete rest.node;
            // Fenced blocks arrive with a language class and sit inside <pre>; inline code gets the chip style.
            return <code {...rest} className={className ? cn("font-mono", className) : "rounded bg-zinc-100 px-1 py-0.5 font-mono text-[0.85em]"} />;
          },
          table: ({ children }: { children?: React.ReactNode }) => (
            <div className="overflow-x-auto">
              <table className="border-collapse text-sm">{children}</table>
            </div>
          ),
          th: styled("th", "border border-zinc-200 bg-zinc-100 px-2 py-1 text-left font-semibold"),
          td: styled("td", "border border-zinc-200 px-2 py-1"),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}

/** One-line reminder shown under inputs that accept markdown, with a link to the syntax. */
export function MarkdownHint() {
  return (
    <>
      Markdown works: **bold**, *italic*, lists, [links](https://…), `code`.{" "}
      <a href="https://www.markdownguide.org/basic-syntax/" target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2 hover:no-underline">
        Syntax guide
      </a>
    </>
  );
}
