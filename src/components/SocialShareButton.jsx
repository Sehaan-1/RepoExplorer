import { useId, useState } from 'react';
import { FiCheck, FiShare2 } from 'react-icons/fi';
import { C } from './UI';

const REPO_URL = 'https://github.com/Sehaan-1/RepoExplorer';

const SocialShareButton = ({
  url = '',
  title = '',
  description = '',
  buttonText = 'Share',
  customClass = '',
  onShare = null,
  privacyWarning = '',
}) => {
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const warningTitleId = useId();

  const handleShare = async () => {
    const shareUrl =
      url || (typeof window !== 'undefined' && window.location?.href) || REPO_URL;
    const shareTitle =
      title || (typeof document !== 'undefined' ? document.title : 'RepoExplorer');

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: shareTitle,
          text: description,
          url: shareUrl,
        });
        if (typeof onShare === 'function') onShare('native');
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
        if (typeof onShare === 'function') onShare('clipboard');
      } catch {
        // Clipboard access may be blocked in restricted contexts.
      }
    }
  };

  const requestShare = () => {
    if (privacyWarning) {
      setConfirming(true);
      return;
    }
    handleShare();
  };

  const confirmShare = () => {
    setConfirming(false);
    handleShare();
  };

  return (
    <div style={{ position: 'relative' }}>
      <button
        type="button"
        onClick={requestShare}
        className={customClass || undefined}
        style={{
          ...C.btn('ghost'),
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          fontSize: 12,
        }}
        aria-label={copied ? 'Link copied' : buttonText}
        aria-haspopup={privacyWarning ? 'dialog' : undefined}
        aria-expanded={privacyWarning ? confirming : undefined}
      >
        {copied ? <FiCheck size={13} /> : <FiShare2 size={13} />}
        {copied ? 'Copied!' : buttonText}
      </button>

      {confirming && (
        <div
          role="dialog"
          aria-labelledby={warningTitleId}
          style={{
            ...C.card,
            position: 'absolute',
            zIndex: 20,
            top: 'calc(100% + 8px)',
            right: 0,
            width: 320,
            boxShadow: '0 12px 32px rgba(0,0,0,.28)',
          }}
        >
          <div id={warningTitleId} style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>
            Share this analysis?
          </div>
          <p style={{ color: 'var(--text2)', fontSize: 12, lineHeight: 1.6, marginBottom: 14 }}>
            {privacyWarning}
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              style={{ ...C.btn('ghost'), fontSize: 12 }}
              autoFocus
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmShare}
              style={{ ...C.btn('primary'), fontSize: 12 }}
            >
              Continue sharing
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default SocialShareButton;
