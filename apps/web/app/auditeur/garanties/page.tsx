import GuaranteeRegister from '../../_shared/GuaranteeRegister';

export default function AuditorGuaranteesPage() {
  return <GuaranteeRegister base="/api/auditeur/garanties" mode="read" home={{ label: 'Audit', href: '/auditeur/tableau-de-bord' }} />;
}
