import React, { useState } from 'react';
import {
  Sparkles,
  TrendingUp,
  Wrench,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
  Calendar,
  HardDrive,
} from 'lucide-react';

export type ReleaseCategoryId = 'features' | 'improvements' | 'fixes' | 'important';

export interface ParsedReleaseSection {
  id: ReleaseCategoryId;
  title: string;
  items: string[];
}

export interface ParsedReleaseNotes {
  headline?: string;
  sections: ParsedReleaseSection[];
  hasAnyItems: boolean;
}

const SECTION_META: Record<
  ReleaseCategoryId,
  {
    title: string;
    badgeClass: string;
    cardClass: string;
    dotClass: string;
    Icon: React.FC<{ className?: string }>;
  }
> = {
  features: {
    title: 'New Features',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    cardClass: 'border-emerald-200/80 bg-emerald-50/25',
    dotClass: 'bg-emerald-600',
    Icon: Sparkles,
  },
  improvements: {
    title: 'Improvements',
    badgeClass: 'bg-sky-50 text-[#0F294A] border-sky-200',
    cardClass: 'border-slate-200 bg-slate-50/60',
    dotClass: 'bg-[#0F294A]',
    Icon: TrendingUp,
  },
  fixes: {
    title: 'Bug Fixes',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    cardClass: 'border-amber-200/80 bg-amber-50/25',
    dotClass: 'bg-amber-600',
    Icon: Wrench,
  },
  important: {
    title: 'Important Changes',
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
    cardClass: 'border-red-200/80 bg-red-50/25',
    dotClass: 'bg-red-600',
    Icon: ShieldAlert,
  },
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ');
}

function normalizeRawNotesToText(rawNotes: unknown): string {
  if (!rawNotes) return '';
  let text = '';
  if (typeof rawNotes === 'string') {
    text = rawNotes;
  } else if (Array.isArray(rawNotes)) {
    text = rawNotes
      .map((entry) => {
        if (typeof entry === 'string') return entry;
        if (entry && typeof entry === 'object') return String((entry as any).note || (entry as any).body || '');
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }

  if (!text.trim()) return '';

  // Convert HTML GitHub release feed markup cleanly into structured Markdown-like lines
  if (/<[a-z][\s\S]*>/i.test(text)) {
    text = text
      .replace(/<\s*h[1-6][^>]*>/gi, '\n### ')
      .replace(/<\s*\/h[1-6]\s*>/gi, '\n')
      .replace(/<\s*li[^>]*>/gi, '\n- ')
      .replace(/<\s*\/li\s*>/gi, '')
      .replace(/<\s*br\s*\/?>/gi, '\n')
      .replace(/<\s*\/p\s*>/gi, '\n')
      .replace(/<\s*p[^>]*>/gi, '')
      .replace(/<\s*(strong|b)[^>]*>/gi, '**')
      .replace(/<\s*\/(strong|b)\s*>/gi, '**')
      .replace(/<\s*code[^>]*>/gi, '`')
      .replace(/<\s*\/code\s*>/gi, '`')
      .replace(/<[^>]+>/g, '');
  }

  return decodeHtmlEntities(text).replace(/\r\n/g, '\n').trim();
}

function classifyHeading(heading: string): ReleaseCategoryId | 'mixed_improvements_fixes' | null {
  const h = heading.toLowerCase().trim();
  if (/important|breaking|migration|upgrade note|security|attention|notice/.test(h)) {
    return 'important';
  }
  if (/bug\s*fix|fixes|\bfix\b|resolved/.test(h) && /improve|enhance|polish|change|update/.test(h)) {
    return 'mixed_improvements_fixes';
  }
  if (/new\s*feature|features|\badded\b|\bnew\b/.test(h)) {
    return 'features';
  }
  if (/bug\s*fix|fixes|\bfix\b|resolved|defect/.test(h)) {
    return 'fixes';
  }
  if (/improve|enhance|polish|performance|change|update|what's new|whats new/.test(h)) {
    return 'improvements';
  }
  return null;
}

function inferBulletCategory(bullet: string, fallback: ReleaseCategoryId = 'improvements'): ReleaseCategoryId {
  const lower = bullet.toLowerCase();
  if (/breaking|upgrade note|upgrade guidance|installation notice|smartscreen|without uninstalling|important|security|credit note|install directly/.test(lower)) {
    return 'important';
  }
  if (/\bfix(ed|es)?\b|\bbug\b|mismatch|prevent|guard|reversal|void|clipping|overlap|error|fail|crash|resolve/.test(lower)) {
    return 'fixes';
  }
  if (/included modules|\badd(ed)?\b|\bnew\b|redesign|introduce|two-table|two table|wizard|tariff|zero-state/.test(lower)) {
    return 'features';
  }
  return fallback;
}

// Generic client-side safeguard: strips any external code-host URLs or raw file paths
// (Full release-note sanitization runs server-side and in the Electron main process.)
function sanitizeClientBullet(raw: string): { categoryOverride?: ReleaseCategoryId; text: string } | null {
  const plain = raw.replace(/\*\*/g, '').trim();
  if (!plain) return null;
  const lower = plain.toLowerCase();

  if (/\b(?:ci\/cd|pull request|commit\s+[0-9a-f]{7,}|git tag|push to main)\b/.test(lower)) {
    return null;
  }

  const sanitized = plain
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b(?:server|client|scripts|resources)\/[a-zA-Z0-9._/-]+/g, '')
    .replace(/\b[0-9a-f]{7,40}\b/g, (m) => (/^[0-9]+$/.test(m) ? m : ''))
    .replace(/\(\s*[,;:\s]*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .trim();

  if (!sanitized || sanitized.length < 8) return null;
  return { text: sanitized };
}

function cleanLineFormatting(line: string): string {
  return line
    .replace(/^[-*•]\s+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .replace(/`([^`]+)`/g, '$1')
    .trim();
}

export function parseReleaseNotes(rawNotes: unknown): ParsedReleaseNotes {
  const buckets: Record<ReleaseCategoryId, string[]> = {
    features: [],
    improvements: [],
    fixes: [],
    important: [],
  };

  const normalized = normalizeRawNotesToText(rawNotes);
  if (!normalized) {
    return {
      sections: [
        { id: 'features', title: SECTION_META.features.title, items: [] },
        { id: 'improvements', title: SECTION_META.improvements.title, items: [] },
        { id: 'fixes', title: SECTION_META.fixes.title, items: [] },
        { id: 'important', title: SECTION_META.important.title, items: [] },
      ],
      hasAnyItems: false,
    };
  }

  let headline: string | undefined;
  let currentHeadingType: ReleaseCategoryId | 'mixed_improvements_fixes' | null = null;

  for (const rawLine of normalized.split('\n')) {
    const line = rawLine.trim();
    if (!line || line === '---') continue;

    // Top-level release heading (`## MSK Logistics ERP v1.1.1`)
    if (/^#{1,2}\s+/.test(line)) {
      const hText = line.replace(/^#{1,2}\s+/, '').replace(/\*\*/g, '').trim();
      const matched = classifyHeading(hText);
      if (matched) {
        currentHeadingType = matched;
      } else if (!headline) {
        headline = hText;
      }
      continue;
    }

    // Sub-section heading (`### New Features` or bold standalone heading)
    if (/^#{3,6}\s+/.test(line) || (/^\*\*[^*]+:?\*\*$/.test(line) && line.length < 60)) {
      const hText = line.replace(/^#{3,6}\s+/, '').replace(/\*\*/g, '').replace(/:$/, '').trim();
      currentHeadingType = classifyHeading(hText) || 'improvements';
      continue;
    }

    const cleaned = cleanLineFormatting(line);
    if (!cleaned) continue;

    const sanitized = sanitizeClientBullet(cleaned);
    if (!sanitized) continue;

    if (sanitized.categoryOverride) {
      buckets[sanitized.categoryOverride].push(sanitized.text);
    } else if (currentHeadingType === 'mixed_improvements_fixes') {
      const inferred = inferBulletCategory(sanitized.text, 'improvements');
      buckets[inferred].push(sanitized.text);
    } else if (currentHeadingType) {
      buckets[currentHeadingType].push(sanitized.text);
    } else {
      const inferred = inferBulletCategory(sanitized.text, 'improvements');
      buckets[inferred].push(sanitized.text);
    }
  }

  const sections: ParsedReleaseSection[] = (['features', 'improvements', 'fixes', 'important'] as ReleaseCategoryId[]).map(
    (id) => ({
      id,
      title: SECTION_META[id].title,
      items: buckets[id],
    })
  );

  const hasAnyItems = sections.some((s) => s.items.length > 0);
  return { headline, sections, hasAnyItems };
}

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-800">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part.replace(/\*\*/g, '')}</React.Fragment>;
  });
}

function renderFormattedItem(item: string): React.ReactNode {
  // Format leading "**Bold Lead**: remainder" cleanly without dangerouslySetInnerHTML
  const boldMatch = item.match(/^\*\*([^*]+)\*\*[:\-\s]*(.*)$/);
  if (boldMatch) {
    return (
      <span>
        <strong className="font-bold text-slate-900">{boldMatch[1].trim()}</strong>
        {boldMatch[2] ? (
          <span className="text-slate-600">: {renderInlineBold(boldMatch[2].trim())}</span>
        ) : null}
      </span>
    );
  }
  const clean = item.replace(/\*\*/g, '');
  const colonIdx = clean.indexOf(': ');
  if (colonIdx > 2 && colonIdx < 42) {
    return (
      <span>
        <strong className="font-semibold text-slate-900">{clean.slice(0, colonIdx)}</strong>
        <span className="text-slate-600">: {clean.slice(colonIdx + 2)}</span>
      </span>
    );
  }
  return <span className="text-slate-700">{renderInlineBold(item)}</span>;
}

interface WhatsNewPanelProps {
  version: string;
  releaseDate?: string | null;
  releaseNotes?: string | any[];
  fileSize?: number | null;
  defaultExpanded?: boolean;
  isAvailableUpdate?: boolean;
}

export const WhatsNewPanel: React.FC<WhatsNewPanelProps> = ({
  version,
  releaseDate,
  releaseNotes,
  fileSize,
  defaultExpanded = true,
  isAvailableUpdate = false,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const parsed = parseReleaseNotes(releaseNotes);

  const formattedDate = (() => {
    if (!releaseDate) return null;
    const d = new Date(releaseDate);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  })();

  const formattedSize = (() => {
    if (!fileSize || fileSize <= 0) return null;
    const mb = fileSize / (1024 * 1024);
    return `${mb.toFixed(1)} MB`;
  })();

  return (
    <div
      className="rounded-xl border border-slate-200 bg-white shadow-2xs overflow-hidden"
      data-testid="whats-new-panel"
    >
      {/* Play Store-style "What's new" Header Bar */}
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 bg-slate-50/80 hover:bg-slate-100/80 border-b border-slate-200 transition-colors text-left cursor-pointer"
        aria-expanded={expanded}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-[13px] font-bold text-[#0F294A] tracking-tight">
              What&apos;s New
            </h4>
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-mono font-bold border ${
                isAvailableUpdate
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-[#EEF3F8] text-[#0F294A] border-[#CBD8E6]'
              }`}
            >
              v{version}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3 mt-1 text-[10.5px] text-slate-500">
            {formattedDate && (
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3 h-3 text-slate-400" />
                <span>Updated {formattedDate}</span>
              </span>
            )}
            {formattedSize && (
              <span className="inline-flex items-center gap-1 font-mono">
                <HardDrive className="w-3 h-3 text-slate-400" />
                <span>{formattedSize}</span>
              </span>
            )}
            {!formattedDate && !formattedSize && (
              <span>Software Release Notes</span>
            )}
          </div>
        </div>

        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 shrink-0">
          <span>{expanded ? 'Hide details' : 'View details'}</span>
          {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {/* Expandable Structured 4-Category Body */}
      {expanded && (
        <div className="p-4 space-y-3 text-xs">
          {!parsed.hasAnyItems ? (
            <p className="text-[11px] text-slate-500 italic py-1">
              General reliability and performance improvements are included in this release.
            </p>
          ) : (
            <div className="space-y-2.5">
              {parsed.sections.map((section) => {
                const meta = SECTION_META[section.id];
                const Icon = meta.Icon;
                return (
                  <div
                    key={section.id}
                    data-testid={`whats-new-section-${section.id}`}
                    className={`rounded-lg border p-3 ${
                      section.items.length > 0 ? meta.cardClass : 'border-slate-200/70 bg-slate-50/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${meta.badgeClass}`}
                      >
                        <Icon className="w-3 h-3 shrink-0" />
                        <span>{section.title}</span>
                      </span>
                      {section.items.length > 0 && (
                        <span className="text-[10px] font-mono text-slate-500">
                          {section.items.length} {section.items.length === 1 ? 'item' : 'items'}
                        </span>
                      )}
                    </div>

                    {section.items.length > 0 ? (
                      <ul className="space-y-1.5 pl-1">
                        {section.items.map((item, idx) => (
                          <li key={idx} className="flex items-start gap-2 text-[11px] leading-relaxed">
                            <span className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${meta.dotClass}`} />
                            <span className="min-w-0 flex-1">{renderFormattedItem(item)}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[10.5px] text-slate-400 italic pl-1">
                        No changes reported in this release.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
