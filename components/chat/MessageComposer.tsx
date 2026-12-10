'use client';

import { FormEvent, useState } from 'react';

interface MessageComposerProps {
  onSend: (body: string) => Promise<boolean | 'blocked' | 'unavailable'>;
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
    } else if (result === 'blocked') {
      setError('De automatische controle heeft je bericht tegengehouden. Je kunt de tekst aanpassen. Denk je dat dit een vergissing is? Mail team@ribba.nl.');
    } else if (result === 'unavailable') {
      setError('Je bericht is niet verstuurd. Probeer het over een paar minuten opnieuw.');
    } else {
      setError('We konden de verzending niet bevestigen. Controleer het gesprek voordat je het opnieuw probeert.');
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
          readOnly={busy}
          onChange={(e) => {
            setValue(e.target.value);
            setError('');
          }}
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
