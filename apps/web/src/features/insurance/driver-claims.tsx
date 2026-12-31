import Link from 'next/link';
import { Card, CardHeader } from '@/components/ui/card';
import { LocalTime } from '@/components/ui/local-time';
import { Badge } from '@/components/ui/status-badge';
import { Table } from '@/components/ui/table';
import { chargeDecisions, claimKinds, claimLabel, claimStatuses, dollars, type ChargeDecision, type ClaimKind, type ClaimStatus } from './types';

export interface DriverClaim {
  id: string; number: number; kind: ClaimKind; status: ClaimStatus; occurredOn: string | null; truckNumber: string | null;
  chargeDecision: ChargeDecision; chargeAmount: number | null; driverPaid: number;
}
/** Claims linked to a driver, with their charges (section 50 part 4), on the driver's Safety page for the claims roles. */
export function DriverClaimsCard({ claims }: { claims: DriverClaim[] }) {
  return <Card>
    <CardHeader title="Claims" description="Claims linked to this driver, and what they were charged. Only the GM and administrators see this here; the claims manager sees it on each claim." />
    <Table caption="Claims linked to this driver" className="mt-3 border-t border-border" rows={claims} rowKey={claim => claim.id} columns={[
      { key: 'claim', label: 'Claim', primary: true, cell: claim => <Link href={`/insurance/claims/${claim.id}`} data-row-link=""><span data-row-name="">{claimLabel(claim.number)} · {claimKinds[claim.kind]}</span>
        {claim.occurredOn ? <span className="block text-[13px] text-muted-foreground"><LocalTime iso={`${claim.occurredOn}T12:00:00Z`} format="date" />{claim.truckNumber ? ` · Truck ${claim.truckNumber}` : ''}</span> : null}</Link> },
      { key: 'status', label: 'Status', cell: claim => { const [label, tone] = claimStatuses[claim.status]; return <Badge label={label} tone={tone} />; } },
      { key: 'charge', label: 'Driver charge', cell: claim => claim.chargeDecision === 'CHARGE' ? `${dollars(claim.chargeAmount)}${claim.driverPaid ? ` · ${dollars(claim.driverPaid)} paid` : ''}` : chargeDecisions[claim.chargeDecision] },
    ]} />
  </Card>;
}
