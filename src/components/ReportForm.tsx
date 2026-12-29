import { useState, type CSSProperties, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  CATS,
  FIELD_LIMITS,
  findDuplicateReport,
  generateReportId,
  validateReportInput,
  type GreenFixReport,
} from '../utils/reports';
import {
  createReport,
  describeAuthError,
  getReadableErrorMessage,
} from '../firebase/client';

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
  const [type, setType] = useState<string>(CATS[0].t);
  const [other, setOther] = useState('');
  const [urgency, setUrgency] = useState('1');
  const [place, setPlace] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState('');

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

    const validation = validateReportInput({
      type,
      custom: other,
      urgency: Number(urgency),
      place,
      note,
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

      const newReport: GreenFixReport = {
        id: generateReportId(),
        type: validation.data.type,
        custom: validation.data.custom,
        place: validation.data.place,
        note: validation.data.note,
        urgency: validation.data.urgency,
        status: 0,
        votes: 0,
        time: Date.now(),
        done: 0,
      };
      await createReport(newReport);

      setType(CATS[0].t);
      setOther('');
      setUrgency('1');
      setPlace('');
      setNote('');
      setMsg('Report sent. Thank you.');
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
          Tell us what you saw and where. Everyone on campus can see it and add their support.
        </p>
        <ul className="tips">
          <li>
            <b>Name the exact place.</b> Block, floor and room help the fix happen faster.
          </li>
          <li>
            <b>Use Dangerous for real hazards</b> such as exposed wiring or flooding.
          </li>
          <li>
            <b>Already reported?</b> Tap “I see this too” on the existing report instead of
            sending a copy.
          </li>
        </ul>
      </div>
      <div className="panel rv" style={{ '--d': '.1s' } as CSSProperties}>
        <form id="form" onSubmit={handleSubmit}>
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
          <button className="btn" id="send" type="submit" disabled={sending}>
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
