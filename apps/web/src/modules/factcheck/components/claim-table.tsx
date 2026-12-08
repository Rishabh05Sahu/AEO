import type { getFactCheck } from "@acknowleg/domain/factcheck";
import { deleteClaimAction, setClaimActiveAction } from "@/modules/factcheck/actions";
import { ActionButton } from "@/shared/components/action-button";
import { ConfirmActionButton } from "@/shared/components/confirm-action-button";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";

type Claim = Awaited<ReturnType<typeof getFactCheck>>["claims"][number];

interface ClaimTableProps {
  orgSlug: string;
  brandId: string;
  claims: Claim[];
  canWrite: boolean;
}

/** The claim registry with how often checked answers agreed or disagreed. */
export function ClaimTable({ orgSlug, brandId, claims, canWrite }: ClaimTableProps) {
  if (claims.length === 0) return <p className="text-sm text-muted-foreground">No claims yet.</p>;
  return (
    <Table aria-label="Claims">
      <TableHeader>
        <TableRow>
          <TableHead>Claim</TableHead>
          <TableHead className="text-right">Supported</TableHead>
          <TableHead className="text-right">Contradicted</TableHead>
          {canWrite ? <TableHead className="text-right">Actions</TableHead> : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {claims.map((claim) => (
          <TableRow key={claim.id}>
            <TableCell className="max-w-xl whitespace-normal">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline">{claim.type}</Badge>
                {claim.isActive ? null : <Badge variant="secondary">Retired</Badge>}
              </div>
              <span className="text-sm">{claim.text}</span>
              {claim.verifiedAt ? (
                <span className="block text-xs text-muted-foreground">
                  Verified {claim.verifiedAt.toISOString().slice(0, 10)}
                </span>
              ) : null}
            </TableCell>
            <TableCell className="text-right tabular-nums">{claim.supported}</TableCell>
            <TableCell className="text-right tabular-nums">{claim.contradicted}</TableCell>
            {canWrite ? (
              <TableCell>
                <div className="flex justify-end gap-2">
                  <ActionButton
                    size="sm"
                    variant="outline"
                    action={setClaimActiveAction.bind(null, orgSlug, brandId, claim.id, !claim.isActive)}
                  >
                    {claim.isActive ? "Retire" : "Activate"}
                  </ActionButton>
                  {claim.supported + claim.contradicted === 0 ? (
                    <ConfirmActionButton
                      size="sm"
                      label="Delete"
                      confirmLabel="Delete"
                      question="Delete this claim?"
                      action={deleteClaimAction.bind(null, orgSlug, brandId, claim.id)}
                    />
                  ) : null}
                </div>
              </TableCell>
            ) : null}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
