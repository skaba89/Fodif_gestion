import GuaranteeRegister from '../../_shared/GuaranteeRegister';

export default function PartnerGuaranteesPage() {
  return <GuaranteeRegister base="/api/partenaire/garanties" mode="bank" home={{ label: 'Banque partenaire', href: '/partenaire/tableau-de-bord' }} />;
}
