import GuaranteeRegister from '../../_shared/GuaranteeRegister';

export default function CommitteeGuaranteesPage() {
  return <GuaranteeRegister base="/api/comite/garanties" mode="read" home={{ label: 'Comité', href: '/comite/tableau-de-bord' }} />;
}
