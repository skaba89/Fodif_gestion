import AppShell from '../_shared/AppShell';
import { AccountMenu } from '../_shared/AccountMenu';

const navItems = [
  { label: 'Cockpit national', href: '/direction/tableau-de-bord' },
  { label: 'Indicateurs', href: '/direction/indicateurs' },
  { label: 'Scoring', href: '/direction/scoring' },
  { label: 'Programmes', href: '/direction/programmes' },
  { label: 'Financements', href: '/direction/financements' },
  { label: 'Visites', href: '/direction/visites' },
  { label: 'Garanties', href: '/direction/garanties' },
  { label: 'Risques', href: '/direction/risques' },
  { label: 'Rapprochement', href: '/direction/rapprochements' },
  { label: 'Accompagnement', href: '/direction/accompagnement' },
  { label: 'Annuaire', href: '/direction/annuaire' },
  { label: 'Notifications', href: '/notifications' },
  { label: 'Mes données', href: '/mes-donnees' },
];

export default function DirectionLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell
      portalLabel="Direction générale"
      homeHref="/direction/tableau-de-bord"
      navItems={navItems}
      accountMenu={<AccountMenu loginHref="/connexion" loginLabel="Connexion" />}
      footer="FODIP Digital 2030 · Pilotage national du portefeuille et de l’impact"
    >
      {children}
    </AppShell>
  );
}
