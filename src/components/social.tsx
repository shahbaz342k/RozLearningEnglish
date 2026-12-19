import { useState } from 'react';
import { AlertTriangle, Check, Copy, Hash, MessageSquareText, Sparkles } from 'lucide-react';
import type { Lesson } from '@/lib/studio';
import {
  checkCompliance,
  generateAutoDm,
  generateCaption,
  generatePinComments,
  generateSeoKeywords,
  type SocialPlatform,
} from '@/lib/social';
import { Field, Modal, type Notify } from './ui';

export function SocialModal({ lesson, title, close, notify }: {
  lesson: Lesson;
  title: string;
  close: () => void;
  notify: Notify;
}) {
  const [platform, setPlatform] = useState<SocialPlatform>('instagram');
  const [caption, setCaption] = useState(() => generateCaption(lesson, title, 'instagram'));
  const keyword = lesson.ctaKeyword || 'PDF';
  const pinComments = generatePinComments(keyword);
  const autoDm = generateAutoDm(keyword, title);
  const seoKeywords = generateSeoKeywords(lesson.text, title);
  const compliance = checkCompliance(caption, platform);

  function switchPlatform(next: SocialPlatform) {
    setPlatform(next);
    setCaption(generateCaption(lesson, title, next));
  }

  async function copyText(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      notify(`${label} copied`);
    } catch {
      notify('Copy failed. Please select and copy manually.', true);
    }
  }

  return (
    <Modal title="Caption, Hashtags & DM Kit" icon={<Hash />} close={close} className="library-modal">
      <div className="option-row" style={{ marginTop: 14, marginBottom: 16 }}>
        <button type="button" aria-pressed={platform === 'instagram'} onClick={() => switchPlatform('instagram')}>
          Instagram (max 5 hashtags)
        </button>
        <button type="button" aria-pressed={platform === 'facebook'} onClick={() => switchPlatform('facebook')}>
          Facebook (max 3 hashtags)
        </button>
      </div>

      <Field label="Hinglish Caption">
        <textarea
          className="text-input"
          rows={6}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
        />
      </Field>

      <div className="social-actions">
        <button type="button" className="btn secondary compact" onClick={() => setCaption(generateCaption(lesson, title, platform))}>
          <Sparkles size={15} /> Regenerate
        </button>
        <button type="button" className="btn primary compact" onClick={() => void copyText(caption, 'Caption')}>
          <Copy size={15} /> Copy caption
        </button>
      </div>

      <div className="compliance-list">
        {compliance.map((item, i) => (
          <div key={i} className={`compliance-item ${item.level}`}>
            {item.level === 'warning' ? <AlertTriangle size={15} /> : <Check size={15} />}
            <span>{item.message}</span>
          </div>
        ))}
      </div>

      <div className="social-section">
        <h3><MessageSquareText size={16} /> Pin Comment Variants (5)</h3>
        <div className="variant-list">
          {pinComments.map((comment, idx) => (
            <div key={idx} className="variant-row">
              <span>{comment}</span>
              <button type="button" className="btn secondary compact" onClick={() => void copyText(comment, 'Pin comment')}>
                <Copy size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="social-section">
        <h3>Auto-DM Message (Keyword: {keyword})</h3>
        <div className="variant-row">
          <span style={{ whiteSpace: 'pre-wrap' }}>{autoDm}</span>
          <button type="button" className="btn secondary compact" onClick={() => void copyText(autoDm, 'Auto-DM')}>
            <Copy size={14} /> Copy
          </button>
        </div>
      </div>

      <div className="social-section">
        <h3>SEO Search Keywords</h3>
        <div className="suggestions" style={{ margin: '6px 0 0' }}>
          {seoKeywords.map((kw) => (
            <button type="button" key={kw} onClick={() => void copyText(kw, 'Keyword')}>
              {kw}
            </button>
          ))}
        </div>
      </div>

      <div className="modal-actions">
        <button type="button" className="btn primary" onClick={close}>Done</button>
      </div>
    </Modal>
  );
}
