'use client';

import { FormEvent, useState } from 'react';

interface MessageComposerProps {
  onSend: (body: string) => Promise<boolean | 'blocked'>;
}

export default function MessageComposer({ onSend }: MessageComposerProps) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const body = value.trim();
    if (!body || busy) return;
    setBusy(true);
    setError('');
    const result = await onSend(body).catch(() => false);
    setBusy(false);
    if (result === true) {
      setValue('');
    } else {
      // Bericht blijft in het veld staan — geen verlies van getypte tekst.
      setError(result === 'blocked'
        ? 'Je bericht is niet verstuurd. Pas de tekst aan.'
        : 'Je bericht is nog niet verstuurd. Probeer het zo opnieuw.');
    }
  }

  return (
    <form className="chat-composer" onSubmit={handleSubmit}>
      {error && (
        <div className="alert-error" role="alert">{error}</div>
      )}
      <div className="chat-composer-row">
        <textarea
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Typ een bericht…"
          rows={1}
          maxLength={4000}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSubmit(e);
            }
          }}
        />
        <button type="submit" className="btn-primary chat-send-button" disabled={busy || !value.trim()}>
          {busy ? '…' : 'Verstuur'}
        </button>
      </div>
    </form>
  );
}
