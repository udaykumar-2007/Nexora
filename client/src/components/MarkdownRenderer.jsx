import { useMemo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import Prism from 'prismjs';
import 'prismjs/themes/prism-tomorrow.css';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-go';
import 'prismjs/components/prism-markup-templating';
import 'prismjs/components/prism-php';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-bash';
import { Copy } from 'lucide-react';
import { copyText } from '../utils/downloadUtils.js';

const LANG_ALIASES = {
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  'c++': 'cpp',
  sh: 'bash',
  shell: 'bash',
  html: 'markup',
  xml: 'markup',
};

function CodeBlock({ className, children }) {
  const match = /language-([\w+-]+)/.exec(className || '');
  const rawLang = match ? match[1].toLowerCase() : '';
  const lang = LANG_ALIASES[rawLang] || rawLang;
  const codeText = String(children).replace(/\n$/, '');

  const highlightedHtml = useMemo(() => {
    if (lang && Prism.languages[lang]) {
      try {
        return Prism.highlight(codeText, Prism.languages[lang], lang);
      } catch {
        return null;
      }
    }
    return null;
  }, [codeText, lang]);

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-slate-200 dark:border-white/10 bg-[#0d1117]">
      <div className="flex items-center justify-between px-3.5 py-2 bg-[#161b22] border-b border-white/10 text-xs text-slate-400">
        <span className="font-mono uppercase tracking-wider">{rawLang || 'code'}</span>
        <button
          type="button"
          onClick={() => copyText(codeText, 'Code copied to clipboard')}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-white/10 text-slate-300 transition"
        >
          <Copy className="w-3.5 h-3.5" />
          Copy
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-[13px] leading-relaxed font-mono m-0 bg-transparent">
        {highlightedHtml ? (
          <code
            className={`language-${lang}`}
            dangerouslySetInnerHTML={{ __html: highlightedHtml }}
          />
        ) : (
          <code className="text-slate-100">{codeText}</code>
        )}
      </pre>
    </div>
  );
}

export default function MarkdownRenderer({ content }) {
  return (
    <div className="prose prose-sm sm:prose-base dark:prose-invert max-w-none prose-headings:font-semibold prose-a:text-violet-500 prose-pre:p-0 prose-pre:bg-transparent prose-code:before:content-none prose-code:after:content-none">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ inline, className, children, ...props }) {
            const isBlock = !inline && (className || String(children).includes('\n'));
            if (isBlock) {
              return <CodeBlock className={className}>{children}</CodeBlock>;
            }
            return (
              <code
                className="px-1.5 py-0.5 rounded-md bg-slate-200/80 dark:bg-white/10 text-violet-600 dark:text-cyan-300 font-mono text-[0.85em]"
                {...props}
              >
                {children}
              </code>
            );
          },
        }}
      >
        {content || ''}
      </ReactMarkdown>
    </div>
  );
}
