'use client';

// Moved verbatim from components/meal-logger-client.tsx.
import clsx from 'clsx';

export function ChatBubble({
  role,
  children,
  compact = false,
  tone = 'default',
}: {
  role: 'assistant' | 'user';
  children: React.ReactNode;
  compact?: boolean;
  tone?: 'default' | 'warning' | 'success';
}) {
  return (
    <div className={clsx('flex w-full', role === 'user' ? 'justify-end' : 'justify-start')}>
      <div
        className={clsx(
          'chat-bubble max-w-[90%] rounded-[22px] px-3.5 py-2.75 sm:max-w-[82%]',
          compact && 'px-3 py-2.25',
          role === 'assistant' && tone === 'default' && 'chat-bubble-assistant',
          role === 'assistant' && tone === 'warning' && 'chat-bubble-assistant-warning',
          role === 'assistant' && tone === 'success' && 'border border-emerald-200 bg-emerald-50 text-emerald-900',
          role === 'user' && 'chat-bubble-user',
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function TypingBubble({ title = 'Give me a second', subtitle = 'I’m checking the closest match.' }: { title?: string; subtitle?: string }) {
  return (
    <ChatBubble role="assistant" compact>
      <div className="flex items-center gap-3 text-sm text-slate-600">
        <div className="chat-typing-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
        <div>
          <p className="font-medium text-slate-900">{title}</p>
          <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
        </div>
      </div>
    </ChatBubble>
  );
}
