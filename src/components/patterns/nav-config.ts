import { ArrowLeftRightIcon, Building2Icon, LayoutDashboardIcon, TrendingDownIcon, TrendingUpIcon, UserRoundIcon } from 'lucide-react';

export const navLinks = [
  { href: '/', label: 'Inicio', hint: 'Resumen ejecutivo', Icon: LayoutDashboardIcon },
  { href: '/ingresos', label: 'Ingresos', hint: 'Cobros por empresa', Icon: TrendingUpIcon },
  { href: '/gastos', label: 'Gastos', hint: 'Compras, sueldos y egresos', Icon: TrendingDownIcon },
  { href: '/movimientos', label: 'Movimientos', hint: 'Entradas y salidas individuales', Icon: ArrowLeftRightIcon },
  { href: '/empresas', label: 'Empresas', hint: 'Estado de las fuentes', Icon: Building2Icon },
  { href: '/mi-cuenta', label: 'Mi cuenta', hint: 'Cambiar contraseña', Icon: UserRoundIcon },
] as const;

export function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(href + '/');
}
