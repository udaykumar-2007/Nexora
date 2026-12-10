import { Bot, Copy, Download, FileText, RefreshCw, Sparkles, User } from 'lucide-react';
import MarkdownRenderer from './MarkdownRenderer.jsx';
import { copyText, downloadAudioFile, downloadTextFile, formatFileSize } from '../utils/downloadUtils.js';

export default function ChatMessageBubble({
  message,
  isLastAssistant = false,
  onRegenerate,
  regenerating = false,
}) {
  const isUser = message.role === 'user';
  const audioSrc = message.metadata?.audioDataUrl;

  return (
    <div className={`flex w-full animate-message ${isUser ? 'justify-end' : 'justify-start'}`}>
      <div className={`flex max-w-[92%] sm:max-w-[82%] gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
        <div
          className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center mt-0.5 ${
            isUser
              ? 'bg-violet-600 text-white shadow-sm'
              : 'bg-gradient-to-br from-violet-500/20 to-cyan-500/20 border border-violet-500/30 text-violet-500 dark:text-cyan-400'
          }`}
        >
          {isUser ? <User className="w-4 h-4" /> : <Sparkles className="w-4 h-4" />}
        </div>

        <div className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} min-w-0 flex-1`}>
          <div
            className={`rounded-2xl px-4 py-3 text-sm sm:text-[15px] leading-relaxed w-full ${
              isUser
                ? 'bg-gradient-to-br from-violet-600 to-indigo-600 text-white shadow-md'
                : 'bg-white dark:bg-[#171D29] border border-slate-200 dark:border-white/10 text-slate-800 dark:text-slate-100 shadow-sm'
            }`}
          >
            {message.attachments?.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mb-2.5">
                {message.attachments.map((att, idx) => (
                  <span
                    key={`${att.fileName}-${idx}`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${
                      isUser
                        ? 'bg-white/15 text-white'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span className="truncate max-w-[180px]">{att.fileName}</span>
                    {att.fileSize > 0 && <span className="opacity-75">({formatFileSize(att.fileSize)})</span>}
                  </span>
                ))}
              </div>
            )}

            {isUser ? (
              <p className="whitespace-pre-wrap break-words m-0">{message.content}</p>
            ) : (
              <MarkdownRenderer content={message.content} />
            )}

            {audioSrc && (
              <div className="mt-3 pt-3 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center gap-2">
                <audio controls src={audioSrc} className="h-9 max-w-full flex-1" />
                <button
                  type="button"
                  onClick={() => downloadAudioFile('nexora-voice.mp3', audioSrc)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Audio
                </button>
              </div>
            )}
          </div>

          {!isUser && (
            <div className="flex items-center gap-2 mt-1.5 px-1 text-xs text-slate-500 dark:text-slate-400">
              <button
                type="button"
                onClick={() => copyText(message.content, 'Response copied')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/10 hover:text-slate-800 dark:hover:text-slate-200 transition"
                title="Copy response"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>

              <button
                type="button"
                onClick={() => downloadTextFile('nexora-response.md', message.content, 'text/markdown;charset=utf-8')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/10 hover:text-slate-800 dark:hover:text-slate-200 transition"
                title="Download as Markdown"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>

              {isLastAssistant && onRegenerate && (
                <button
                  type="button"
                  onClick={onRegenerate}
                  disabled={regenerating}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/10 hover:text-slate-800 dark:hover:text-slate-200 transition disabled:opacity-50"
                  title="Regenerate response"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${regenerating ? 'animate-spin' : ''}`} />
                  <span>{regenerating ? 'Regenerating...' : 'Regenerate'}</span>
                </button>
              )}

              {message.metadata?.model && (
                <span className="hidden sm:inline-flex items-center gap-1 ml-1 opacity-60">
                  <Bot className="w-3 h-3" />
                  {message.metadata.model}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
