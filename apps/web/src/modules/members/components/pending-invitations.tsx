import type { listPendingInvitations } from "@acknowleg/domain/invitations";
import { ActionButton } from "@/shared/components/action-button";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import type { ActionState } from "@/shared/utilities/action-state";
import { formatDate } from "@/shared/utilities/format";

type Invitation = Awaited<ReturnType<typeof listPendingInvitations>>[number];

interface PendingInvitationsProps {
  invitations: Invitation[];
  revokeAction: ((invitationId: string) => (prev: ActionState) => Promise<ActionState>) | null;
}

export function PendingInvitations({ invitations, revokeAction }: PendingInvitationsProps) {
  if (invitations.length === 0) return null;
  return (
    <div className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Invited email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Expires</TableHead>
            {revokeAction ? <TableHead className="text-right">Actions</TableHead> : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {invitations.map((invitation) => (
            <TableRow key={invitation.id}>
              <TableCell>{invitation.email}</TableCell>
              <TableCell>
                <Badge variant="outline">{invitation.role}</Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">{formatDate(invitation.expiresAt)}</TableCell>
              {revokeAction ? (
                <TableCell className="text-right">
                  <ActionButton size="sm" variant="ghost" action={revokeAction(invitation.id)}>
                    Revoke
                  </ActionButton>
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
