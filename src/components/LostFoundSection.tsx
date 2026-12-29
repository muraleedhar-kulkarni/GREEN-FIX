import { useEffect, useMemo, useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { generateReportId } from '../utils/reports';
import {
  estimateDataUrlBytes,
  filterLostFoundItems,
  LF_LIMITS,
  validateLostFoundInput,
  type LostFoundItem,
  type LostFoundKind,
} from '../utils/lostFound';
import { compressPhotoUnder200KB } from '../utils/imageCompress';
import {
  createLostFoundItem,
  deleteLostFoundItem,
  describeAuthError,
  getReadableErrorMessage,
  markLostFoundReturned,
  verifyFoundItemAnswer,
} from '../firebase/client';

interface LostFoundSectionProps {
  items: readonly LostFoundItem[];
  ready: boolean;
  dbError: string | null;
  isAdmin: boolean;
  isRevealed: boolean;
  sectionRef: (el: HTMLElement | null) => void;
  ensureSession: () => Promise<User>;
}

export function LostFoundSection({
  items,
  ready,
  dbError,
  isAdmin,
  isRevealed,
  sectionRef,
  ensureSession,
}: LostFoundSectionProps) {
  // Post form state
  const [kind, setKind] = useState<LostFoundKind>('lost');
  const [itemName, setItemName] = useState('');
  const [place, setPlace] = useState('');
  const [contact, setContact] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [photo, setPhoto] = useState('');
  const [photoStatus, setPhotoStatus] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [posting, setPosting] = useState(false);
  const [formMsg, setFormMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // List filter state
  const [kindFilter, setKindFilter] = useState<'' | LostFoundKind>('');
  const [searchQuery, setSearchQuery] = useState('');

  // Per-card interaction state
  const [openClaimId, setOpenClaimId] = useState<string | null>(null);
  const [claimGuess, setClaimGuess] = useState('');
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [shakeClaimId, setShakeClaimId] = useState<string | null>(null);
  const [unlockedContacts, setUnlockedContacts] = useState<Record<string, string>>({});
  const [openLostIds, setOpenLostIds] = useState<Set<string>>(new Set());
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Card animation state
  const seenRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [revealedCardIds, setRevealedCardIds] = useState<Set<string>>(new Set());

  const shown = useMemo(
    () => filterLostFoundItems(items, kindFilter, searchQuery),
    [items, kindFilter, searchQuery],
  );

  useEffect(() => {
    if (!ready) return;
    const newlyAdded: string[] = [];
    for (const item of items) {
      if (!seenRef.current.has(item.id)) {
        seenRef.current.add(item.id);
        if (initializedRef.current) {
          newlyAdded.push(item.id);
        }
      }
    }
    if (!initializedRef.current) {
      initializedRef.current = true;
    }
    if (newlyAdded.length > 0) {
      setNewIds((prev) => {
        const next = new Set(prev);
        for (const id of newlyAdded) next.add(id);
        return next;
      });
      setRevealedCardIds((prev) => {
        const next = new Set(prev);
        for (const id of newlyAdded) next.add(id);
        return next;
      });
    }
  }, [ready, items]);

  useEffect(() => {
    if (shown.length === 0) return;

    const markAllVisible = () => {
      setRevealedCardIds((prev) => {
        let changed = false;
        const next = new Set(prev);
        for (const item of shown) {
          if (!next.has(item.id)) {
            next.add(item.id);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    };

    if (typeof IntersectionObserver === 'undefined') {
      markAllVisible();
      return;
    }

    const revealInView = () => {
      const vh = window.innerHeight || document.documentElement.clientHeight;
      const hit: string[] = [];
      for (const item of shown) {
        const el = cardRefs.current.get(item.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top < vh * 1.05 && rect.bottom > 0) {
          hit.push(item.id);
        }
      }
      if (hit.length > 0) {
        setRevealedCardIds((prev) => {
          let changed = false;
          const next = new Set(prev);
          for (const id of hit) {
            if (!next.has(id)) {
              next.add(id);
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        const hit: string[] = [];
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const id = entry.target.getAttribute('data-card-id');
            if (id) hit.push(id);
            io.unobserve(entry.target);
          }
        }
        if (hit.length > 0) {
          setRevealedCardIds((prev) => {
            let changed = false;
            const next = new Set(prev);
            for (const id of hit) {
              if (!next.has(id)) {
                next.add(id);
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        }
      },
      { rootMargin: '0px 0px -4% 0px' },
    );

    for (const item of shown) {
      const el = cardRefs.current.get(item.id);
      if (el && !revealedCardIds.has(item.id)) {
        io.observe(el);
      }
    }

    revealInView();
    const timer = window.setTimeout(markAllVisible, 1600);
    return () => {
      io.disconnect();
      window.clearTimeout(timer);
    };
  }, [shown, revealedCardIds]);

  const triggerClaimShake = (id: string) => {
    setShakeClaimId(null);
    window.requestAnimationFrame(() => setShakeClaimId(id));
  };

  const setCardError = (id: string, message: string | null) => {
    setCardErrors((prev) => {
      const next = { ...prev };
      if (message) next[id] = message;
      else delete next[id];
      return next;
    });
  };

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      setPhoto('');
      setPhotoStatus('');
      return;
    }
    setCompressing(true);
    setPhotoStatus('Compressing photo…');
    try {
      const compressed = await compressPhotoUnder200KB(file);
      const kb = Math.round(estimateDataUrlBytes(compressed) / 1024);
      setPhoto(compressed);
      setPhotoStatus(`Compressed to ${kb} KB.`);
    } catch (err) {
      setPhoto('');
      setPhotoStatus(err instanceof Error ? err.message : 'Could not process this photo.');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } finally {
      setCompressing(false);
    }
  };

  const clearPhoto = () => {
    setPhoto('');
    setPhotoStatus('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (dbError) {
      setFormMsg('Cannot post right now because the database could not be reached.');
      return;
    }
    if (!ready) {
      setFormMsg('Still connecting. Try again in a moment.');
      return;
    }
    if (compressing) {
      setFormMsg('Wait for the photo to finish compressing.');
      return;
    }

    const validation = validateLostFoundInput({
      kind,
      itemName,
      place,
      photo,
      contact,
      question,
      answer,
    });
    if (!validation.ok) {
      setFormMsg(validation.error);
      return;
    }

    setPosting(true);
    try {
      try {
        await ensureSession();
      } catch (authErr) {
        setFormMsg(describeAuthError(authErr));
        return;
      }

      const newItem: LostFoundItem = {
        id: generateReportId(),
        kind: validation.data.kind,
        itemName: validation.data.itemName,
        place: validation.data.place,
        photo: validation.data.photo,
        question: validation.data.question,
        contact: validation.data.kind === 'lost' ? validation.data.contact : '',
        status: 0,
        time: Date.now(),
        done: 0,
      };
      await createLostFoundItem(
        newItem,
        validation.data.contact,
        validation.data.normalizedAnswer,
      );

      setItemName('');
      setPlace('');
      setContact('');
      setQuestion('');
      setAnswer('');
      clearPhoto();
      setFormMsg(
        validation.data.kind === 'found'
          ? 'Found item posted. Collection details stay hidden until the owner answers correctly.'
          : 'Lost item posted.',
      );
    } catch (error) {
      setFormMsg(
        getReadableErrorMessage(
          error,
          'Could not post item. Please check your connection and try again.',
        ),
      );
    } finally {
      setPosting(false);
    }
  };

  const handleVerifyClaim = async (item: LostFoundItem, e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!claimGuess.trim()) {
      setCardError(item.id, 'Enter your answer first.');
      triggerClaimShake(item.id);
      return;
    }
    setVerifyingId(item.id);
    setCardError(item.id, null);
    try {
      const secretContact = await verifyFoundItemAnswer(item.id, claimGuess);
      if (secretContact === null) {
        setCardError(item.id, 'That answer does not match. Try again.');
        triggerClaimShake(item.id);
        return;
      }
      setUnlockedContacts((prev) => ({ ...prev, [item.id]: secretContact }));
      setOpenClaimId(null);
      setClaimGuess('');
    } catch (error) {
      setCardError(
        item.id,
        getReadableErrorMessage(error, 'Could not check the answer right now.'),
      );
    } finally {
      setVerifyingId(null);
    }
  };

  const handleToggleLostContact = (id: string) => {
    setOpenLostIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleMarkReturned = async (item: LostFoundItem) => {
    if (!isAdmin || busyId) return;
    setBusyId(item.id);
    setCardError(item.id, null);
    try {
      await markLostFoundReturned(item.id);
    } catch (error) {
      setCardError(
        item.id,
        getReadableErrorMessage(error, 'No access to update this item.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteItem = async (item: LostFoundItem) => {
    if (!isAdmin || busyId) return;
    setBusyId(item.id);
    setCardError(item.id, null);
    try {
      await deleteLostFoundItem(item);
      setConfirmDeleteId(null);
    } catch (error) {
      setCardError(
        item.id,
        getReadableErrorMessage(error, 'No access to delete this item.'),
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      className={`reps${isRevealed ? ' in' : ''}`}
      id="lost-found"
      ref={sectionRef}
    >
      <div className="lf-grid rv">
        <div>
          <h2>Lost and found</h2>
          <p className="lead">
            Post something you misplaced or found on campus. No name or account needed.
          </p>
          <ul className="tips">
            <li>
              <b>Hide identifying details in photos</b> such as stickers, engravings or contents
              so only the owner can claim a found item.
            </li>
            <li>
              <b>Found items stay protected.</b> Collection details are revealed only after the
              secret question is answered correctly.
            </li>
            <li>
              <b>Lost something?</b> Anyone who finds it can tap “I found it” to see how to
              return it.
            </li>
          </ul>
        </div>
        <div className="panel rv" style={{ '--d': '.1s' } as CSSProperties}>
          <form id="lf-form" onSubmit={handleSubmit}>
            <div className="two">
              <label className="fld" htmlFor="lf-kind">
                Type
                <select
                  id="lf-kind"
                  value={kind}
                  onChange={(e) => {
                    const next = e.target.value === 'found' ? 'found' : 'lost';
                    setKind(next);
                    setFormMsg('');
                  }}
                >
                  <option value="lost">Lost</option>
                  <option value="found">Found</option>
                </select>
              </label>
              <label className="fld" htmlFor="lf-name">
                Item name
                <input
                  id="lf-name"
                  required
                  maxLength={LF_LIMITS.itemNameMaxLength}
                  placeholder="Blue water bottle"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                />
              </label>
            </div>
            <label className="fld" htmlFor="lf-place">
              Place
              <input
                id="lf-place"
                required
                maxLength={LF_LIMITS.placeMaxLength}
                placeholder="Reading room, Block A"
                value={place}
                onChange={(e) => setPlace(e.target.value)}
              />
            </label>
            <div className="fld">
              <label htmlFor="lf-photo">Photo (optional)</label>
              <input
                ref={fileInputRef}
                id="lf-photo"
                type="file"
                accept="image/*"
                className="file-input"
                onChange={handlePhotoChange}
              />
              <span className="fld-hint">
                Hide the identifying detail in the photo. Photos are compressed under 200 KB.
              </span>
              {photoStatus ? <span className="fld-hint">{photoStatus}</span> : null}
              {photo ? (
                <div className="lf-preview">
                  <img src={photo} alt="Preview of item" />
                  <button type="button" className="inline-link" onClick={clearPhoto}>
                    Remove photo
                  </button>
                </div>
              ) : null}
            </div>
            <label className="fld" htmlFor="lf-contact">
              {kind === 'found' ? 'Collection or contact info' : 'How to return it'}
              <input
                id="lf-contact"
                required
                maxLength={LF_LIMITS.contactMaxLength}
                placeholder={
                  kind === 'found'
                    ? 'Security desk near main gate'
                    : 'Drop at D-Wing reception or call 98XXXXXXXX'
                }
                value={contact}
                onChange={(e) => setContact(e.target.value)}
              />
              {kind === 'found' ? (
                <span className="fld-hint">
                  Kept private until someone answers the secret question correctly.
                </span>
              ) : null}
            </label>
            {kind === 'found' ? (
              <div className="two">
                <label className="fld" htmlFor="lf-question">
                  Secret question
                  <input
                    id="lf-question"
                    required
                    maxLength={LF_LIMITS.questionMaxLength}
                    placeholder="What sticker is on the back?"
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                  />
                </label>
                <label className="fld" htmlFor="lf-answer">
                  Secret answer
                  <input
                    id="lf-answer"
                    required
                    maxLength={LF_LIMITS.answerMaxLength}
                    placeholder="Green mountain"
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                  />
                </label>
              </div>
            ) : null}
            <button className="btn" id="lf-send" type="submit" disabled={posting || compressing}>
              {posting ? 'Posting…' : 'Post item'}
            </button>
            <p className="lf-msg" role="status">
              {formMsg}
            </p>
          </form>
        </div>
      </div>

      <div className="tools lf-tools rv" style={{ '--d': '.08s' } as CSSProperties}>
        <input
          id="lf-search"
          type="search"
          placeholder="Search item or place"
          aria-label="Search lost and found items"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <select
          id="lf-filter"
          aria-label="Filter lost and found items"
          value={kindFilter}
          onChange={(e) => {
            const v = e.target.value;
            setKindFilter(v === 'lost' || v === 'found' ? v : '');
          }}
        >
          <option value="">Lost and found</option>
          <option value="lost">Lost only</option>
          <option value="found">Found only</option>
        </select>
      </div>
      <p id="lf-mode" className={dbError ? 'err' : undefined} role="status">
        {dbError ? dbError : ready ? 'Shared live with everyone on campus.' : 'Connecting…'}
      </p>

      <div id="lf-list">
        {dbError ? (
          <p className="none err" role="alert">
            {dbError}
          </p>
        ) : !shown.length ? (
          <p className="none">
            {!ready
              ? 'Loading…'
              : !items.length
                ? 'No lost or found items yet.'
                : 'No matching items.'}
          </p>
        ) : (
          shown.map((item) => {
            const isReturned = item.status === 1;
            const chipLabel = isReturned
              ? 'Returned'
              : item.kind === 'found'
                ? 'Found'
                : 'Lost';
            const chipClass = isReturned ? 'chip c2' : item.kind === 'found' ? 'chip c1' : 'chip';
            const stripeClass = isReturned ? 's2' : item.kind === 'found' ? 's1' : 's0';
            const unlocked = unlockedContacts[item.id];
            const isClaimOpen = openClaimId === item.id;
            const isLostShown = openLostIds.has(item.id);
            const isBusy = busyId === item.id;
            const isConfirmingDelete = confirmDeleteId === item.id;

            const isNew = newIds.has(item.id);
            const isCardIn = revealedCardIds.has(item.id);
            const cardClass = `item lf-card ${stripeClass}${
              isNew ? ' is-new' : ` card-rv${isCardIn ? ' card-in' : ''}`
            }`;

            return (
              <article
                key={item.id}
                data-card-id={item.id}
                ref={(el) => {
                  if (el) cardRefs.current.set(item.id, el);
                  else cardRefs.current.delete(item.id);
                }}
                className={cardClass}
                onAnimationEnd={(e) => {
                  if (e.animationName === 'slideInNew' && isNew) {
                    setNewIds((prev) => {
                      const next = new Set(prev);
                      next.delete(item.id);
                      return next;
                    });
                  }
                }}
              >
                {item.photo ? (
                  <div className="lf-thumb">
                    <img src={item.photo} alt={`${chipLabel}: ${item.itemName}`} />
                  </div>
                ) : null}
                <div className="lf-body">
                  <div className="row">
                    <strong>{item.itemName}</strong>
                    <span className={chipClass}>{chipLabel}</span>
                  </div>
                  <p className="meta">
                    {`${item.kind === 'found' ? 'Found at ' : 'Lost at '}${item.place} · ${new Date(
                      item.time,
                    ).toLocaleString()}`}
                  </p>
                  {unlocked ? (
                    <p className="lf-reveal" role="status">
                      <b>Collection info:</b> {unlocked}
                    </p>
                  ) : null}
                  {item.kind === 'lost' && isLostShown ? (
                    <p className="lf-reveal" role="status">
                      <b>How to return it:</b> {item.contact}
                    </p>
                  ) : null}
                  {!isReturned && item.kind === 'found' && !unlocked ? (
                    <div
                      className={`lf-claim-wrap${isClaimOpen ? ' open' : ''}`}
                      aria-hidden={!isClaimOpen}
                    >
                      <div className="lf-claim-inner">
                        <form
                          className={`lf-claim${shakeClaimId === item.id ? ' shake' : ''}`}
                          onSubmit={(e) => handleVerifyClaim(item, e)}
                          onAnimationEnd={() => {
                            if (shakeClaimId === item.id) setShakeClaimId(null);
                          }}
                        >
                          <label className="fld" htmlFor={`claim-${item.id}`}>
                            {item.question}
                            <input
                              id={`claim-${item.id}`}
                              required
                              maxLength={LF_LIMITS.answerMaxLength}
                              placeholder="Your answer"
                              value={isClaimOpen ? claimGuess : ''}
                              onChange={(e) => setClaimGuess(e.target.value)}
                            />
                          </label>
                          <div className="btns">
                            <button
                              type="submit"
                              className="sbtn pri"
                              disabled={verifyingId === item.id}
                            >
                              {verifyingId === item.id ? 'Checking…' : 'Check answer'}
                            </button>
                            <button
                              type="button"
                              className="sbtn"
                              onClick={() => {
                                setOpenClaimId(null);
                                setClaimGuess('');
                                setCardError(item.id, null);
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      </div>
                    </div>
                  ) : null}
                  <div className="btns">
                    {!isReturned && item.kind === 'found' && !unlocked && !isClaimOpen ? (
                      <button
                        type="button"
                        className="sbtn"
                        onClick={() => {
                          setOpenClaimId(item.id);
                          setClaimGuess('');
                          setCardError(item.id, null);
                          window.setTimeout(() => {
                            document.getElementById(`claim-${item.id}`)?.focus();
                          }, 80);
                        }}
                      >
                        This is mine
                      </button>
                    ) : null}
                    {!isReturned && item.kind === 'lost' ? (
                      <button
                        type="button"
                        className="sbtn"
                        onClick={() => handleToggleLostContact(item.id)}
                      >
                        {isLostShown ? 'Hide contact info' : 'I found it'}
                      </button>
                    ) : null}
                    {isAdmin && !isReturned ? (
                      <button
                        type="button"
                        className="sbtn pri"
                        disabled={isBusy}
                        onClick={() => handleMarkReturned(item)}
                      >
                        {isBusy ? 'Updating…' : 'Returned'}
                      </button>
                    ) : null}
                    {isAdmin && !isConfirmingDelete ? (
                      <button
                        type="button"
                        className="sbtn dng-btn"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(item.id)}
                      >
                        Delete
                      </button>
                    ) : null}
                    {isAdmin && isConfirmingDelete ? (
                      <>
                        <button
                          type="button"
                          className="sbtn dng-solid"
                          disabled={isBusy}
                          onClick={() => handleDeleteItem(item)}
                        >
                          {isBusy ? 'Deleting…' : 'Confirm delete'}
                        </button>
                        <button
                          type="button"
                          className="sbtn"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Cancel
                        </button>
                      </>
                    ) : null}
                  </div>
                  {cardErrors[item.id] ? (
                    <p className="card-err" role="alert">
                      {cardErrors[item.id]}
                    </p>
                  ) : null}
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
}
