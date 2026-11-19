import { useEffect, useMemo, useRef, useState } from 'react';
import { SEL } from '../selectors';
import { useTemplates } from '../templatesStore';
import { renderTemplate } from '../pro/parser';
import { useFeature } from '../settings/store';
import type { MessageTemplate } from '../db';

interface SlashTrigger {
  query: string;
  isContentEditable: boolean;
  node?: Node;
  startOffset: number;
  endOffset: number;
}

let slashPopupCurrentlyOpen = false;
export function isSlashPopupOpen(): boolean {
  return slashPopupCurrentlyOpen;
}

function SlashCommandsInner() {
  const { templates } = useTemplates();
  const [trigger, setTrigger] = useState<SlashTrigger | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<SlashTrigger | null>(null);
  triggerRef.current = trigger;

  // Filter templates matching current query
  const matchingTemplates = useMemo(() => {
    if (!trigger) return [];
    const q = trigger.query.toLowerCase();
    if (!q) return templates;
    return templates.filter(
      t =>
        t.title.toLowerCase().includes(q) ||
        t.body.toLowerCase().includes(q) ||
        t.title.toLowerCase().replace(/[^a-z0-9]/g, '').includes(q)
    );
  }, [trigger, templates]);

  const popupOpen = Boolean(trigger && matchingTemplates.length > 0);

  // Reset index when matches change
  useEffect(() => {
    setSelectedIndex(0);
  }, [matchingTemplates.length]);

  useEffect(() => {
    slashPopupCurrentlyOpen = popupOpen;
    return () => {
      slashPopupCurrentlyOpen = false;
    };
  }, [popupOpen]);

  const setTriggerIfChanged = (next: SlashTrigger | null) => {
    const prev = triggerRef.current;
    if (prev === next) return;
    if (
      prev &&
      next &&
      prev.query === next.query &&
      prev.isContentEditable === next.isContentEditable &&
      prev.node === next.node &&
      prev.startOffset === next.startOffset &&
      prev.endOffset === next.endOffset
    ) {
      return;
    }
    triggerRef.current = next;
    setTrigger(next);
  };

  // Caret detection listeners attached ONCE (never re-bound while typing)
  useEffect(() => {
    const checkCaret = () => {
      const activeEl = document.activeElement as HTMLElement | null;
      if (!activeEl || (!activeEl.isContentEditable && activeEl.tagName !== 'TEXTAREA')) {
        setTriggerIfChanged(null);
        return;
      }

      if (activeEl.isContentEditable) {
        const ed = activeEl.closest?.(SEL.editable) as HTMLElement | null;
        if (ed) {
          const sel = window.getSelection();
          if (!sel || !sel.isCollapsed || !sel.focusNode) {
            setTriggerIfChanged(null);
            return;
          }
          const node = sel.focusNode;
          const offset = sel.focusOffset;
          const text = node.textContent || '';
          const textBefore = text.slice(0, offset);

          const match = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9_-]*)$/);
          if (match) {
            const slashIdx = textBefore.lastIndexOf('/');
            setTriggerIfChanged({
              query: match[1],
              isContentEditable: true,
              node,
              startOffset: slashIdx,
              endOffset: offset
            });
            return;
          }
        }
      } else if (activeEl.matches?.(SEL.textarea)) {
        const ta = activeEl as HTMLTextAreaElement;
        const offset = ta.selectionStart;
        const textBefore = ta.value.slice(0, offset);
        const match = textBefore.match(/(?:^|\s)\/([a-zA-Z0-9_-]*)$/);
        if (match) {
          const slashIdx = textBefore.lastIndexOf('/');
          setTriggerIfChanged({
            query: match[1],
            isContentEditable: false,
            startOffset: slashIdx,
            endOffset: offset
          });
          return;
        }
      }

      setTriggerIfChanged(null);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
        checkCaret();
      }
    };

    document.addEventListener('input', checkCaret);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('mouseup', checkCaret);

    return () => {
      document.removeEventListener('input', checkCaret);
      document.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('mouseup', checkCaret);
    };
  }, []);

  const expandTemplate = (template: MessageTemplate) => {
    const activeTrigger = triggerRef.current;
    if (!activeTrigger || !template) return;

    // Resolve personalization variables
    const titleEl = document.querySelector(SEL.headerTitle);
    const fullName = titleEl?.textContent?.trim() || '';
    const firstName = fullName.split(/\s+/)[0] || fullName;
    const now = new Date();
    const vars: Record<string, string> = {
      Name: fullName || 'there',
      'First Name': firstName || 'there',
      FirstName: firstName || 'there',
      Date: now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
      Time: now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    };

    const rendered = renderTemplate(template.body, vars);

    if (activeTrigger.isContentEditable && activeTrigger.node) {
      try {
        const range = document.createRange();
        range.setStart(activeTrigger.node, activeTrigger.startOffset);
        range.setEnd(activeTrigger.node, activeTrigger.endOffset);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        document.execCommand('insertText', false, rendered);
      } catch {
        // Fallback
        const ed = Array.from(document.querySelectorAll<HTMLElement>(SEL.editable)).find(e => e.offsetParent !== null);
        if (ed) {
          ed.focus();
          document.execCommand('insertText', false, rendered);
        }
      }
    } else {
      const ta = Array.from(document.querySelectorAll<HTMLTextAreaElement>(SEL.textarea)).find(e => e.offsetParent !== null);
      if (ta) {
        const before = ta.value.slice(0, activeTrigger.startOffset);
        const after = ta.value.slice(activeTrigger.endOffset);
        ta.value = before + rendered + after;
        ta.selectionStart = ta.selectionEnd = activeTrigger.startOffset + rendered.length;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }

    setTriggerIfChanged(null);
  };

  const matchingTemplatesRef = useRef(matchingTemplates);
  matchingTemplatesRef.current = matchingTemplates;
  const selectedIndexRef = useRef(selectedIndex);
  selectedIndexRef.current = selectedIndex;
  const expandTemplateRef = useRef(expandTemplate);
  expandTemplateRef.current = expandTemplate;

  // Keyboard navigation attached ONLY while popup is open
  useEffect(() => {
    if (!popupOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const list = matchingTemplatesRef.current;
      if (list.length === 0) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex(idx => (idx + 1) % list.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(idx => (idx - 1 + list.length) % list.length);
      } else if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        expandTemplateRef.current(list[selectedIndexRef.current]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setTriggerIfChanged(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [popupOpen]);

  if (!trigger || matchingTemplates.length === 0) return null;

  return (
    <div
      className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[2147483645] w-[420px] max-w-[92vw] rounded-2xl bg-[#1e2025] shadow-2xl border border-gray-700/80 p-2 font-sans text-gray-100 overflow-hidden animate-in fade-in zoom-in-95 duration-100 pointer-events-auto"
      onMouseDown={e => e.preventDefault()} // Keep focus in composer
    >
      {/* Top Header */}
      <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-gray-800 text-[11px] text-gray-400">
        <span className="font-semibold text-white flex items-center gap-1.5">
          <span>⚡</span>
          <span>Slash Templates (/{trigger.query})</span>
        </span>
        <span className="font-mono text-[10px]">
          ↵ / Tab to expand • Esc
        </span>
      </div>

      {/* Templates List */}
      <div ref={listRef} className="max-h-56 overflow-y-auto p-1 space-y-1">
        {matchingTemplates.map((t, idx) => {
          const isSelected = idx === selectedIndex;
          const shortcut = t.title.toLowerCase().replace(/[^a-z0-9]/g, '');

          return (
            <div
              key={t.id}
              onClick={() => expandTemplate(t)}
              onMouseEnter={() => setSelectedIndex(idx)}
              className={`flex flex-col gap-0.5 px-3 py-2 rounded-xl cursor-pointer transition-all ${
                isSelected
                  ? 'bg-blue-600 text-white shadow'
                  : 'hover:bg-white/5 text-gray-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-xs truncate">
                  {t.title}
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                    isSelected ? 'bg-blue-800 text-blue-100' : 'bg-gray-800 text-gray-400'
                  }`}
                >
                  /{shortcut}
                </span>
              </div>
              <p
                className={`text-[11px] truncate ${
                  isSelected ? 'text-blue-100' : 'text-gray-400'
                }`}
              >
                {t.body}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SlashCommands() {
  const enabled = useFeature('slashCommands');
  if (!enabled) return null;
  return <SlashCommandsInner />;
}
