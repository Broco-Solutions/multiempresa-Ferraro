import type { Metadata } from 'next';
import { KeyRoundIcon, ShieldCheckIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { ChangePasswordForm } from '@/modules/identity/change-password-form';
import { requireOwner } from '@/modules/identity/session';

export const metadata: Metadata = { title: 'Mi cuenta' };

export default async function MyAccount() {
  const { user } = await requireOwner();
  return <div className="mx-auto grid w-full max-w-2xl min-w-0 gap-7">
    <header>
      <p className="text-[10px] font-bold tracking-[0.22em] text-highlight uppercase">Acceso privado</p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Mi cuenta</h1>
      <p className="mt-2 text-sm text-muted-foreground">Administrá la contraseña de tu acceso a Multi-Empresa.</p>
    </header>
    <Card as="section" className="p-5 sm:p-7" aria-labelledby="change-password-title">
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-highlight"><KeyRoundIcon aria-hidden className="size-5"/></span>
        <div className="min-w-0">
          <h2 id="change-password-title" className="text-lg font-semibold">Cambiar contraseña</h2>
          <p className="break-all text-xs text-muted-foreground">{user.email}</p>
        </div>
      </div>
      <ChangePasswordForm/>
    </Card>
    <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
      <ShieldCheckIcon aria-hidden className="mt-0.5 size-4 shrink-0"/>
      El cambio afecta solo a tu cuenta. Para realizarlo necesitás tu contraseña actual.
    </p>
  </div>;
}
