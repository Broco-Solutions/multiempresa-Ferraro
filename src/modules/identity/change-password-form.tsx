'use client';

import { useState, type FormEvent } from 'react';
import { CheckCircle2Icon, LoaderCircleIcon } from 'lucide-react';
import { authClient } from '@/infrastructure/auth/client';
import { fieldControl } from '@/components/ui/field';

const labelClass = 'grid gap-2 text-sm font-semibold';

export function ChangePasswordForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const form = event.currentTarget;
    const data = new FormData(form);
    const currentPassword = String(data.get('currentPassword') ?? '');
    const newPassword = String(data.get('newPassword') ?? '');
    const confirmation = String(data.get('confirmation') ?? '');
    setError('');
    setSuccess('');

    if (newPassword !== confirmation) {
      setError('La confirmación no coincide con la nueva contraseña.');
      return;
    }
    if (newPassword.length < 12 || newPassword.length > 128) {
      setError('La nueva contraseña debe tener entre 12 y 128 caracteres.');
      return;
    }
    if (newPassword === currentPassword) {
      setError('Elegí una contraseña diferente de la actual.');
      return;
    }

    setBusy(true);
    try {
      const { error: authError } = await authClient.changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });
      if (authError) {
        setError(authError.status === 429
          ? 'Demasiados intentos. Esperá un minuto antes de volver a probar.'
          : authError.status >= 500
            ? 'El servicio no está disponible en este momento. Intentá nuevamente.'
            : 'No se pudo cambiar la contraseña. Revisá la contraseña actual e intentá de nuevo.');
        return;
      }
      form.reset();
      setSuccess('Contraseña actualizada. Se cerraron las otras sesiones de tu cuenta.');
    } catch {
      setError('No se pudo completar el cambio. Intentá nuevamente.');
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="mt-5 grid gap-5" aria-busy={busy}>
    <label className={labelClass} htmlFor="currentPassword">
      Contraseña actual
      <input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password"
        required minLength={12} maxLength={128} disabled={busy} className={fieldControl}/>
    </label>
    <label className={labelClass} htmlFor="newPassword">
      Nueva contraseña
      <input id="newPassword" name="newPassword" type="password" autoComplete="new-password"
        required minLength={12} maxLength={128} disabled={busy} className={fieldControl}
        aria-describedby="password-requirements"/>
    </label>
    <p id="password-requirements" className="-mt-3 text-xs text-muted-foreground">
      Usá una contraseña distinta de la actual, de 12 a 128 caracteres.
    </p>
    <label className={labelClass} htmlFor="confirmation">
      Confirmar nueva contraseña
      <input id="confirmation" name="confirmation" type="password" autoComplete="new-password"
        required minLength={12} maxLength={128} disabled={busy} className={fieldControl}/>
    </label>
    {error ? <p role="alert" className="rounded-lg border border-danger/30 bg-danger-surface p-3 text-sm text-foreground">{error}</p> : null}
    {success ? <p role="status" className="flex items-center gap-2 rounded-lg border border-success/30 bg-success-surface p-3 text-sm text-foreground">
      <CheckCircle2Icon aria-hidden className="size-4 shrink-0 text-success"/>{success}
    </p> : null}
    <button type="submit" disabled={busy}
      className="inline-flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:brightness-105 disabled:cursor-wait disabled:opacity-60 sm:justify-self-start">
      {busy ? <LoaderCircleIcon aria-hidden className="size-4 animate-spin"/> : null}
      {busy ? 'Actualizando…' : 'Guardar nueva contraseña'}
    </button>
  </form>;
}
