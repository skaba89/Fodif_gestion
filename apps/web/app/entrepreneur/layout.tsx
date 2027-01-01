import AppShell from '../_shared/AppShell';
import { AccountMenu } from '../_shared/AccountMenu';

const navItems = [
  { label: 'Accueil', href: '/entrepreneur' },
  { label: 'Programmes', href: '/entrepreneur/programmes' },
  { label: 'Mon entreprise', href: '/entrepreneur/entreprise' },
  { label: 'Trésorerie', href: '/entrepreneur/tresorerie' },
  { label: 'Accompagnement', href: '/entrepreneur/accompagnement' },
  { label: 'Annuaire', href: '/entrepreneur/annuaire' },
  { label: 'Nouvelle demande', href: '/entrepreneur/demande' },
  { label: 'Mes dossiers', href: '/entrepreneur/suivi' },
  { label: 'Notifications', href: '/notifications' },
  { label: 'Mes données', href: '/mes-donnees' },
];

export default function EntrepreneurLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      portalLabel="Espace PME"
      homeHref="/entrepreneur"
      navItems={navItems}
      accountMenu={<AccountMenu loginHref="/connexion" />}
      footer="FODIP Digital 2030 · Portail PME sécurisé"
    >
      {children}
    </AppShell>
  );
}
