import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { TopBar } from '../../components/TopBar';
import { api } from '../../api/client';
import { Icon } from '../../components/Icon';

/* ------------------------------------------------------------------ types */

type DayPhoto = {
  entryDate: string; // ISO datetime from Prisma
  photo: string; // compressed data-URL
  photoCaption: string | null;
  photoEmoji: string | null;
  photoFeeling: string | null;
};

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const pad2 = (n: number) => String(n).padStart(2, '0');
const dayOf = (iso: string) => iso.slice(0, 10); // "2026-12-23T00:00:00.000Z" → "2026-12-23"

/* ================================================================ page */

export function GalleryPage() {
  const now = new Date();
  const [month, setMonth] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [lightbox, setLightbox] = useState<DayPhoto | null>(null);

  const lastDay = new Date(month.y, month.m + 1, 0).getDate();
  const from = `${month.y}-${pad2(month.m + 1)}-01`;
  const to = `${month.y}-${pad2(month.m + 1)}-${pad2(lastDay)}`;

  const { data, isLoading } = useQuery<DayPhoto[]>({
    queryKey: ['daily-photos', from],
    queryFn: () => api.get(`/daily-entries/photos?from=${from}&to=${to}`),
  });
  const photos = data ?? [];

  const step = (delta: number) => {
    const d = new Date(month.y, month.m + delta, 1);
    setMonth({ y: d.getFullYear(), m: d.getMonth() });
  };

  // ← / → month browsing from the keyboard (only when no lightbox is open)
  const onKey = (e: React.KeyboardEvent) => {
    if (lightbox) return;
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  };

  return (
    <>
      <TopBar title="Gallery" />
      <div className="content" onKeyDown={onKey} tabIndex={-1}>
        <div className="page-header">
          <div>
            <div className="page-kicker page-kicker-library"><Icon name="image" size={13} strokeWidth={2.2} /> Library</div>
            <h1 className="page-title">Gallery</h1>
            <p className="page-subtitle">Month by month, the photos of your days — with their captions and feelings.</p>
          </div>
        </div>

        {/* month picker */}
        <div className="gallery-monthbar">
          <button type="button" className="gallery-nav" aria-label="Previous month" onClick={() => step(-1)}>
            ‹
          </button>
          <div className="gallery-month" aria-live="polite">
            <span className="gallery-month-name">{MONTHS[month.m]}</span>
            <span className="gallery-month-year">{month.y}</span>
            <span className="gallery-count">
              {photos.length} {photos.length === 1 ? 'photo' : 'photos'}
            </span>
          </div>
          <button
            type="button"
            className="gallery-nav"
            aria-label="Next month"
            onClick={() => step(1)}
            disabled={month.y > now.getFullYear() || (month.y === now.getFullYear() && month.m >= now.getMonth())}
          >
            ›
          </button>
        </div>

        {isLoading ? (
          <div className="panel">
            <div className="muted">Loading photos…</div>
          </div>
        ) : photos.length === 0 ? (
          <div className="panel">
            <div className="empty-note">
              🖼️ No photos in {MONTHS[month.m]} yet — add one from that day’s page (📸 Photo of the day).
            </div>
          </div>
        ) : (
          <div className="gallery-grid">
            {photos.map((p) => {
              const d = dayOf(p.entryDate);
              const label = new Date(`${d}T00:00:00`).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              });
              return (
                <motion.button
                  type="button"
                  key={d}
                  className="gallery-card"
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  onClick={() => setLightbox(p)}
                >
                  <span className="gallery-thumb">
                    <img src={p.photo} alt={p.photoCaption || `Photo from ${label}`} loading="lazy" />
                    {p.photoEmoji && <span className="gallery-emoji">{p.photoEmoji}</span>}
                  </span>
                  <span className="gallery-meta">
                    <span className="gallery-date">{label}</span>
                    {p.photoCaption && <span className="gallery-caption">{p.photoCaption}</span>}
                  </span>
                </motion.button>
              );
            })}
          </div>
        )}
      </div>

      {/* ---------- lightbox ---------- */}
      <AnimatePresence>
        {lightbox && (
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightbox(null)}
          >
            <motion.div
              className="modal gallery-lightbox"
              initial={{ y: 14, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 10, opacity: 0 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-label="Photo"
            >
              <div className="gallery-lightbox-head">
                <span>
                  {lightbox.photoEmoji ? `${lightbox.photoEmoji} ` : ''}
                  {new Date(`${dayOf(lightbox.entryDate)}T00:00:00`).toLocaleDateString(undefined, {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })}
                </span>
                <button type="button" className="spark-close" aria-label="Close" onClick={() => setLightbox(null)}>
                  ✕
                </button>
              </div>
              <img className="gallery-lightbox-img" src={lightbox.photo} alt={lightbox.photoCaption || 'Photo of the day'} />
              {lightbox.photoCaption && <p className="gallery-lightbox-caption">{lightbox.photoCaption}</p>}
              {lightbox.photoFeeling && (
                <p className="gallery-lightbox-feeling">💭 {lightbox.photoFeeling}</p>
              )}
              <Link className="btn btn-small" to={`/day/${dayOf(lightbox.entryDate)}`} onClick={() => setLightbox(null)}>
                📅 Open that day →
              </Link>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
