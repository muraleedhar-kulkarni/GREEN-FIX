import { useRef, useState, type ChangeEvent, type CSSProperties, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  CATS,
  FIELD_LIMITS,
  findDuplicateReport,
  generateReportId,
  validateReportInput,
  type GreenFixReport,
} from '../utils/reports';
import { estimateDataUrlBytes } from '../utils/lostFound';
import { compressPhotoUnder200KB } from '../utils/imageCompress';
import { sendReceivedEmail } from '../utils/email';
import {
  createReport,
  describeAuthError,
  getReadableErrorMessage,
} from '../firebase/client';
import { CameraIcon, GalleryIcon } from './Icons';

interface ReportFormProps {
  reports: readonly GreenFixReport[];
  ready: boolean;
  dbError: string | null;
  isRevealed: boolean;
  sectionRef: (el: HTMLElement | null) => void;
  ensureSession: () => Promise<User>;
  onDuplicateFound: (place: string) => void;
}

export function ReportForm({
  reports,
  ready,
  dbError,
  isRevealed,
  sectionRef,
  ensureSession,
  onDuplicateFound,
}: ReportFormProps) {
  const [reporterName, setReporterName] = useState('');
  const [reporterEmail, setReporterEmail] = useState('');
  const [type, setType] = useState<string>(CATS[0].t);
  const [other, setOther] = useState('');
  const [urgency, setUrgency] = useState('1');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState('');
  const [photoStatus, setPhotoStatus] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState('');

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const handlePhotoChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    setPhotoStatus('Compressing photo…');
    try {
      const compressed = await compressPhotoUnder200KB(file);
      const kb = Math.round(estimateDataUrlBytes(compressed) / 1024);
      setPhoto(compressed);
      setPhotoStatus(`Compressed to ${kb} KB.`);
      setMsg('');
    } catch (err) {
      setPhoto('');
      setPhotoStatus(err instanceof Error ? err.message : 'Could not process this photo.');
    } finally {
      if (cameraInputRef.current) cameraInputRef.current.value = '';
      if (galleryInputRef.current) galleryInputRef.current.value = '';
      setCompressing(false);
    }
  };

  const clearPhoto = () => {
    setPhoto('');
    setPhotoStatus('');
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    if (galleryInputRef.current) galleryInputRef.current.value = '';
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (dbError) {
      setMsg('Cannot send right now because the database could not be reached.');
      return;
    }
    if (!ready) {
      setMsg('Still connecting. Try again in a moment.');
      return;
    }
    if (compressing) {
      setMsg('Wait for the photo to finish compressing.');
      return;
    }

    const validation = validateReportInput({
      type,
      custom: other,
      urgency: Number(urgency),
      place,
      note,
      photo,
      reporterName,
      reporterEmail,
    });
    if (!validation.ok) {
      setMsg(validation.error);
      return;
    }

    const duplicate = findDuplicateReport(
      reports,
      validation.data.type,
      validation.data.place,
      validation.data.custom,
    );
    if (duplicate) {
      onDuplicateFound(validation.data.place);
      setMsg('Already reported. Find it under Reports and tap “I see this too”.');
      return;
    }

    setSending(true);
    try {
      try {
        await ensureSession();
      } catch (authErr) {
        setMsg(describeAuthError(authErr));
        return;
      }

      const newReport: GreenFixReport & { photo: string } = {
        id: generateReportId(),
        type: validation.data.type,
        custom: validation.data.custom,
        place: validation.data.place,
        note: validation.data.note,
        photo: validation.data.photo,
        urgency: validation.data.urgency,
        status: 0,
        votes: 0,
        time: Date.now(),
        done: 0,
      };
      const contact = {
        name: validation.data.reporterName,
        email: validation.data.reporterEmail,
      };
      await createReport(newReport, contact);

      setReporterName('');
      setReporterEmail('');
      setType(CATS[0].t);
      setOther('');
      setUrgency('1');
      setPlace('');
      setNote('');
      clearPhoto();

      const emailResult = await sendReceivedEmail(newReport, contact);
      if (emailResult.ok) {
        setMsg('Report sent. Confirmation email sent to your inbox.');
      } else {
        setMsg('Report saved, but the confirmation email wasn’t sent.');
      }
    } catch (error) {
      setMsg(
        getReadableErrorMessage(
          error,
          'Could not send. Please check your connection and try again.',
        ),
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <section className={`rep${isRevealed ? ' in' : ''}`} id="report" ref={sectionRef}>
      <div className="rv">
        <h2>Report a problem</h2>
        <p className="lead">
          Tell us what you saw, add a photo, and share your contact details so campus admins can
          update you when it is resolved.
        </p>
        <ul className="tips">
          <li>
            <b>Your details stay private.</b> Only campus admins see your name and email. They
            are never shown publicly or included in downloads.
          </li>
          <li>
            <b>Attach one clear photo.</b> Use your camera or gallery. Photos are compressed
            under 200 KB automatically.
          </li>
          <li>
            <b>Already reported?</b> Tap “I see this too” on the existing report instead of
            sending a copy.
          </li>
        </ul>
      </div>
      <div className="panel rv" style={{ '--d': '.1s' } as CSSProperties}>
        <form id="form" onSubmit={handleSubmit}>
          <div className="two">
            <label className="fld" htmlFor="reporter-name">
              Your name
              <input
                id="reporter-name"
                required
                autoComplete="name"
                maxLength={FIELD_LIMITS.nameMaxLength}
                placeholder="Asha Kulkarni"
                value={reporterName}
                onChange={(e) => setReporterName(e.target.value)}
              />
            </label>
            <label className="fld" htmlFor="reporter-email">
              Your email
              <input
                id="reporter-email"
                type="email"
                required
                autoComplete="email"
                maxLength={FIELD_LIMITS.emailMaxLength}
                placeholder="name@mitaoe.ac.in"
                value={reporterEmail}
                onChange={(e) => setReporterEmail(e.target.value)}
              />
            </label>
          </div>
          <label className="fld" htmlFor="type">
            Problem
            <select id="type" value={type} onChange={(e) => setType(e.target.value)}>
              {CATS.map((c) => (
                <option key={c.t} value={c.t}>
                  {c.t}
                </option>
              ))}
            </select>
          </label>
          <label className="fld" id="otherBox" htmlFor="other" hidden={type !== 'Other'}>
            Describe the problem
            <input
              id="other"
              value={other}
              maxLength={FIELD_LIMITS.customMaxLength}
              placeholder="Stray dogs near the canteen"
              onChange={(e) => setOther(e.target.value)}
            />
          </label>
          <div className="two">
            <label className="fld" htmlFor="urgency">
              Urgency
              <select
                id="urgency"
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
              >
                <option value="1">Normal</option>
                <option value="2">High</option>
                <option value="3">Dangerous</option>
              </select>
            </label>
            <label className="fld" htmlFor="place">
              Location
              <input
                id="place"
                required
                value={place}
                maxLength={FIELD_LIMITS.placeMaxLength}
                placeholder="Block B, second floor"
                onChange={(e) => setPlace(e.target.value)}
              />
            </label>
          </div>
          <div className="fld">
            <span>Photo (required)</span>
            <div className="photo-actions">
              <input
                ref={cameraInputRef}
                id="report-camera"
                type="file"
                accept="image/*"
                capture="environment"
                className="sr"
                tabIndex={-1}
                onChange={handlePhotoChange}
              />
              <input
                ref={galleryInputRef}
                id="report-gallery"
                type="file"
                accept="image/*"
                className="sr"
                tabIndex={-1}
                onChange={handlePhotoChange}
              />
              <button
                type="button"
                className="sbtn photo-btn"
                onClick={() => cameraInputRef.current?.click()}
                disabled={compressing || sending}
              >
                <CameraIcon />
                Take photo
              </button>
              <button
                type="button"
                className="sbtn photo-btn"
                onClick={() => galleryInputRef.current?.click()}
                disabled={compressing || sending}
              >
                <GalleryIcon />
                Choose from gallery
              </button>
            </div>
            <span className="fld-hint">
              {photoStatus || 'Compressed under 200 KB before saving.'}
            </span>
            {photo ? (
              <div className="lf-preview">
                <img src={photo} alt="Preview of reported problem" />
                <button type="button" className="inline-link" onClick={clearPhoto}>
                  Remove photo
                </button>
              </div>
            ) : null}
          </div>
          <label className="fld" htmlFor="note">
            Details
            <textarea
              id="note"
              rows={3}
              value={note}
              maxLength={FIELD_LIMITS.noteMaxLength}
              placeholder="What did you see?"
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <button className="btn" id="send" type="submit" disabled={sending || compressing}>
            {sending ? 'Sending…' : 'Send report'}
          </button>
          <p id="msg" role="status">
            {msg}
          </p>
        </form>
      </div>
    </section>
  );
}
