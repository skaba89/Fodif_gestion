import GuaranteeRegister from '../../_shared/GuaranteeRegister';

export default function DirectionGuaranteesPage() {
  return <GuaranteeRegister base="/api/direction/garanties" mode="direction" home={{ label: 'Direction', href: '/direction/tableau-de-bord' }} />;
}
